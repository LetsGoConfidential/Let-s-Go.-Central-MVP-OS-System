import { saveAttendancePolicy } from "./actions";

export function AttendancePolicyCard({ organizationId, lateGraceMinutes }: { organizationId: string; lateGraceMinutes: number }) {
  return <article className="card leads-card attendance-policy-card">
    <div className="leads-heading"><div><h2>Attendance policy</h2><p>New check-ins after the assigned start are marked late only after this grace period. Existing attendance records keep their original snapshot.</p></div></div>
    <form action={saveAttendancePolicy} className="attendance-policy-form">
      <input type="hidden" name="organization_id" value={organizationId}/>
      <label>Late check-in grace · minutes<input name="late_grace_minutes" type="number" min="0" max="180" step="1" defaultValue={lateGraceMinutes} required/></label>
      <button className="primary-button" type="submit">Save attendance policy</button>
    </form>
  </article>;
}
