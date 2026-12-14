export type KpiMetricKey = "tasks_completed" | "tasks_on_time" | "leads_won" | "custom";
export type KpiUnit = "count" | "percent" | "currency";

export type TeamKpiTemplate = {
  id: string;
  title: string;
  metricKey: KpiMetricKey;
  unit: KpiUnit;
  description: string;
  templateId?: string;
  defaultTarget?: number;
  definition?: string;
  source?: string;
};

const common: TeamKpiTemplate[] = [
  { id: "tasks-completed", title: "Tasks completed", metricKey: "tasks_completed", unit: "count", description: "Automatically counts assigned tasks completed during the goal period." },
  { id: "on-time-delivery", title: "On-time delivery rate", metricKey: "tasks_on_time", unit: "percent", description: "Automatically measures completed tasks with due dates finished on time." },
];

const departments: Array<{ matches: string[]; templates: TeamKpiTemplate[] }> = [
  { matches: ["sales"], templates: [
    { id: "leads-won", title: "Deals won", metricKey: "leads_won", unit: "count", description: "Automatically counts leads owned by this teammate that reached Won during the period." },
    { id: "follow-ups", title: "Qualified follow-ups completed", metricKey: "custom", unit: "count", description: "Manager-recorded count. Add a report or CRM activity link as evidence." },
    { id: "qualified-leads", title: "Qualified leads added", metricKey: "custom", unit: "count", description: "Manager-recorded count. Add the qualified pipeline view as evidence." },
    { id: "won-revenue", title: "Won deal value", metricKey: "custom", unit: "currency", description: "Manager-recorded value in the organization currency, supported by a closed-won report." },
  ] },
  { matches: ["hr", "human resource"], templates: [
    { id: "requests-resolved", title: "Employee requests resolved", metricKey: "custom", unit: "count", description: "Manager-recorded resolved requests, with a ticket or HR register reference." },
    { id: "attendance-corrections", title: "Attendance corrections processed", metricKey: "custom", unit: "count", description: "Manager-recorded corrections, with the period report as evidence." },
    { id: "employee-records", title: "Employee records reviewed", metricKey: "custom", unit: "count", description: "Manager-recorded reviews, without adding private employee data to the evidence note." },
    { id: "hr-service-quality", title: "HR service quality pass rate", metricKey: "custom", unit: "percent", description: "Manager-recorded sample score. State the sample size and review source in the evidence." },
  ] },
  { matches: ["graphic", "design"], templates: [
    { id: "assets-approved", title: "Design assets approved", metricKey: "custom", unit: "count", description: "Manager-recorded approved assets, linked to the review or delivery report." },
    { id: "design-revisions", title: "Design revision cycles cleared", metricKey: "custom", unit: "count", description: "Manager-recorded revision cycles closed, with review evidence." },
    { id: "brand-quality", title: "Brand quality pass rate", metricKey: "custom", unit: "percent", description: "Manager-recorded review score. Note the number of assets sampled." },
  ] },
  { matches: ["production", "editor", "editing", "video"], templates: [
    { id: "deliverables-approved", title: "Production deliverables approved", metricKey: "custom", unit: "count", description: "Manager-recorded deliverables approved by the reviewer or client." },
    { id: "revisions-cleared", title: "Revision cycles cleared", metricKey: "custom", unit: "count", description: "Manager-recorded revision cycles closed with the brief met." },
    { id: "handoffs-on-time", title: "On-time creative handoffs", metricKey: "custom", unit: "count", description: "Manager-recorded handoffs completed by the agreed date." },
    { id: "production-quality", title: "First-review approval rate", metricKey: "custom", unit: "percent", description: "Manager-recorded first-review score. State the reviewed sample size." },
  ] },
  { matches: ["concept", "creative", "strategy"], templates: [
    { id: "concepts-approved", title: "Concepts approved", metricKey: "custom", unit: "count", description: "Manager-recorded concepts accepted by the assigned reviewer or client." },
    { id: "briefs-completed", title: "Client briefs completed", metricKey: "custom", unit: "count", description: "Manager-recorded briefs delivered with required sections complete." },
    { id: "scripts-delivered", title: "Scripts delivered", metricKey: "custom", unit: "count", description: "Manager-recorded scripts delivered against the brief." },
  ] },
  { matches: ["management", "manager", "lead"], templates: [
    { id: "milestones", title: "Team milestones completed", metricKey: "custom", unit: "count", description: "Manager-recorded milestones completed with a project or delivery report reference." },
    { id: "blockers", title: "Blockers resolved", metricKey: "custom", unit: "count", description: "Manager-recorded blockers resolved, supported by task history." },
    { id: "handoff-quality", title: "Handoff quality pass rate", metricKey: "custom", unit: "percent", description: "Manager-recorded review score. State the sample size and source." },
  ] },
  { matches: ["operation", "finance", "admin"], templates: [
    { id: "workflows-completed", title: "Workflows completed", metricKey: "custom", unit: "count", description: "Manager-recorded completed workflows with the operations register as evidence." },
    { id: "quality-rate", title: "Process quality pass rate", metricKey: "custom", unit: "percent", description: "Manager-recorded quality score. State the sample size and source." },
  ] },
];

export function getTeamKpiTemplates(department: string | null | undefined, title?: string | null): TeamKpiTemplate[] {
  const normalized = [department, title].map((value) => (value ?? "").trim().toLowerCase()).filter(Boolean);
  const groups = departments.filter(({ matches }) => matches.some((match) => normalized.some((value) => value.includes(match))));
  const templates = [...common, ...groups.flatMap((group) => group.templates)];
  const uniqueTemplates = [...new Map(templates.map((template) => [template.id, template])).values()];
  if (normalized.some((value) => value.includes("sales")) && !uniqueTemplates.some((template) => template.id === "leads-won")) {
    uniqueTemplates.push({ id: "leads-won", title: "Deals won", metricKey: "leads_won", unit: "count", description: "Automatically counts owned leads that reached Won during the period." });
  }
  uniqueTemplates.push({ id: "custom", title: "Custom department KPI", metricKey: "custom", unit: "count", description: "Enter a department-specific measure. Managers must add evidence with every progress update." });
  return uniqueTemplates;
}
