import { recordEmployeeKpiProgress } from "./actions";

type Goal = {
  id: string;
  title: string;
  target: number;
  actual_value: number;
  unit: "count" | "percent" | "currency";
};

type Update = {
  id: string;
  actual_value: number;
  evidence: string;
  actor_id: string;
  created_at: string;
};

export default function KpiProgressEditor({ organizationId, memberId, goal, canManage, updates, actorNames }: {
  organizationId: string;
  memberId: string;
  goal: Goal;
  canManage: boolean;
  updates: Update[];
  actorNames: Map<string, string>;
}) {
  return <>
    {canManage && <form action={recordEmployeeKpiProgress} className="kpi-progress-editor">
      <input type="hidden" name="organization_id" value={organizationId}/>
      <input type="hidden" name="member_id" value={memberId}/>
      <input type="hidden" name="goal_id" value={goal.id}/>
      <label>Update current result<input name="actual_value" type="number" min="0" max={goal.unit === "percent" ? "100" : "1000000000"} step="0.01" defaultValue={goal.actual_value} aria-label={`Current result for ${goal.title}`} required/></label>
      <label>Evidence for this update<textarea name="evidence" minLength={8} maxLength={1000} rows={2} required placeholder="Link the result to a deliverable, report, or review note."/></label>
      <button type="submit">Save progress with evidence</button>
    </form>}
    {updates.length > 0 && <ol className="kpi-update-history" aria-label={`Progress history for ${goal.title}`}>
      {updates.map((update) => <li key={update.id}><span><b>{update.actual_value}{goal.unit === "percent" ? "%" : ""}</b><small>{actorNames.get(update.actor_id) || "Workspace manager"} · {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(update.created_at))}</small></span><p>{update.evidence}</p></li>)}
    </ol>}
  </>;
}
