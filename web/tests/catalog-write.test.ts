import test from "node:test";
import assert from "node:assert/strict";
import { defaultCatalog } from "../components/settings/SettingsContext";
import { readSavedCatalog } from "../lib/catalog-write";

test("settings cannot replace the draft with a failed or broken response", async () => {
  const draft = defaultCatalog();
  const malformed = { ...draft, services: { ...draft.services, llm: {} } };
  for (const [response, problem] of [
    [Response.json({ detail: "not allowed" }, { status: 403 }), "permission"],
    [Response.json({ detail: "invalid" }, { status: 422 }), "invalid"],
    [new Response("unavailable", { status: 503 }), "unavailable"],
    [Response.json({}), "unavailable"],
    [Response.json({ catalog: malformed }), "unavailable"],
    [new Response("bad JSON"), "unavailable"],
  ] as const) {
    assert.deepEqual(await readSavedCatalog(response, draft), { problem });
  }
  assert.deepEqual(await readSavedCatalog(Response.json({ catalog: draft }), draft), { catalog: draft });
});

test("a 200 response must reflect the submitted profiles, including deletions", async () => {
  const empty = defaultCatalog();
  const draft = defaultCatalog();
  draft.services.llm.profiles.push({
    id: "private-api", name: "Demo", base_url: "", api_key: "", api_version: "", models: [],
  });
  assert.deepEqual(await readSavedCatalog(Response.json({ catalog: empty }), draft), { problem: "unavailable" });
  assert.deepEqual(await readSavedCatalog(Response.json({ catalog: draft }), empty), { problem: "unavailable" });
  assert.deepEqual(await readSavedCatalog(Response.json({ catalog: draft }), draft), { catalog: draft });
});
