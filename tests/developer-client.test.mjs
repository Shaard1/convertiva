import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "../sdk/convertiva.mjs";

test("client submits the multipart contract, polls and downloads with the same identity", async context => {
  const paths = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    paths.push(url.pathname);
    assert.equal(options.headers.Authorization, "Bearer fixture");
    assert.equal(options.redirect, "error");
    if (options.body) {
      assert.equal(options.headers["Idempotency-Key"], "request-fixture");
      assert.equal(options.body.get("files").name, "sample.png");
      assert.deepEqual(JSON.parse(options.body.get("job")).tasks.convert, {
        operation: "convert", tool: "image", output_format: "webp",
      });
      return Response.json({ data: { id: "job_1" } }, { status: 202 });
    }
    if (url.pathname.endsWith("/download")) return new Response("fixture bytes");
    return Response.json({ data: { status: "finished" } });
  });
  const api = createClient("https://example.invalid", "fixture");
  const job = await api.submit([new File(["bytes"], "sample.png")], { tool: "image", output_format: "webp" }, "request-fixture");
  assert.equal((await api.status(job.id)).status, "finished");
  assert.equal(await (await api.download(job.id)).text(), "fixture bytes");
  assert.deepEqual(paths, ["/api/v1/jobs", "/api/v1/jobs/job_1", "/api/v1/jobs/job_1/download"]);
});

test("client rejects insecure remote origins and failed downloads", async context => {
  assert.throws(() => createClient("http://example.invalid", "fixture"), /HTTPS/);
  context.mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));
  await assert.rejects(createClient("http://localhost", "fixture").download("job_1"), /403/);
});
