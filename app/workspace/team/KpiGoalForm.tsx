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
  const [unit, setUnit] = useState(templates[0]?.unit ?? "count");
  const [target, setTarget] = useState(templates[0]?.defaultTarget ?? 10);
  const [definition, setDefinition] = useState(templates[0]?.definition ?? "");
  const [source, setSource] = useState(templates[0]?.source ?? "");
  const selected = templates.find((template) => template.id === templateId) ?? templates[0];
  const custom = selected?.id === "custom";
  const organizationTemplate = Boolean(selected?.templateId);

  function chooseTemplate(id: string) {
    const template = templates.find((item) => item.id === id);
    setTemplateId(id);
    if (template && template.id !== "custom") setTitle(template.title);
    if (template?.id === "custom") setTitle("");
    setUnit(template?.unit ?? "count");
    setTarget(template?.defaultTarget ?? 10);
    setDefinition(template?.definition ?? "");
    setSource(template?.source ?? "");
  }

  return <form action={saveEmployeeKpiGoal} className="kpi-goal-form">
    <input type="hidden" name="organization_id" value={organizationId}/>
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="metric_key" value={selected?.metricKey ?? "custom"}/>
    {organizationTemplate && <input type="hidden" name="organization_template_id" value={selected?.templateId}/>}
    <label>Department KPI template<select value={templateId} onChange={(event) => chooseTemplate(event.target.value)} aria-label="Department KPI template">{templates.map((template) => <option key={template.id} value={template.id}>{template.title}</option>)}</select></label>
    <label>Goal name<input name="title" value={title} onChange={(event) => setTitle(event.target.value)} required minLength={2} maxLength={120} readOnly={!custom}/></label>
    {custom ? <label>Unit<select name="unit" value={unit} onChange={(event) => setUnit(event.target.value as typeof unit)}><option value="count">Count</option><option value="percent">Percent</option><option value="currency">Currency ({currency})</option></select></label> : <label>Tracked as<input value={selected?.templateId ? `${selected.unit} · Organization template` : selected?.unit === "percent" ? "Automatic percentage" : "Automatic count"} readOnly aria-label="Tracked KPI unit"/></label>}
    <label>Target<input name="target" type="number" min="0.01" max={unit === "percent" ? "100" : "1000000000"} step="0.01" required value={target} onChange={(event) => setTarget(Number(event.target.value))} readOnly={organizationTemplate}/></label>
    {custom && <>
      <label>What counts as success<textarea name="definition" value={organizationTemplate ? selected?.definition ?? "" : definition} onChange={(event) => setDefinition(event.target.value)} minLength={8} maxLength={1000} rows={2} required readOnly={organizationTemplate} placeholder="Define what counts and how it is measured."/></label>
      <label>Evidence source<input name="source" value={organizationTemplate ? selected?.source ?? "" : source} onChange={(event) => setSource(event.target.value)} minLength={2} maxLength={200} required readOnly={organizationTemplate} placeholder="Monthly delivery review"/></label>
    </>}
    <label>From<input type="date" name="period_start" required defaultValue={periodStart}/></label>
    <label>To<input type="date" name="period_end" required defaultValue={periodEnd}/></label>
    <p className="kpi-template-guidance" aria-live="polite">{selected?.description}{selected?.metricKey === "custom" ? " Progress updates require an evidence note." : " Results are calculated from workspace records."}{organizationTemplate ? " The organization template sets this target; managers must add evidence to each progress update." : ""}</p>
    <button className="primary-button" type="submit">Save KPI goal</button>
  </form>;
}
