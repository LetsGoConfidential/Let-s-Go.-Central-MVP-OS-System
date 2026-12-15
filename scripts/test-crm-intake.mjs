import assert from "node:assert/strict";
import test from "node:test";
import { parseBearer, readLimitedJson, validateCrmLead } from "../lib/integrations/crm-intake.mjs";

const body = { organization_id: "20000000-0000-4000-8000-000000000001", company_name: " Example Co ", email: " Alex@Example.com " };
test("normalizes a valid lead and preserves the retry key", () => {
  assert.deepEqual(validateCrmLead(body, "crm-event-123"), { target_org: body.organization_id, request_key: "crm-event-123", company_name: "Example Co", contact_name: null, contact_email: "alex@example.com", contact_phone: null, lead_source: "CRM API" });
});
test("rejects invalid fields, identity overrides and short retry keys", () => {
  for (const invalid of [{ ...body, organization_id: "bad" }, { ...body, email: "bad" }, { ...body, owner_id: "other" }, { ...body, phone: 42 }, { ...body, company_name: " " }]) assert.equal(validateCrmLead(invalid, "crm-event-123"), null);
  assert.equal(validateCrmLead(body, "short"), null);
  assert.equal(parseBearer("Bearer short"), null);
  assert.equal(parseBearer("Bearer abc.def.0123456789"), "abc.def.0123456789");
});
test("bounded JSON rejects oversized and malformed bodies", async () => {
  const request = (value) => new Request("https://example.test", { method: "POST", body: value });
  assert.deepEqual(await readLimitedJson(request('{"ok":true}')), { ok: true });
  await assert.rejects(readLimitedJson(request("123456"), 5));
  await assert.rejects(readLimitedJson(request("bad json")));
});
