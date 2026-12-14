import assert from "node:assert/strict";
import test from "node:test";
import { findAuthUserByEmail } from "../lib/supabase/auth-user-lookup.mjs";

test("finds an existing Auth user on a later page", async () => {
  const calls = [];
  const listUsers = async ({ page, perPage }) => {
    calls.push({ page, perPage });
    return {
      data: { users: page === 1
        ? Array.from({ length: 2 }, (_, index) => ({ id: `user-${index}`, email: `person-${index}@example.test` }))
        : [{ id: "target", email: "Existing@Example.test" }] },
      error: null,
    };
  };

  const { user, error } = await findAuthUserByEmail(listUsers, " existing@example.test ", 2);
  assert.equal(error, null);
  assert.equal(user?.id, "target");
  assert.deepEqual(calls, [{ page: 1, perPage: 2 }, { page: 2, perPage: 2 }]);
});

test("stops when the final page is shorter than the page size", async () => {
  const pages = [];
  const { user, error } = await findAuthUserByEmail(async ({ page }) => {
    pages.push(page);
    return { data: { users: [{ id: "one", email: "one@example.test" }] }, error: null };
  }, "missing@example.test", 2);

  assert.equal(user, null);
  assert.equal(error, null);
  assert.deepEqual(pages, [1]);
});

test("returns Auth errors without continuing through pages", async () => {
  const failure = new Error("Auth service unavailable");
  let calls = 0;
  const result = await findAuthUserByEmail(async () => {
    calls += 1;
    return { data: { users: [] }, error: failure };
  }, "person@example.test", 2);

  assert.equal(result.user, null);
  assert.equal(result.error, failure);
  assert.equal(calls, 1);
});
