import { assignContentOwner } from "./actions";

type ContentOption = { id: string; title: string; format: string; status: string; owner_id: string | null };
type MemberOption = { user_id: string; label: string };

export default function ContentAssignmentPanel({ organizationId, items, members }: {
  organizationId: string;
  items: ContentOption[];
  members: MemberOption[];
}) {
  if (!items.length || !members.length) return null;

  return <section className="card content-assignment-card">
    <div className="leads-heading"><div><h2>Assign production work</h2><p>Choose a content item and an active team member. Their Overview will show the assigned production queue.</p></div></div>
    <form action={assignContentOwner} className="content-assignment-form">
      <input type="hidden" name="organization_id" value={organizationId}/>
      <label>Content item<select name="item_id" required defaultValue=""><option value="" disabled>Select a content item</option>{items.map((item) => <option value={item.id} key={item.id}>{item.title} · {item.status.replaceAll("_", " ")} · {item.format} · {item.owner_id ? members.find((member) => member.user_id === item.owner_id)?.label ?? "Assigned" : "Unassigned"}</option>)}</select></label>
      <label>Assign to<select name="owner_id" defaultValue=""><option value="">Unassigned</option>{members.map((member) => <option value={member.user_id} key={member.user_id}>{member.label}</option>)}</select></label>
      <button className="primary-button" type="submit">Save assignment</button>
    </form>
  </section>;
}
