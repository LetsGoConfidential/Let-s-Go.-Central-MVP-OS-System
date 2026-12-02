import { deactivateOrganizationKpiTemplate, saveOrganizationKpiTemplate } from "./actions";

type Template = {
  id: string;
  department: string;
  title: string;
  definition: string;
  source: string;
  unit: "count" | "percent" | "currency";
  default_target: number;
  active: boolean;
};

export default function KpiTemplatesManager({ organizationId, templates, departments, currency }: {
  organizationId: string;
  templates: Template[];
  departments: string[];
  currency: string;
}) {
  const activeTemplates = templates.filter((template) => template.active);
  return <section className="card leads-card" id="department-kpi-templates">
    <div className="leads-heading"><div><h2>Department KPI definitions</h2><p>Set a clear measure, evidence source, unit, and default target. These templates guide coaching and never change pay automatically.</p></div><span className="stage-pill stage-review">{activeTemplates.length} active</span></div>
    <datalist id="kpi-departments">{departments.map((department) => <option value={department} key={department}/>)}</datalist>
    <form action={saveOrganizationKpiTemplate} className="lead-form kpi-template-admin-form">
      <input type="hidden" name="organization_id" value={organizationId}/>
      <label>Department<input name="department" list="kpi-departments" required minLength={2} maxLength={80} placeholder="Production"/></label>
      <label>KPI name<input name="title" required minLength={2} maxLength={120} placeholder="First-review approval rate"/></label>
      <label>Definition<input name="definition" required minLength={8} maxLength={1000} placeholder="What result counts, and how is it measured?"/></label>
      <label>Evidence source<input name="source" required minLength={2} maxLength={200} placeholder="Monthly delivery review"/></label>
      <label>Unit<select name="unit" defaultValue="count"><option value="count">Count</option><option value="percent">Percent</option><option value="currency">Currency ({currency})</option></select></label>
      <label>Default target<input name="default_target" type="number" min="0.01" max="1000000000" step="0.01" required defaultValue="10"/></label>
      <button className="primary-button" type="submit">Add department KPI</button>
    </form>
    {templates.length > 0 && <div className="kpi-template-list">{templates.map((template) => <article className={`kpi-template-row ${template.active ? "" : "kpi-template-inactive"}`} key={template.id}>
      <form action={saveOrganizationKpiTemplate} className="lead-form kpi-template-edit-form">
        <input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="template_id" value={template.id}/>
        <label>Department<input name="department" list="kpi-departments" required minLength={2} maxLength={80} defaultValue={template.department}/></label>
        <label>KPI name<input name="title" required minLength={2} maxLength={120} defaultValue={template.title}/></label>
        <label>Definition<input name="definition" required minLength={8} maxLength={1000} defaultValue={template.definition}/></label>
        <label>Evidence source<input name="source" required minLength={2} maxLength={200} defaultValue={template.source}/></label>
        <label>Unit<select name="unit" defaultValue={template.unit}><option value="count">Count</option><option value="percent">Percent</option><option value="currency">Currency ({currency})</option></select></label>
        <label>Default target<input name="default_target" type="number" min="0.01" max="1000000000" step="0.01" required defaultValue={template.default_target}/></label>
        <div className="kpi-template-actions"><button className="finance-action-button" type="submit">Save changes</button></div>
      </form>
      <form action={deactivateOrganizationKpiTemplate} className="kpi-template-toggle-form"><input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="template_id" value={template.id}/><input type="hidden" name="active" value={template.active ? "false" : "true"}/><button className="finance-action-button" type="submit">{template.active ? "Deactivate" : "Reactivate"}</button></form>
    </article>)}</div>}
    {templates.length === 0 && <div className="empty-state lead-empty"><b>No organization KPI templates yet</b><span>Add a definition here to make it available on matching department scorecards.</span></div>}
  </section>;
}
