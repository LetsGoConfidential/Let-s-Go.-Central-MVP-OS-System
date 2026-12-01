import { saveEmployeeKpiGoal } from "./actions";

type Goal = {
  title: string;
  target: number;
  actual_value: number;
  unit: "count" | "percent" | "currency";
  period_start: string;
  period_end: string;
};

export default function KpiProgressEditor({ organizationId, memberId, goal }: {
  organizationId: string;
  memberId: string;
  goal: Goal;
}) {
  return <form action={saveEmployeeKpiGoal} className="kpi-progress-editor">
    <input type="hidden" name="organization_id" value={organizationId}/>
    <input type="hidden" name="member_id" value={memberId}/>
    <input type="hidden" name="metric_key" value="custom"/>
    <input type="hidden" name="title" value={goal.title}/>
    <input type="hidden" name="target" value={goal.target}/>
    <input type="hidden" name="unit" value={goal.unit}/>
    <input type="hidden" name="period_start" value={goal.period_start}/>
    <input type="hidden" name="period_end" value={goal.period_end}/>
    <label>Update current result<input name="actual_value" type="number" min="0" max="1000000000" step="0.01" defaultValue={goal.actual_value} aria-label={`Current result for ${goal.title}`}/></label>
    <button type="submit">Save progress</button>
  </form>;
}
