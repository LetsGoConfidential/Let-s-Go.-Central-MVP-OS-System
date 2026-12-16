import test from "node:test";
import assert from "node:assert/strict";
import { safeAuthDestination } from "../lib/supabase/auth-destination.mjs";

test("preserves workspace invitations and password recovery", () => {
  for (const value of ["/workspace?organization=123&accept_invite=1", "/workspace/people?organization=123", "/auth/reset-password"]) {
    assert.equal(safeAuthDestination(value), value);
  }
});

test("rejects external, ambiguous and out-of-scope destinations", () => {
  for (const value of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/workspace/../../login", "/workspace-other", "/workspace\n//evil.example", "/auth/reset-password/extra"]) {
    assert.equal(safeAuthDestination(value), "/workspace", String(value));
  }
});
