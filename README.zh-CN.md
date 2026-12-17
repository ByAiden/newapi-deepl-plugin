---
locale: zh-CN
---

# New API 的 DeepL 翻译插件

[English](README.md) | **简体中文**

上传并启用 `plugin.js`，新建类型 61 任务插件渠道，选择 `byaiden_deepl`。先配置价格再开放访问。模型列表是插件的路由名。切换已有渠道的插件前请备份模型配置。

- `upstreamType=deepl` 使用官方密钥原文。以 `:fx` 结尾的密钥对应默认地址 `https://api-free.deepl.com`，其余官方密钥对应 `https://api.deepl.com`。每渠道使用一把密钥，文档下载完成前保持配置不变。
- `upstreamType=openai` 使用独立的 HTTPS 中转根地址和中转密钥。只启用中转支持的聊天翻译模型。插件会拒绝可识别的 DeepL 密钥。原生翻译、文档和账号操作需要官方 API。
- 双层网关安装同一版本。外层类型 60 New API 渠道在上游任务插件中选择此插件，填写中间层根地址与专用令牌，中间层使用类型 61。两层都需配置价格。请保护中间层令牌，建议将重试次数设为零，避免超时后重复提交和扣费。

## 文本和聊天

将 `GATEWAY` 设为网关根地址，`TOKEN` 设为网关令牌。客户端使用 Bearer，插件向官方发送 `DeepL-Auth-Key`。

```sh
curl -sS "$GATEWAY/v2/translate" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"text":["Hello!","Thank you."],"target_lang":"ZH","context":"A letter."}'
curl -sS "$GATEWAY/v1/chat/completions" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"model":"deepl-zh","messages":[{"role":"user","content":"Good morning."}]}'
```

`POST /v2/translate`、`/v1/translate` 和 `/deepl/v2/translate` 接受 JSON 或重复 `text` 字段的 multipart。宿主会拒绝 URL 编码表单。传入 1 至 50 条非空字符串和 `target_lang`，省略 `source_lang` 自动检测。整个请求含编码开销应在 128 KiB 以内。支持 `context`、`formality`、`split_sentences`、`preserve_formatting`、`model_type`、`enable_beta_languages`、HTML/XML `tag_handling`、`tag_handling_version`、`outline_detection`、`non_splitting_tags`、`splitting_tags`、`ignore_tags`。语言和选项组合以官方支持为准。即时任务使用 `retainResult: false`，请自行保存响应。

聊天只翻译最后一条纯字符串 user 消息，忽略之前的消息和系统指令。模型后缀指定目标语言 ZH、EN-US、JA、DE、FR、ES，保持模型名不变。关闭流式，不支持工具、多候选或提示词指定目标语言。高级选项请走原生接口。

## 文档

使用 multipart 上传一个 `file`，必填 `target_lang`，可选 `source_lang`、`formality` 和 `glossary_id`。以下示例需要 jq。只上传一次，随后重复 GET 直到 `done` 或 `error`。

```sh
job=$(curl -fsS "$GATEWAY/v2/document" -H "Authorization: Bearer $TOKEN" -F target_lang=DE -F file=@note.txt | jq -er .document_id)
curl -fsS "$GATEWAY/v2/document/$job" -H "Authorization: Bearer $TOKEN"
```

完成后用同一 Bearer 令牌向网关返回的相对路径 `download_path` 发起 GET，立即保存字节。路径为 `/v1/tasks/{document_id}/artifacts/document/content`。客户端只看到网关任务 ID。文档密钥留在私有状态，网关通过文件代理向官方发起 POST。仅可完整下载一次，禁用预览、HEAD、分段、缓存和自动重试。中断也可能消耗下载机会。若宿主签发临时文件链接，应像令牌一样保管。每轮每个渠道批次轮询一个文档，优先检查等待最久的任务。队列较长时需更多时间。请保护网关存储和备份。

插件按扩展名与十进制 MB 限制上传。官方校验文件内容和提取后的字符数，宿主限制可能更低。

| 扩展名 | MB | 最低字符 | 预扣字符 |
|---|---:|---:|---:|
| doc docx pptx pdf | 10 | 50000 | 5000000 |
| xlsx xlsm odt rtf zip (SCORM) idml mif | 10 | 50000 | 1000000 |
| jpg jpeg png | 3 | 50000 | 1000000 |
| txt json yaml yml properties strings md markdown resx | 1 | 0 | 1000000 |
| htm html dita | 5 | 0 | 1000000 |
| xml xlf xliff | 10 | 0 | 1000000 |
| srt vtt | 0.15 | 0 | 1000000 |

解码器只能读取文件元数据，因此按两个官方域名中较高的字符上限预扣。短 TXT 也需足够余额。完成后按 `billed_characters` 与格式最低值中的较高者结算。用量无效或缺失时无法确认成功，重新提交前请检查停滞任务。

## 定价

下面按每百万源文字符 20 美元示范售价，在模型默认价格中填写表达式。请按实际成本自行设定毛利，插件不提供官方报价。

| 模型 | 表达式 |
|---|---|
| `deepl-translate`, `deepl-document` | `tier("base", u("characters") * 0.00002)` |
| `deepl-zh`, `deepl-en-us`, `deepl-ja`, `deepl-de`, `deepl-fr`, `deepl-es` | `tier("base", p * 20 + c * 0)` |

原生文本按 `text` 的 Unicode 码点数预扣，强制 `show_billed_characters=true`，最终合计每项返回的字符数。`context` 免费。页面的 1 credit 对应 1 字符。示例价格下，最低 5 万字符的文件每份至少 1 美元。聊天借用普通输入 token 字段 `p` 记录官方计费字符数，中转则记录最后一条用户原文的码点数，输出 `c` 单价为零。中转实际成本可能不同，宿主预扣时可能先估算 token。插件专用任务价优先于默认价，模型价格同步不含专用价，需两层分别设置。

## 管理员操作

渠道 `glossaries` 将允许共享的别名映射到术语表 UUID，客户端在 `glossary_id` 中传别名并指定匹配的 `source_lang`。该渠道所有用户均可应用已配置的别名。需隔离的用户组请分渠道。共享接口不开放账号用量或术语表管理。管理员余额钩子读取 `/v2/usage`。

本地使用 Node 22+，让 `DEEPL_KEY_FILE` 指向仅当前用户可读写的官方密钥普通文件，权限 0600。请保护输出。`node tools/admin.mjs languages` 查询文本语言，追加 `translate_document` 查询文档语言。其他子命令有 `usage`、`list`、`get UUID`。仅在确需改动账号时执行 `create NAME EN DE --confirm` 并从标准输入提供 TSV，或执行 `delete UUID --confirm`。删除不可恢复。工具按密钥后缀选择官方地址。

## 验证和参考

运行 `node --test`、`new-api plugin lint plugin.js`、`new-api plugin test plugin.js --fixture test/golden.json`。许可为 Apache-2.0。

[Text](https://developers.deepl.com/api-reference/translate/request-translation) · [Documents](https://developers.deepl.com/api-reference/document/upload-and-translate-a-document) · [Limits](https://developers.deepl.com/docs/resources/usage-limits) · [Glossaries](https://developers.deepl.com/api-reference/multilingual-glossaries/create-a-glossary) · [Languages](https://developers.deepl.com/docs/languages/using-the-languages-api) · [Usage](https://developers.deepl.com/api-reference/usage-and-quota/check-usage-and-limits)
