import { redirect } from "next/navigation";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesCombined,
  FileText,
  FolderOpen,
  ReceiptText,
  WalletCards,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrganizationMembership } from "@/lib/organizations/membership.mjs";

type Membership = {
  organization_id: string;
  role: string;
  organizations: { name: string } | { name: string }[] | null;
};

type HubCard = {
  title: string;
  description: string;
  href: string;
  status: string;
  icon: typeof ReceiptText;
};

const orgName = (row: Membership) =>
  (Array.isArray(row.organizations) ? row.organizations[0] : row.organizations)?.name ?? "Agency workspace";

function HubSection({ title, cards }: { title: string; cards: HubCard[] }) {
  if (!cards.length) return null;
  return (
    <section className="documents-hub-section" aria-label={title}>
      <div className="leads-heading">
        <div>
          <h2>{title}</h2>
          <p>Open the relevant workspace to create, review, or manage these records.</p>
        </div>
      </div>
      <div className="integration-grid">
        {cards.map(({ title: cardTitle, description, href, status, icon: Icon }) => (
          <a className="card documents-hub-card" href={href} key={cardTitle}>
            <span className="metric-icon"><Icon size={18} /></span>
            <span className="documents-hub-copy"><b>{cardTitle}</b><small>{description}</small></span>
            <span className={`stage-pill ${status.startsWith("Available") ? "stage-completed" : "stage-review"}`}>
              {status}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}

export default async function DocumentsHub({ searchParams }: { searchParams: Promise<{ organization?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: raw } = await supabase
    .from("org_members")
    .select("organization_id,role,organizations(name)")
    .eq("user_id", user.id)
    .eq("status", "active");
  const memberships = (raw ?? []) as unknown as Membership[];
  const membership = resolveOrganizationMembership(memberships, params.organization);
  if (!membership) redirect("/workspace");

  const orgId = membership.organization_id;
  const organization = encodeURIComponent(orgId);
  const [{ data: canManageFinance }, { data: canViewWorkspace }] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "finance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "workspace.write" }),
  ]);
  const billing = `/workspace/finance?organization=${organization}`;
  const reports = `/workspace/reports?organization=${organization}`;
  const people = `/workspace/people?organization=${organization}`;

  const billingCards: HubCard[] = canManageFinance ? [
    {
      title: "Invoices & payments",
      description: "Create invoices, track receivables, record payments, credits, and refunds.",
      href: `${billing}#invoices`,
      status: "Available · finance access",
      icon: ReceiptText,
    },
    {
      title: "Quotations & estimates",
      description: "Prepare quotes, record their status, and convert accepted quotes into invoices.",
      href: `${billing}#quotations`,
      status: "Available · finance access",
      icon: FileText,
    },
    {
      title: "Recurring invoices",
      description: "Schedule reviewed invoice drafts; sending remains a separate human action.",
      href: `${billing}#recurring-invoices`,
      status: "Available · finance access",
      icon: CalendarDays,
    },
  ] : [];

  const peopleCards: HubCard[] = [
    {
      title: "Employee contracts & HR files",
      description: "HR manages private employee files; employees can view files shared with their account.",
      href: `/workspace/people/documents?organization=${organization}`,
      status: "Available · HR/self access",
      icon: FileText,
    },
    {
      title: "Salary statements",
      description: "Employees see their own approved statements; payroll roles manage monthly runs.",
      href: `/workspace/people/payroll?organization=${organization}`,
      status: "Available · payroll/self access",
      icon: WalletCards,
    },
    {
      title: "Company files",
      description: "Store shared project documents and references in the private workspace library.",
      href: `/workspace/files?organization=${organization}`,
      status: "Available",
      icon: FolderOpen,
    },
  ];

  const reportingCards: HubCard[] = canViewWorkspace ? [
    {
      title: "Client reports",
      description: "Review client health and delivery metrics before sharing a monthly update.",
      href: reports,
      status: "Available · review before sharing",
      icon: ChartNoAxesCombined,
    },
    {
      title: "Department KPI reports",
      description: "Filter manager scorecards by department and period, then export the reviewed report.",
      href: reports,
      status: "Available · manager access",
      icon: ChartNoAxesCombined,
    },
    {
      title: "Project & delivery plans",
      description: "Review project milestones and delivery work with the team’s project workspace.",
      href: `/workspace/projects?organization=${organization}`,
      status: "Available",
      icon: BriefcaseBusiness,
    },
  ] : [];

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a>
        <div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName(membership)}</b><small>{membership.role}</small></span></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          <a className="nav-link" href={`/workspace?organization=${organization}`}>Overview</a>
          <a className="nav-link" href={`${people}`}>Attendance & Payroll</a>
          <a className="nav-link active" href={`/workspace/documents?organization=${organization}`}>Documents & Reports</a>
          <a className="nav-link" href={`/workspace/team?organization=${organization}`}>Team & KPIs</a>
        </nav>
        <div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div>
      </aside>

      <section className="main-area">
        <header className="topbar"><div className="breadcrumbs"><span>{orgName(membership)}</span><span className="slash">/</span><b>Documents & Reports</b><span className="live-label">Company workspace</span></div><span className="signed-in-as">{user.email}</span></header>
        <div id="main-content" tabIndex={-1} className="content-wrap">
          <section className="welcome-row"><div><div className="eyebrow">COMPANY RECORDS</div><h1>Documents & Reports</h1><p>One place to open billing documents, people records, reports, and delivery plans.</p></div><FileText size={20}/></section>
          <HubSection title="Billing & client delivery" cards={billingCards}/>
          <HubSection title="People & company records" cards={peopleCards}/>
          <HubSection title="Reports & planning" cards={reportingCards}/>
          <div className="data-note role-note">Finance, HR, payroll, and manager reports remain permission-gated in their own workspaces. Review client-facing information before sharing; this hub does not send documents externally.</div>
          <footer className="footer"><span>© 2026 Let’s Go Central</span><span>External sharing requires human review</span></footer>
        </div>
      </section>
    </main>
  );
}
