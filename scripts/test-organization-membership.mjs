import assert from "node:assert/strict";
import test from "node:test";
import { resolveOrganizationMembership } from "../lib/organizations/membership.mjs";

const defaultWorkspace = { organization_id: "primary", organizations: { slug: "lets-go-digitals" } };
const otherWorkspace = { organization_id: "other", organizations: [{ slug: "other-company" }] };

test("explicit organization selection takes precedence over default", () => {
  assert.equal(resolveOrganizationMembership([defaultWorkspace, otherWorkspace], "other"), otherWorkspace);
});

test("Let’s Go Digitals stays the default even when Supabase returns another tenant first", () => {
  assert.equal(resolveOrganizationMembership([otherWorkspace, defaultWorkspace]), defaultWorkspace);
});

test("other multi-tenant users keep their first membership as a fallback", () => {
  assert.equal(resolveOrganizationMembership([otherWorkspace]), otherWorkspace);
  assert.equal(resolveOrganizationMembership([]), undefined);
});
