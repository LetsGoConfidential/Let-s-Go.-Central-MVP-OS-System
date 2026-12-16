export type PeopleSection = "overview" | "attendance" | "leave" | "payroll" | "documents";

const sections: { id: PeopleSection; label: string; route: string }[] = [
  { id: "overview", label: "Overview", route: "/workspace/people" },
  { id: "attendance", label: "Attendance & shifts", route: "/workspace/attendance" },
  { id: "leave", label: "Leave & time off", route: "/workspace/leave" },
  { id: "payroll", label: "Payroll, salary & bank", route: "/workspace/people/payroll" },
  { id: "documents", label: "HR documents", route: "/workspace/people/documents" },
];

export function PeopleSubnav({ organizationId, active, preview = false }: { organizationId: string; active: PeopleSection; preview?: boolean }) {
  return <nav className="people-subnav" aria-label="Attendance and payroll sections">
    {sections.map((section) => <a
      key={section.id}
      href={preview ? `/preview/attendance-payroll?section=${section.id}` : `${section.route}?organization=${encodeURIComponent(organizationId)}`}
      className={section.id === active ? "active" : undefined}
      aria-current={section.id === active ? "page" : undefined}
    >{section.label}</a>)}
  </nav>;
}
