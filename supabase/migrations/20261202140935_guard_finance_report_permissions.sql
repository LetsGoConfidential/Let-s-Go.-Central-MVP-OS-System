-- Finance reporting functions run as SECURITY DEFINER and therefore must enforce
-- the same permission boundary as the finance tables they summarize.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

alter function public.finance_summary(uuid) set schema app_private;
alter function public.finance_monthly_trend(uuid, integer) set schema app_private;
alter function public.receivables_aging(uuid) set schema app_private;

alter function app_private.finance_summary(uuid) rename to finance_summary_unchecked;
alter function app_private.finance_monthly_trend(uuid, integer) rename to finance_monthly_trend_unchecked;
alter function app_private.receivables_aging(uuid) rename to receivables_aging_unchecked;

revoke all on function app_private.finance_summary_unchecked(uuid) from public, anon, authenticated;
revoke all on function app_private.finance_monthly_trend_unchecked(uuid, integer) from public, anon, authenticated;
revoke all on function app_private.receivables_aging_unchecked(uuid) from public, anon, authenticated;

create function public.finance_summary(target_org uuid)
returns table (currency char(3), monthly_revenue numeric, receivables numeric, monthly_expenses numeric, estimated_profit numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'finance.manage') then
    raise exception 'Finance permission required' using errcode = '42501';
  end if;
  return query select * from app_private.finance_summary_unchecked(target_org);
end;
$$;

create function public.finance_monthly_trend(target_org uuid, month_count integer default 6)
returns table (currency char(3), month_start date, revenue numeric, expenses numeric, net_cash numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'finance.manage') then
    raise exception 'Finance permission required' using errcode = '42501';
  end if;
  return query select * from app_private.finance_monthly_trend_unchecked(target_org, month_count);
end;
$$;

create function public.receivables_aging(target_org uuid)
returns table (currency char(3), bucket text, invoice_count bigint, amount numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'finance.manage') then
    raise exception 'Finance permission required' using errcode = '42501';
  end if;
  return query select * from app_private.receivables_aging_unchecked(target_org);
end;
$$;

revoke all on function public.finance_summary(uuid) from public, anon;
revoke all on function public.finance_monthly_trend(uuid, integer) from public, anon;
revoke all on function public.receivables_aging(uuid) from public, anon;
grant execute on function public.finance_summary(uuid) to authenticated;
grant execute on function public.finance_monthly_trend(uuid, integer) to authenticated;
grant execute on function public.receivables_aging(uuid) to authenticated;
