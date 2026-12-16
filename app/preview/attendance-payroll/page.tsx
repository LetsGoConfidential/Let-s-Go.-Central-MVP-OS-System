import { ArrowRight, CalendarClock, Clock3, FileText, WalletCards } from "lucide-react";
import { AttendanceTeamRoster, type AttendanceTeamRow } from "@/app/workspace/people/AttendanceTeamRoster";
import { PayrollRunSummary } from "@/app/workspace/people/PayrollRunSummary";

export const dynamic = "force-dynamic";

export default function AttendancePayrollPreview() {
  const now = new Date().getTime();
  const ago = (hours: number) => new Date(now - hours * 3600_000).toISOString();
  const rows: AttendanceTeamRow[] = [
    { id: "1", name: "Aarav Shah", department: "Production", shift: "09:00–18:00 · 60m break", status: "Checked in", checkedInAt: ago(3), checkedOutAt: null, lateMinutes: null },
    { id: "2", name: "Diya Mehta", department: "Sales", shift: "10:00–19:00 · 60m break", status: "Awaiting check-in", checkedInAt: null, checkedOutAt: null, lateMinutes: null },
    { id: "3", name: "Kabir Patel", department: "Design", shift: "09:30–18:30 · 60m break", status: "On leave", checkedInAt: null, checkedOutAt: null, lateMinutes: null },
    { id: "4", name: "Meera Joshi", department: "Concept", shift: "08:00–17:00 · 60m break", status: "Checked in", checkedInAt: ago(2), checkedOutAt: null, lateMinutes: 12 },
    { id: "5", name: "Riya Desai", department: "Production", shift: "Day off", status: "Day off", checkedInAt: null, checkedOutAt: null, lateMinutes: null },
  ];
  return <main className="app-shell"><aside className="sidebar">
    <a className="brand" href="/preview"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a>
    <div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>Let’s Go Digitals</b><small>Illustrative workspace</small></span></div>
    <div className="nav-caption">WORKSPACE</div><nav aria-label="Preview navigation"><a className="nav-link" href="/preview">Overview</a><a className="nav-link active" href="/preview/attendance-payroll"><CalendarClock size={17}/> Attendance & Payroll</a><a className="nav-link" href="/login">Sign in to workspace</a></nav>
  </aside><section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>People</span><span className="slash">/</span><b>Attendance & Payroll</b><span className="preview-label">Sample data</span></div><a className="signin-link" href="/login">Sign in</a></header>
    <div className="content-wrap people-dashboard"><section className="people-welcome"><div><div className="eyebrow">PEOPLE OPERATIONS · PREVIEW</div><h1>Founder & HR dashboard</h1><p>Explore the daily roster with fictional employees.</p></div><a className="primary-button" href="/login">Open workspace <ArrowRight size={16}/></a></section>
      <section className="metrics-grid people-metrics" aria-label="Illustrative metrics">
        {[{ label: "Currently checked in", value: "2", Icon: Clock3 }, { label: "On approved leave", value: "1", Icon: FileText }, { label: "Scheduled awaiting check-in", value: "1", Icon: CalendarClock }, { label: "Payroll status", value: "Draft", Icon: WalletCards }].map(({ label, value, Icon }) => <article className="metric card" key={label}><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={16}/></span></div><div className="metric-value">{value}</div><div className="live-metric-detail">Illustrative data</div></article>)}
      </section>
      <AttendanceTeamRoster rows={rows} timezone="Asia/Kolkata" unavailable={false} preview/>
      <PayrollRunSummary status="draft" href="/login" entries={[
        { currency: "INR", base_salary: 420000, monthly_allowance: 30000, bonus_paid: 15000, other_additions: 2000, deductions: 12000, net_pay: 455000 },
      ]}/>
      <section className="card people-module-card"><div className="people-section-heading"><div><h2>People workspace</h2><p>Sign in to access your organization’s attendance, leave, payroll and HR documents.</p></div></div><a className="signin-link" href="/login">Go to sign in <ArrowRight size={14}/></a></section>
    </div></section></main>;
}
