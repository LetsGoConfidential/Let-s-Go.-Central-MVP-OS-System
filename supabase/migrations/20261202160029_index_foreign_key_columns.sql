-- Supabase's database advisor found public foreign keys without indexes.
-- Index each distinct FK column list unless a valid, non-partial btree index
-- already has those columns as its leading key columns.
do $$
declare
  fk record;
  index_name text;
  column_list text;
begin
  for fk in
    select distinct on (constraint_row.conrelid, constraint_row.conkey)
      source_ns.nspname as schema_name,
      source_table.relname as table_name,
      constraint_row.conname as constraint_name,
      constraint_row.conrelid as table_oid,
      constraint_row.conkey as key_columns,
      column_names.names as column_names
    from pg_catalog.pg_constraint constraint_row
    join pg_catalog.pg_class source_table on source_table.oid = constraint_row.conrelid
    join pg_catalog.pg_namespace source_ns on source_ns.oid = source_table.relnamespace
    cross join lateral (
      select array_agg(source_column.attname order by key_column.ordinality) as names
      from unnest(constraint_row.conkey) with ordinality as key_column(attnum, ordinality)
      join pg_catalog.pg_attribute source_column
        on source_column.attrelid = constraint_row.conrelid
        and source_column.attnum = key_column.attnum
    ) column_names
    where constraint_row.contype = 'f'
      and source_ns.nspname = 'public'
    order by constraint_row.conrelid, constraint_row.conkey, constraint_row.conname
  loop
    if not exists (
      select 1
      from pg_catalog.pg_index existing_index
      join pg_catalog.pg_class index_relation on index_relation.oid = existing_index.indexrelid
      join pg_catalog.pg_am index_method on index_method.oid = index_relation.relam
      where existing_index.indrelid = fk.table_oid
        and existing_index.indisvalid
        and existing_index.indisready
        and existing_index.indpred is null
        and existing_index.indexprs is null
        and index_method.amname = 'btree'
        and existing_index.indnkeyatts >= cardinality(fk.key_columns)
        and (
          select array_agg(index_key.attnum::smallint order by index_key.ordinality)
          from unnest(existing_index.indkey) with ordinality as index_key(attnum, ordinality)
          where index_key.ordinality <= cardinality(fk.key_columns)
        ) = fk.key_columns
    ) then
      index_name := left('fkidx_' || fk.table_name, 45) || '_' ||
        substr(md5(fk.schema_name || '.' || fk.table_name || '.' || fk.constraint_name), 1, 12);
      select string_agg(format('%I', column_name), ', ')
        into column_list
        from unnest(fk.column_names) as column_name;
      execute format('create index %I on %I.%I (%s)',
        index_name, fk.schema_name, fk.table_name, column_list);
    end if;
  end loop;
end;
$$;
