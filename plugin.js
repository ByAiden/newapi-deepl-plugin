export const meta = {
  "apiVersion": 1,
  "key": "byaiden_deepl",
  "name": "DeepL",
  "version": "1.0.0",
  "author": {
    "name": "ByAiden",
    "url": "https://github.com/ByAiden"
  },
  "description": {
    "en": "DeepL text and document translation with character billing and chat access",
    "zh": "DeepL 文本及文档翻译，按字符计费，支持聊天入口"
  },
  "website": "https://developers.deepl.com",
  "baseUrl": "https://api-free.deepl.com",
  "models": [
    "deepl-translate",
    "deepl-zh",
    "deepl-en-us",
    "deepl-ja",
    "deepl-de",
    "deepl-fr",
    "deepl-es",
    "deepl-document"
  ],
  "upstreams": [
    "vendor",
    "new_api"
  ],
  "routes": [
    {
      "method": "POST",
      "path": "/v2/translate",
      "type": "submit",
      "decode": "translate",
      "render": "translated",
      "retainResult": false
    },
    {
      "method": "POST",
      "path": "/v1/translate",
      "type": "submit",
      "decode": "translate",
      "render": "translated",
      "retainResult": false
    },
    {
      "method": "POST",
      "path": "/deepl/v2/translate",
      "type": "submit",
      "decode": "translate",
      "render": "translated",
      "retainResult": false
    },
    {
      "method": "POST",
      "path": "/v2/document",
      "type": "submit",
      "decode": "document",
      "render": "created"
    },
    {
      "method": "GET",
      "path": "/v2/document/:id",
      "type": "query",
      "taskIdParam": "id",
      "render": "status"
    }
  ],
  "usageSchema": {
    "characters": {
      "type": "number",
      "unit": "credit",
      "description": {
        "en": "Source character unit price",
        "zh": "源文字符单价"
      }
    }
  },
  "usageExamples": [
    {
      "label": "1000 characters",
      "facts": {
        "characters": 1000
      }
    }
  ],
  "relay": [
    {
      "incoming_path": "/v1/chat/completions",
      "upstream_path": "/v2/translate",
      "converter": "plugin",
      "models": [
        "deepl-zh",
        "deepl-en-us",
        "deepl-ja",
        "deepl-de",
        "deepl-fr",
        "deepl-es"
      ],
      "auth": {
        "type": "none"
      }
    }
  ],
  "channelConfig": {
    "type": "object",
    "properties": {
      "upstreamType": {
        "type": "string",
        "title": {
          "en": "Upstream type",
          "zh": "上游类型"
        },
        "enum": [
          "deepl",
          "openai"
        ],
        "default": "deepl"
      },
      "glossaries": {
        "type": "object",
        "title": {
          "en": "Shared glossary aliases",
          "zh": "共享术语表别名"
        },
        "additionalProperties": {
          "type": "string",
          "title": "Glossary ID"
        }
      }
    }
  },
  "fetchMode": "batch"
};
const FREE = "https://api-free.deepl.com";
const PAID = "https://api.deepl.com";
const middle = (c) => c.upstream && c.upstream.kind === "new_api";
const relay = (c) => c.config && c.config.upstreamType === "openai";
const base = (c) => (c.baseUrl || FREE).replace(/\/$/, "");
const count = (texts) => texts.reduce((n, s) => n + Array.from(s).length, 0);
function requireThat(ok, msg) {
  if (!ok) throw new Error(msg);
}
function checkFields(obj, allowed) {
  requireThat(obj && typeof obj === "object" && !Array.isArray(obj), "Expected object");
  for (const k of Object.keys(obj)) requireThat(allowed.includes(k), "Unsupported parameter");
}
export function checkKey(c, key) {
  const host = base(c);
  if (!key || /\s/.test(key)) return { error: "Expected one raw API key" };
  if (relay(c)) {
    if (
      !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(host) ||
      /\.deepl\.com(:\d+)?$/i.test(host) ||
      /:fx$/i.test(key) ||
      /^[0-9a-f-]{36}$/i.test(key)
    )
      return { error: "Use a separate HTTPS relay origin and relay key" };
  } else if (host !== (key.endsWith(":fx") ? FREE : PAID)) {
    return { error: "Key requires Base URL " + (key.endsWith(":fx") ? FREE : PAID) };
  }
}
function headers(c) {
  if (middle(c)) {
    requireThat(!/:fx$/i.test(c.apiKey) && !/^[0-9a-f-]{36}$/i.test(c.apiKey), "Use a gateway token");
    return { Authorization: c.authHeader };
  }
  const issue = checkKey(c, c.apiKey);
  if (issue) throw new Error(issue.error);
  return { Authorization: (relay(c) ? "Bearer " : "DeepL-Auth-Key ") + c.apiKey };
}
function api(c) {
  requireThat(middle(c) || !relay(c), "This channel only accepts chat");
  return base(c) + (middle(c) ? "/byaiden_deepl" : "");
}
const flags = [
  "preserve_formatting",
  "outline_detection",
  "enable_beta_languages",
  "show_billed_characters",
];
const tags = ["non_splitting_tags", "splitting_tags", "ignore_tags"];
const choices = {
  split_sentences: ["0", "1", "nonewlines"],
  tag_handling: ["html", "xml"],
  tag_handling_version: ["v1", "v2"],
  model_type: ["latency_optimized", "quality_optimized", "prefer_quality_optimized"],
  formality: ["default", "more", "less", "prefer_more", "prefer_less"],
};
function fields(body) {
  if (body.kind === "json") return body.value;
  requireThat(["form", "multipart"].includes(body.kind), "Expected JSON or multipart");
  const out = Object.create(null);
  for (const k of Object.keys(body.fields)) {
    const a = body.fields[k];
    if (k === "text" || tags.includes(k)) out[k] = a.slice();
    else {
      requireThat(a.length === 1, "Duplicate field");
      if (flags.includes(k)) requireThat(["true", "false", "0", "1"].includes(a[0]), "Expected boolean");
      out[k] = flags.includes(k) ? ["true", "1"].includes(a[0]) : a[0];
    }
  }
  return out;
}
function languages(b) {
  for (const lang of [b.target_lang, b.source_lang === undefined ? "EN" : b.source_lang])
    requireThat(
      typeof lang === "string" && /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(lang),
      "Invalid source_lang or target_lang",
    );
  if (b.formality !== undefined)
    requireThat(choices.formality.includes(b.formality), "Invalid formality");
  if (b.glossary_id !== undefined)
    requireThat(
      b.source_lang && typeof b.glossary_id === "string" && /^[a-z0-9_-]{1,64}$/i.test(b.glossary_id),
      "Provide source_lang and a glossary alias",
    );
}
function resolveGlossary(c, b) {
  if (!b.glossary_id || middle(c)) return b;
  const map = (c.config || {}).glossaries || {};
  requireThat(
    Object.prototype.hasOwnProperty.call(map, b.glossary_id) &&
      /^[a-f0-9-]{36}$/i.test(map[b.glossary_id]),
    "Unknown glossary alias",
  );
  return { ...b, glossary_id: map[b.glossary_id] };
}
function textBody(b) {
  checkFields(b, [
    "text",
    "source_lang",
    "target_lang",
    "context",
    "glossary_id",
    ...flags,
    ...tags,
    ...Object.keys(choices),
  ]);
  languages(b);
  requireThat(
    Array.isArray(b.text) &&
      b.text.length &&
      b.text.length <= 50 &&
      b.text.every((x) => typeof x === "string" && x.length),
    "Expected 1–50 nonempty strings",
  );
  requireThat(b.context === undefined || typeof b.context === "string", "Invalid context");
  for (const k of flags) if (k in b) requireThat(typeof b[k] === "boolean", "Expected boolean");
  for (const k of tags)
    if (k in b)
      requireThat(Array.isArray(b[k]) && b[k].every((x) => typeof x === "string"), "Expected tag list");
  for (const k of Object.keys(choices))
    if (k in b) requireThat(choices[k].includes(b[k]), "Invalid " + k);
  const out = { ...b, show_billed_characters: true };
  requireThat(
    encodeURIComponent(JSON.stringify(out)).replace(/%../g, "x").length <= 131072,
    "Request exceeds 128 KiB",
  );
  return out;
}
export const native = {
  error(c, e) {
    return { message: "Translation request failed", code: e.code };
  },
  translate(c) {
    requireThat(!(c.body.files || []).length, "Unexpected file");
    return {
      kind: "submit",
      action: "translate",
      model: "deepl-translate",
      requestBody: textBody(fields(c.body)),
    };
  },
  document(c) {
    const a = c.body;
    requireThat(
      a.kind === "multipart" && a.files.length === 1 && a.files[0].field === "file",
      "Upload one file",
    );
    const f = a.files[0],
      options = fields(a);
    checkFields(options, ["target_lang", "source_lang", "formality", "glossary_id"]);
    languages(options);
    const ext = f.filename.split(".").pop().toLowerCase();
    const spec = limits(ext);
    requireThat(
      f.filename.includes(".") && f.size > 0 && f.size <= spec.bytes,
      "File exceeds upload limit",
    );
    return {
      kind: "submit",
      action: "document",
      model: "deepl-document",
      requestBody: { ext, options },
    };
  },
  created(c, t) {
    return { document_id: t.task_id, status: "queued" };
  },
  status(c, t) {
    const row = { document_id: t.task_id, status: "queued" };
    if (t.status === "SUCCESS") {
      row.status = "done";
      row.billed_characters = t.data.billed_characters;
      row.download_path = "/v1/tasks/" + t.task_id + "/artifacts/document/content";
    } else if (t.status === "FAILURE") row.status = "error";
    else if (t.status === "IN_PROGRESS") row.status = "translating";
    return row;
  },
  translated(c, t) {
    return t.data;
  },
};
export function buildSubmitRequest(c) {
  if (c.action === "document") {
    const { ext, options } = c.requestBody,
      file = c.files[0];
    const opts = resolveGlossary(c, options);
    const parts = Object.keys(opts).map((name) => ({ name, value: opts[name] }));
    parts.push({ name: "file", fileRef: file.ref, filename: "source." + ext });
    return {
      url: api(c) + "/v2/document",
      method: "POST",
      headers: headers(c),
      action: "document",
      bodyType: "multipart",
      parts,
    };
  }
  return {
    url: api(c) + "/v2/translate",
    method: "POST",
    action: "translate",
    headers: { ...headers(c), "Content-Type": "application/json" },
    body: textBody(resolveGlossary(c, c.requestBody)),
  };
}
function clean(body, size) {
  requireThat(
    body && Array.isArray(body.translations) && body.translations.length === size,
    "Invalid translation count",
  );
  return body.translations.map((x) => {
    requireThat(
      x &&
        typeof x.text === "string" &&
        Number.isInteger(x.billed_characters) &&
        x.billed_characters >= 0 &&
        x.billed_characters <= 131072,
      "Missing translation or billed_characters",
    );
    const row = { text: x.text, billed_characters: x.billed_characters };
    for (const k of ["detected_source_language", "model_type_used"])
      if (typeof x[k] === "string") row[k] = x[k];
    return row;
  });
}
export function parseSubmitResponse(c, r) {
  if (c.action === "document") {
    const b = r.body;
    requireThat(
      b && typeof b.document_id === "string" && /^[a-z0-9_-]{1,160}$/i.test(b.document_id),
      "Missing document ID",
    );
    const state = limits(c.requestBody.ext);
    if (!middle(c)) {
      requireThat(
        typeof b.document_key === "string" && b.document_key.length > 0,
        "Missing document key",
      );
      state.key = b.document_key;
    }
    return { taskId: b.document_id, state, taskData: { status: "queued" } };
  }
  const translations = clean(r.body, c.requestBody.text.length);
  return {
    taskId: c.publicTaskId,
    taskData: { translations },
    immediate: { status: "SUCCESS", progress: "100%" },
  };
}
export function extractUsage(c) {
  if (c.usagePurpose === "billing_ratios") return null;
  if (c.action === "document") return { characters: limits(c.requestBody.ext).max };
  return { characters: count(c.requestBody.text) };
}
export function extractUsageOnComplete(c, result, data) {
  if (!data) return null;
  if (c.action === "document" || data.status === "done") {
    if (result.status !== "SUCCESS") return null;
    const n = data.billed_characters;
    if (!Number.isInteger(n) || n < 0 || !c.state) return null;
    return { characters: Math.min(c.state.max, Math.max(c.state.min, n)) };
  }
  return { characters: data.translations.reduce((sum, x) => sum + x.billed_characters, 0) };
}

export function signRequest(c, r) {
  if (relay(c)) requireThat(r.url === base(c) + "/v1/chat/completions", "Relay supports chat only");
  return { headers: headers(c) };
}
export function convertRequest(c, r) {
  const b = r.body || {};
  requireThat(
    !r.stream && !b.stream && !b.tools && (!b.n || b.n === 1),
    "Use non-streaming translation without tools",
  );
  const last = Array.isArray(b.messages) && b.messages[b.messages.length - 1];
  requireThat(
    last && last.role === "user" && typeof last.content === "string" && last.content,
    "End with a plain user message",
  );
  const state = { model: r.model, characters: count([last.content]), relay: !!relay(c) };
  const body = textBody({
    text: [last.content],
    target_lang: r.model.replace(/^deepl-/, "").toUpperCase(),
  });
  if (state.relay)
    return {
      path: "/v1/chat/completions",
      body: { model: r.model, stream: false, messages: [{ role: "user", content: last.content }] },
      state,
    };
  return { path: "/v2/translate", body, state };
}
export function convertResponse(c, r) {
  try {
    requireThat(r.status === 200, "Rejected");
    const b = JSON.parse(r.body),
      s = c.state;
    const row = s.relay
      ? { text: b.choices[0].message.content, billed_characters: s.characters }
      : clean(b, 1)[0];
    requireThat(typeof row.text === "string" && row.text.length, "Empty answer");
    const n = row.billed_characters;
    return {
      body: {
        id: "chatcmpl-" + utils.uuid(),
        created: utils.unixNow(),
        object: "chat.completion",
        model: s.model,
        choices: [
          { index: 0, message: { role: "assistant", content: row.text }, finish_reason: "stop" },
        ],
        usage: { prompt_tokens: n, completion_tokens: 0, total_tokens: n },
      },
    };
  } catch (_) {
    return {
      error: {
        status: 502,
        type: "translation_error",
        code: "translation_failed",
        message: "Translation unavailable",
      },
    };
  }
}
export function convertStreamEvent() {
  throw new Error("Streaming is unavailable");
}
export function buildBalanceRequest(c) {
  requireThat(!relay(c), "No usage API for chat relay");
  return { path: "/v2/usage", method: "GET", headers: headers(c) };
}
export function parseBalance(c, r) {
  if (r.status !== 200) return { error: "Usage unavailable" };
  const b = JSON.parse(r.body);
  if (![b.character_count, b.character_limit].every(Number.isFinite))
    return { error: "Missing character limits" };
  return {
    windows: [
      { name: "Characters", used: b.character_count, limit: b.character_limit, unit: "characters" },
    ],
  };
}

// The decoder sees metadata only. Reserve the largest possible document on either origin.
function limits(ext) {
  const office = "doc docx pdf pptx".split(" ").includes(ext);
  const minimum = office || "xlsx xlsm odt rtf zip jpeg jpg png idml mif".split(" ").includes(ext);
  const small = "txt json yaml yml properties strings md markdown resx".split(" ").includes(ext);
  const html = ["htm", "html", "dita"].includes(ext),
    subtitles = ["srt", "vtt"].includes(ext);
  requireThat(
    minimum || small || html || subtitles || ["xml", "xliff", "xlf"].includes(ext),
    "Unsupported document extension",
  );
  const bytes = subtitles
    ? 150000
    : small
      ? 1000000
      : html
        ? 5000000
        : ["jpeg", "jpg", "png"].includes(ext)
          ? 3000000
          : 10000000;
  return { bytes, min: minimum ? 50000 : 0, max: office ? 5000000 : 1000000 };
}
function documentPost(c, id, suffix) {
  requireThat(c.state && c.state.key, "Missing private document state");
  return {
    url: api(c) + "/v2/document/" + encodeURIComponent(id) + suffix,
    method: "POST",
    headers: { ...headers(c), "Content-Type": "application/json" },
    body: { document_key: c.state.key },
  };
}
export function buildQueryRequest(c) {
  if (middle(c))
    return {
      url: api(c) + "/v2/document/" + encodeURIComponent(c.taskId),
      method: "GET",
      headers: headers(c),
    };
  return documentPost(c, c.taskId, "");
}
export function parseTaskResult(c, b) {
  if (b.status === "done") return { status: "SUCCESS", progress: "100%" };
  if (b.status === "error") return { status: "FAILURE", reason: "Document translation failed" };
  if (b.status === "queued") return { status: "QUEUED" };
  if (b.status === "translating") return { status: "IN_PROGRESS" };
  return { status: "UNKNOWN" };
}
export function listArtifacts(t) {
  return t.status === "SUCCESS" && t.action === "document" ? [{ key: "document", type: "file" }] : [];
}
export function buildContentRequest(c) {
  if (c.clientRequest)
    requireThat(
      c.clientRequest.method === "GET" && !Object.keys(c.clientRequest.headers || {}).length,
      "Use one complete GET",
    );
  if (middle(c))
    return {
      url: base(c) + "/v1/tasks/" + encodeURIComponent(c.upstreamTaskId) + "/artifacts/document/content",
      method: "GET",
      headers: headers(c),
    };
  return documentPost(c, c.upstreamTaskId, "/result");
}

// Per-task polling stores the entire vendor response in the user's task history.
// Batch polling lets us explicitly choose the public data for each row.
// DeepL accepts a single document per POST. Select the least recently polled job.
function nextDocument(tasks) {
  return tasks.reduce((a, b) => ((a.state.polled || 0) <= (b.state.polled || 0) ? a : b));
}
export function buildBatchQueryRequest(c) {
  return buildQueryRequest(nextDocument(c.tasks));
}
function publicPoll(task, b) {
  requireThat(b && b.document_id === task.taskId, "Document mismatch");
  const result = parseTaskResult(task, b);
  const data = { status: b.status };
  if (result.status === "SUCCESS") {
    const n = b.billed_characters;
    requireThat(Number.isInteger(n) && n >= 0 && n <= task.state.max, "Missing document usage");
    data.billed_characters = Math.max(task.state.min, n);
  }
  return { ...result, taskId: task.taskId, data };
}
export function parseBatchResult(c, body) {
  const task = nextDocument(c.tasks);
  const row = publicPoll(task, body);
  if (row.status === "IN_PROGRESS" || row.status === "QUEUED")
    row.state = { ...task.state, polled: utils.unixNow() };
  return [row];
}