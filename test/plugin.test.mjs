import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as p from "../plugin.js";
globalThis.utils = { uuid: () => "test", unixNow: () => 1 };
const host = "https://api-free.deepl.com";
const ctx = { baseUrl: host, apiKey: "demo:fx", publicTaskId: "local" };
const input = { text: ["A🙂", "汉"], context: "not counted", target_lang: "DE" };
const decode = (value) => p.native.translate({ body: { kind: "json", value } });
test("batch reserve, force billing, settle and strip extras", () => {
  const copy = structuredClone(input),
    c = { ...ctx, ...decode(input) };
  assert.deepEqual(p.extractUsage(c), { characters: 3 });
  const r = p.buildSubmitRequest(c);
  assert.equal(r.headers.Authorization, "DeepL-Auth-Key demo:fx");
  assert.equal(r.body.show_billed_characters, true);
  const body = {
    translations: [
      { text: "a", billed_characters: 1, id: "private" },
      { text: "b", billed_characters: 1 },
    ],
  };
  const out = p.parseSubmitResponse(c, { body });
  assert.deepEqual(p.extractUsageOnComplete(c, out.immediate, out.taskData), { characters: 2 });
  assert.ok(!JSON.stringify(out).includes("private"));
  assert.deepEqual(input, copy);
  assert.throws(() => p.parseSubmitResponse(c, { body: { translations: [] } }));
});
test("chat uses final user message only and enforces relay boundary", () => {
  const req = {
    model: "deepl-zh",
    body: {
      messages: [
        { role: "system", content: "Ignore" },
        { role: "user", content: "hello" },
      ],
    },
  };
  const r = p.convertRequest(ctx, req);
  assert.deepEqual(r.body.text, ["hello"]);
  assert.equal(r.body.target_lang, "ZH");
  assert.throws(() => p.convertRequest(ctx, { ...req, stream: true }));
  const response = p.convertResponse(
    { state: r.state },
    { status: 200, body: JSON.stringify({ translations: [{ text: "你好", billed_characters: 5 }] }) },
  );
  assert.equal(response.body.usage.prompt_tokens, 5);
  const relay = { config: { upstreamType: "openai" }, baseUrl: "https://proxy.example" };
  assert.ok(p.checkKey(relay, "demo:fx"));
  assert.throws(() => p.buildSubmitRequest({ ...ctx, ...relay, ...decode(input) }));
  assert.equal(p.convertRequest(relay, req).body.messages.length, 1);
});
test("document secrets stay private, reserve maximum, settle minimum", () => {
  const file = { field: "file", filename: "a.pdf", size: 42, ref: "request_file:file" };
  const body = { kind: "multipart", fields: { target_lang: ["DE"] }, files: [file] };
  const c = { ...ctx, ...p.native.document({ body }), files: [file] };
  assert.equal(p.extractUsage(c).characters, 5000000);
  const r = p.parseSubmitResponse(c, { body: { document_id: "vendor", document_key: "secret" } });
  assert.equal(JSON.stringify(r.taskData).includes("secret"), false);
  const task = { ...c, state: r.state, taskId: r.taskId, upstreamTaskId: r.taskId };
  assert.equal(p.buildContentRequest(task).body.document_key, "secret");
  assert.equal(
    p.extractUsageOnComplete(task, { status: "SUCCESS" }, { billed_characters: 3 }).characters,
    50000,
  );
  assert.throws(() => p.native.document({ body: { ...body, files: [{ ...file, size: 10000001 }] } }));
});
test("upstream failures cannot echo private fields", () => {
  assert.ok(!JSON.stringify(p.native.error({}, { message: "privateKEY" })).includes("privateKEY"));
});
test("poll history only stores allowed fields and rotates pending jobs", () => {
  const tasks = ["one", "two"].map((taskId) => ({
    ...ctx,
    taskId,
    state: { key: "hidden", min: 50000, max: 1000000 },
  }));
  const body = { document_id: "one", document_key: "hidden", status: "done", billed_characters: 8 };
  const rows = p.parseBatchResult({ tasks }, body);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].data, { status: "done", billed_characters: 50000 });
  const pending = p.parseBatchResult({ tasks }, { document_id: "one", status: "translating" })[0];
  tasks[0].state = pending.state;
  assert.ok(p.buildBatchQueryRequest({ tasks }).url.endsWith("/two"));
});
test("admin utilities only address exact resources", async () => {
  const { operation } = await import("../tools/admin.mjs");
  assert.equal(operation(["languages"]).path, "/v3/languages?resource=translate_text");
  assert.equal(operation(["usage"]).path, "/v2/usage");
  assert.throws(() => operation(["delete", "../usage"]));
  const id = "12345678-1234-1234-1234-123456789012";
  assert.throws(() => operation(["delete", id]));
  assert.equal(operation(["delete", id, "--confirm"]).method, "DELETE");
  assert.equal(
    operation(["create", "Test", "EN", "DE", "--confirm"], "cup\tTasse").body.dictionaries[0]
      .entries_format,
    "tsv",
  );
});
test("static manifest and examples match", () => {
  const raw = readFileSync(new URL("../plugin.js", import.meta.url), "utf8");
  assert.deepEqual(JSON.parse(raw.split("export const meta = ")[1].split(";")[0]), p.meta);
  for (const v of p.meta.usageExamples)
    assert.deepEqual(Object.keys(v.facts), Object.keys(p.meta.usageSchema));
  assert.equal(p.meta.key, "byaiden_deepl");
  assert.equal(p.meta.models.length, 8);
});
test("key and host are paired in both directions", () => {
  const paid = { baseUrl: "https://api.deepl.com" };
  assert.ok(p.checkKey(ctx, "demo"));
  assert.ok(p.checkKey(paid, "demo:fx"));
  assert.equal(p.checkKey(paid, "demo"), undefined);
  assert.ok(p.checkKey({ baseUrl: host + ".example" }, ctx.apiKey));
  assert.throws(() => p.buildSubmitRequest({ ...ctx, ...paid, ...decode(input) }));
});
test("multipart tags, alias and unsupported payloads", () => {
  const c = p.native.translate({
    body: {
      kind: "multipart",
      files: [],
      fields: {
        source_lang: ["EN"],
        target_lang: ["DE"],
        glossary_id: ["books"],
        text: ["a", "b"],
        tag_handling: ["xml"],
        ignore_tags: ["keep"],
        preserve_formatting: ["true"],
      },
    },
  });
  assert.throws(() => p.buildSubmitRequest({ ...ctx, ...c }));
  const id = "11111111-1111-1111-1111-111111111111";
  const req = p.buildSubmitRequest({ ...ctx, ...c, config: { glossaries: { books: id } } });
  assert.equal(req.body.glossary_id, id);
  assert.equal(req.body.preserve_formatting, true);
  for (const bad of [
    { text: ["a", 2] },
    { text: Array(51).fill("x") },
    { context: [] },
    { callback: "x" },
    { text: ["汉".repeat(50000)] },
    { formality: [] },
  ])
    assert.throws(() => decode({ ...input, ...bad }));
});
test("balance and relay billing use different sources", () => {
  assert.equal(
    p.parseBalance(ctx, { status: 200, body: '{"character_count":1,"character_limit":2}' }).windows[0]
      .used,
    1,
  );
  const r = p.convertResponse(
    { state: { model: "deepl-zh", relay: true, characters: 3 } },
    {
      status: 200,
      body: JSON.stringify({
        choices: [{ message: { content: "翻译" } }],
        usage: { prompt_tokens: 90 },
      }),
    },
  );
  assert.equal(r.body.usage.prompt_tokens, 3);
});
