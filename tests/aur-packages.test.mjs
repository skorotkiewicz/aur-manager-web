import assert from "node:assert/strict";
import { test } from "node:test";
import { listPackages } from "../src/app/aur/api.ts";

const request = new Request("https://example.test/api/packages?username=maintainer");
const result = (name, base = name) => ({
  Name: name,
  PackageBase: base,
  Version: "1-1",
  Description: name,
  LastModified: name === base ? 1 : 2,
});
const rpc = (...results) => Response.json({ type: "search", results });

function mockLookup(t, statuses) {
  const warn = t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    assert.equal(url.origin, "https://aur.archlinux.org");
    assert.equal(url.pathname, "/rpc/v5/search/maintainer");
    assert.equal(init.headers.get("User-Agent"), "AUR-Inbox/1.0");
    const role = url.searchParams.get("by");
    const reply = statuses[role];
    if (reply instanceof Error) throw reply;
    return reply;
  });
  return warn;
}

test("merges and deduplicates results from both roles", async (t) => {
  mockLookup(t, {
    maintainer: rpc(result("app")),
    comaintainers: rpc(result("app-docs", "app"), result("other")),
  });
  const response = await listPackages({ request });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.unavailableRoles, []);
  assert.deepEqual(
    body.packages.map(({ name, description }) => [name, description]),
    [
      ["app", "app"],
      ["other", "other"],
    ],
  );
});

test("keeps maintained packages if the co-maintainer lookup fails", async (t) => {
  const warn = mockLookup(t, { maintainer: rpc(result("app")), comaintainers: new Response(null, { status: 503 }) });
  const response = await listPackages({ request });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.unavailableRoles, ["comaintainers"]);
  assert.deepEqual(
    body.packages.map(({ name }) => name),
    ["app"],
  );
  assert.match(warn.mock.calls[0].arguments[1].message, /HTTP 503/);
});

test("keeps co-maintained packages if the maintainer lookup fails", async (t) => {
  mockLookup(t, { maintainer: new Error("network error"), comaintainers: rpc(result("app")) });
  const response = await listPackages({ request });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.unavailableRoles, ["maintainer"]);
  assert.deepEqual(
    body.packages.map(({ name }) => name),
    ["app"],
  );
});

test("returns an error when neither lookup succeeds", async (t) => {
  const warn = mockLookup(t, {
    maintainer: new Error("network error"),
    comaintainers: Response.json({ type: "error", results: [] }),
  });
  const response = await listPackages({ request });
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Could not load packages/);
  assert.equal(warn.mock.callCount(), 2);
});
