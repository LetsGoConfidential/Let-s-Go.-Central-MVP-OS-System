export function CrmIntakeGuide() {
  return <section className="card new-lead-card" aria-labelledby="crm-intake-title">
    <div className="leads-heading"><div><h2 id="crm-intake-title">CRM lead intake API</h2><p>Receive new leads from another CRM or a website through a signed-in integration user.</p></div></div>
    <p><b>POST</b> <code>/api/integrations/crm/leads</code></p>
    <details><summary>Connection instructions and example</summary>
      <p>Use a Supabase user access token for an active organization member with workspace write or own-sales permission. Keep tokens server-side and refresh them through Supabase Auth. Each imported lead is assigned to that user.</p>
      <pre>{[
        'curl -X POST "$CENTRAL_URL/api/integrations/crm/leads"',
        '  -H "Authorization: Bearer $USER_ACCESS_TOKEN"',
        '  -H "Content-Type: application/json"',
        '  -H "Idempotency-Key: crm-event-000123"',
        `  -d '{"organization_id":"ORGANIZATION_UUID","company_name":"Example Co","contact_name":"Alex","email":"alex@example.com","phone":"","source":"Website"}'`,
      ].join(" \\\n")}</pre>
      <p>Reuse the same key and payload when retrying. A changed payload with the same key returns a conflict. Optional fields are contact name, email, phone and source.</p>
    </details>
  </section>;
}
