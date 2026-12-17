// Local operator tool. Never expose this process as an HTTP server.
import { readFileSync, lstatSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function operation(args, entries) {
  const [cmd, arg, src, dst, confirm] = args;
  const root = "/v3/glossaries";
  if (cmd === "usage" && args.length === 1) return { path: "/v2/usage" };
  if (
    cmd === "languages" &&
    args.length <= 2 &&
    (!arg || ["translate_text", "translate_document"].includes(arg))
  )
    return { path: "/v3/languages?resource=" + (arg || "translate_text") };
  if (cmd === "list" && args.length === 1) return { path: root };
  if (/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(arg)) {
    if (cmd === "get" && args.length === 2) return { path: root + "/" + arg };
    if (cmd === "delete" && args.length === 3 && src === "--confirm")
      return { path: root + "/" + arg, method: "DELETE" };
  }
  if (
    cmd === "create" &&
    args.length === 5 &&
    confirm === "--confirm" &&
    arg.trim() &&
    [src, dst].every((s) => /^[a-z]{2,3}$/i.test(s)) &&
    entries &&
    entries.includes("\t")
  ) {
    return {
      path: root,
      method: "POST",
      body: {
        name: arg,
        dictionaries: [
          {
            source_lang: src.toLowerCase(),
            target_lang: dst.toLowerCase(),
            entries,
            entries_format: "tsv",
          },
        ],
      },
    };
  }
  throw new Error("Check command arguments and confirmation");
}

async function main(args) {
  const op = operation(args, args[0] === "create" ? readFileSync(0, "utf8") : undefined);
  const file = process.env.DEEPL_KEY_FILE;
  const st = lstatSync(file);
  if (!st.isFile() || (st.mode & 0o777) !== 0o600 || st.uid !== process.getuid()) throw new Error();
  const key = readFileSync(file, "utf8").trim();
  if (!key || /\s/.test(key)) throw new Error();
  const host = key.endsWith(":fx") ? "https://api-free.deepl.com" : "https://api.deepl.com";
  const res = await fetch(host + op.path, {
    redirect: "error",
    method: op.method || "GET",
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: "DeepL-Auth-Key " + key, "Content-Type": "application/json" },
    body: op.body ? JSON.stringify(op.body) : undefined,
  });
  if (!res.ok) {
    console.error("DeepL HTTP", res.status);
    process.exitCode = 1;
    return;
  }
  const text = await res.text();
  if (text.includes(key)) throw new Error();
  console.log(text || "OK");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(() => {
    console.error("Check arguments, DEEPL_KEY_FILE, permissions and connection.");
    process.exitCode = 1;
  });
}
