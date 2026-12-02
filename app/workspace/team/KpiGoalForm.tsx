"use client";

import { useState } from "react";
import { saveEmployeeKpiGoal } from "./actions";
import type { TeamKpiTemplate } from "@/lib/team-kpi-templates";

export default function KpiGoalForm({ organizationId, memberId, periodStart, periodEnd, templates, currency }: {
  organizationId: string;
  memberId: string;
  periodStart: string;
  periodEnd: string;
  templates: TeamKpiTemplate[];
  currency: string;
}) {
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "custom");
  const [title, setTitle] = useState(templates[0]?.title ?? "");
  const selected = templates.find((template) => template.id === templateId) ?? templates[0];
  const custom = selected?.id === "custom";

  function chooseTemplate(id: string) {
    const template = templates.find((item) => item.id === id);
    setTemplateId(id);
    if (template && template.id !== "custom") setTitle(template.title);
    if (template?.id === "custom") setTitle("");
  }

  return <form action={saveEmployeeKpiGoal} className="kpi-goal-form">
    <input type="hidden" name="organization_id" value={organizationId}/>
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="metric_key" value={selected?.metricKey ?? "custom"}/>
    <label>Department KPI template<select value={templateId} onChange={(event) => chooseTemplate(event.target.value)} aria-label="Department KPI template">{templates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}</select></label>
    <label>Goal name<input name="title" value={title} onChange={(event) => setTitle(event.target.value)} required minLength={2} maxLength={120} readOnly={!custom}/></label>
    {custom ? <label>Unit<select name="unit" defaultValue="count"><option value="count">Count</option><option value="percent">Percent</option><option value="currency">Currency ({currency})</option></select></label> : <label>Tracked as<input value={selected?.unit === "percent" ? "Automatic percentage" : "Automatic count"} readOnly aria-label="Tracked KPI unit"/></label>}
    <label>Target<input name="target" type="number" min="0.01" max="1000000000" step="0.01" required defaultValue="10"/></label>
    <label>From<input type="date" name="period_start" required defaultValue={periodStart}/></label>
    <label>To<input type="date" name="period_end" required defaultValue={periodEnd}/></label>
    <p className="kpi-template-guidance" aria-live="polite">{selected?.description}{selected?.metricKey === "custom" ? " Progress updates require an evidence note." : " Results are calculated from workspace records."}</p>
    <button className="primary-button" type="submit">Save KPI goal</button>
  </form>;
}
