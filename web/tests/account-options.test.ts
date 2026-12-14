import test from "node:test";
import assert from "node:assert/strict";
import { getAccountEmailOptions } from "../lib/account-email";

test("registration never silently falls back to an unverified form", async (t) => {
  const request = t.mock.method(globalThis, "fetch");
  for (const response of [
    Response.json({ mode: "unrecognized" }),
    Response.json({ mode: "ses" }),
    Response.json({}, { status: 503 }),
    new Response("unavailable"),
  ]) {
    request.mock.mockImplementationOnce(async () => response);
    assert.equal((await getAccountEmailOptions()).mode, "unavailable");
  }
  for (const mode of ["legacy", "closed", "preview", "ses"]) {
    request.mock.mockImplementationOnce(async () =>
      Response.json({ mode, sitekey: "local", widget_host: "localhost" }),
    );
    assert.equal((await getAccountEmailOptions()).mode, mode);
  }
});
