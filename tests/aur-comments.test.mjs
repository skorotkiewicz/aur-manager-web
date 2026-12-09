import assert from "node:assert/strict";
import { test } from "node:test";
import { listComments } from "../src/app/aur/api.ts";

function mockPages(t, ...statuses) {
  const started = [];
  let active = 0;
  let maxActive = 0;
  t.mock.method(console, "warn", () => {});
  t.mock.method(globalThis, "fetch", async (url) => {
    const name = new URL(url).pathname.split("/").at(-1);
    const status = statuses[started.length];
    started.push(name);
    maxActive = Math.max(maxActive, ++active);
    await new Promise((resolve) => setTimeout(resolve, 15));
    active--;
    assert.ok(status, `unexpected package request: ${name}`);
    return new Response(null, { status });
  });
  return { started, maxActive: () => maxActive };
}

const request = new Request("https://example.test/api/comments?package=first&package=second&package=third");

test("checks comment pages sequentially and continues after ordinary failures", async (t) => {
  const pages = mockPages(t, 404, 502, 404);
  const response = await listComments({ request });
  assert.deepEqual(await response.json(), { comments: [], failed: ["first", "second", "third"] });
  assert.deepEqual(pages.started, ["first", "second", "third"]);
  assert.equal(pages.maxActive(), 1);
});

for (const status of [429, 503]) {
  test(`pauses further comment requests after HTTP ${status}`, async (t) => {
    const pages = mockPages(t, status);
    const response = await listComments({ request });
    assert.deepEqual(await response.json(), { comments: [], failed: ["first", "second", "third"], paused: true });
    assert.deepEqual(pages.started, ["first"]);
  });
}
