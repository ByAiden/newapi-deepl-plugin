---
locale: en
translations:
  zh-CN: README.zh-CN.md
---

# DeepL for New API

**English** | [简体中文](README.zh-CN.md)

Install and enable `plugin.js`. Create a type 61 Task Plugin channel, select `byaiden_deepl`, and set model prices before opening access. The model list contains plugin routing names. Copy existing model settings before changing the selector.

- `upstreamType=deepl` accepts a raw key ending in `:fx` at `https://api-free.deepl.com` (default). Other official keys require `https://api.deepl.com`. Use a single key per channel and keep it in place until downloads finish.
- `upstreamType=openai` needs a separate HTTPS relay origin and relay credential. Enable only the chat models the relay translates by name. The plugin rejects recognizable DeepL keys on this route. Native translation and account operations require the official API.
- For two gateways install the same version on both. Bind the outer type 60 New API channel to this upstream task plugin with the middle gateway root and its Bearer token. Use type 61 on the middle. Configure both price lists. Keep the middle token private and dedicated. Set retries to zero to avoid duplicate charges on ambiguous submissions.

## Translate

Set `GATEWAY` to the gateway origin and `TOKEN` to your gateway token. Native requests use Bearer authentication. Only the upstream gets `DeepL-Auth-Key`.

```sh
curl -sS "$GATEWAY/v2/translate" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"text":["Hello!","Thank you."],"target_lang":"ZH","context":"A letter."}'
curl -sS "$GATEWAY/v1/chat/completions" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"model":"deepl-zh","messages":[{"role":"user","content":"Good morning."}]}'
```

`POST /v2/translate`, `/v1/translate` and `/deepl/v2/translate` accept JSON or multipart with repeated `text` fields. The host rejects URL-encoded forms. Provide 1–50 nonempty strings and `target_lang`. Omit `source_lang` for detection. Keep the entire request within 128 KiB including encoding overhead. Options include `context`, `formality`, `split_sentences`, `preserve_formatting`, `model_type`, `enable_beta_languages`, HTML/XML `tag_handling`, `tag_handling_version`, `outline_detection`, `non_splitting_tags`, `splitting_tags` and `ignore_tags`. Language and option compatibility depends on DeepL. Immediate results use `retainResult: false`. Save the response.

Chat translates only the final plain string user message. Earlier messages including system instructions are ignored. Use a model suffix for the target language (ZH, EN-US, JA, DE, FR or ES). Keep names unchanged. No streaming, tools, multiple candidates or prompt-based target selection. Use native translation for advanced options.

## Documents

Upload one multipart `file` with `target_lang` and optional `source_lang`, `formality`, `glossary_id`. This example requires jq. Upload once and repeat only the GET until `done` or `error`.

```sh
job=$(curl -fsS "$GATEWAY/v2/document" -H "Authorization: Bearer $TOKEN" -F target_lang=DE -F file=@note.txt | jq -er .document_id)
curl -fsS "$GATEWAY/v2/document/$job" -H "Authorization: Bearer $TOKEN"
```

On `done`, GET `download_path` relative to the gateway with the same Bearer token and save the bytes immediately. The path is `/v1/tasks/{document_id}/artifacts/document/content`. The public ID belongs to the gateway. The plugin keeps the document key private and sends a POST to DeepL through the artifact proxy. Only one complete download is available. Avoid HEAD, preview, range, caching or retries. An interrupted transfer can consume the result. Protect any signed artifact links as credentials. Each polling cycle checks one document per channel batch, prioritizing the least recently checked job. Larger queues take longer. Keep gateway storage and backups private.

The plugin limits uploads by extension and size in decimal MB. DeepL validates content and extracted characters. Gateway limits can be lower.

| Extensions | MB | Minimum characters | Hold |
|---|---:|---:|---:|
| doc docx pptx pdf | 10 | 50000 | 5000000 |
| xlsx xlsm odt rtf zip (SCORM) idml mif | 10 | 50000 | 1000000 |
| jpg jpeg png | 3 | 50000 | 1000000 |
| txt json yaml yml properties strings md markdown resx | 1 | 0 | 1000000 |
| htm html dita | 5 | 0 | 1000000 |
| xml xlf xliff | 10 | 0 | 1000000 |
| srt vtt | 0.15 | 0 | 1000000 |

The decoder sees file metadata only. The hold covers the largest character limit across both origins. Even a short TXT needs sufficient credit for this hold. Successful jobs settle on `billed_characters` with the format minimum. Invalid or missing counts prevent successful polling. Inspect stalled jobs before resubmitting.

## Pricing

Example sale price of $20 per million source characters. Set these expressions under model default pricing. Choose your own margin based on your costs. The plugin supplies no official rate.

| Models | Expression |
|---|---|
| `deepl-translate`, `deepl-document` | `tier("base", u("characters") * 0.00002)` |
| `deepl-zh`, `deepl-en-us`, `deepl-ja`, `deepl-de`, `deepl-fr`, `deepl-es` | `tier("base", p * 20 + c * 0)` |

Native text reserves Unicode code points in `text` only, forces `show_billed_characters=true` and settles the sum across translations. Context is free. One displayed credit equals one character. A 50000-character minimum costs $1 at this rate. Chat uses the ordinary input token field `p` for official billed characters or the last user string’s Unicode length on a relay. Output `c` costs zero. The relay’s actual invoice can differ. The host may estimate tokens during preauthorization. Plugin-specific task overrides take precedence and require configuration on each gateway because model price sync omits them.

## Operator access

Map a shareable alias to a glossary UUID in channel `glossaries`. Clients supply this alias as `glossary_id` with matching `source_lang`. Every user of that channel can apply configured aliases. Use dedicated channels for separate groups. The shared API has no user-facing glossary management or account usage endpoint. Admin balance hooks read `/v2/usage`.

Run `tools/admin.mjs` locally with Node 22+ and `DEEPL_KEY_FILE` pointing to an owner-only regular file (0600) holding your official key. Keep output private. `node tools/admin.mjs languages` reads text languages. Append `translate_document` for documents. Other commands are `usage`, `list` and `get UUID`. Only run `create NAME EN DE --confirm` with TSV on stdin or `delete UUID --confirm` when intentionally changing the account. Deletion is irreversible. The tool selects the official host by key suffix.

## Verification and references

Run `node --test`, `new-api plugin lint plugin.js` and `new-api plugin test plugin.js --fixture test/golden.json`. Apache-2.0.

[Text](https://developers.deepl.com/api-reference/translate/request-translation) · [Documents](https://developers.deepl.com/api-reference/document/upload-and-translate-a-document) · [Limits](https://developers.deepl.com/docs/resources/usage-limits) · [Glossaries](https://developers.deepl.com/api-reference/multilingual-glossaries/create-a-glossary) · [Languages](https://developers.deepl.com/docs/languages/using-the-languages-api) · [Usage](https://developers.deepl.com/api-reference/usage-and-quota/check-usage-and-limits)
