# LLM Stream Inspector · 流式响应检查器

日志里有 `[DONE]`，为什么客户端还在等？用保存的 SSE 或 HAR 检查最后一条数据能否派发，模拟中文和表情在字节之间被截断的情况。

[试用未结束的事件](https://damienharry.github.io/llm-stream-inspector/) · [试用三条 HAR 记录](https://damienharry.github.io/llm-stream-inspector/#har) · [单文件应用](index.html) · [English](README.md)

[![记录中能读出三条数据，浏览器能派发两条。逐块解码时损坏的表情可通过连续解码还原。](docs/zh-CN-1220.png)](https://damienharry.github.io/llm-stream-inspector/)

[手机界面预览](docs/zh-CN-390.png) · 点「下载离线版」保存单文件应用和内置示例。

## 先试两种故障

1. 打开 [index.html](index.html)。[默认样例](examples/tail.sse) 里有两条文字和一条结束标记。最后一行只有一次换行。点「定位未发出的数据」，可看到第 5 行的 `[DONE]`。按 [SSE 规则](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation)，浏览器读到空行才会派发该数据块。
2. 选择「末尾文字没收到」并载入。勾选「只看可派发的事件」，`Morning tide` 会变成 `Morning`。再载入[正常结束的样例](examples/full.sse)对照。
3. 回到默认样例。把 🌊 的四个字节切成 `F0 9F | 8C 8A`。对两块分别解码得到 `���`，用同一个解码器保留状态可以还原 🌊。也可改在第 1 或第 3 个字节后切开。

这里演示的是已保存文本重新编码后的分块情况。HAR 通常不记录网络实际分块，复制粘贴或记录工具也可能改变换行符。排查时请同时核对原始服务端输出。

## 给开发者一份可重放的样例

点「预览将保存的完整样例」，再点「保存复现样例」。它只根据字符宽度、该字符中的切分点和末尾换行类型，从 21 份固定样例里选一份。它们统一使用合成的 Chat Completions 数据，不能还原真实的接口错误、请求参数或延迟。

把下载的 JSON 重新打开即可验证。也可以用 Node.js 18 或更高版本执行下列命令，无需安装依赖。

```sh
node wire.cjs --case examples/tail.sse > split.case.json
node wire.cjs --replay split.case.json
```

[示例 JSON](examples/tail.case.json) 中的 `chunksBase64` 是两块按顺序发送的字节，`expected` 列出预期结果。测试自己的客户端时，分别送入这两块数据，然后结束流。预期文字为 `Hi 🌊`，可派发 2 条事件，结束标记尚未派发。解码器与逐行解析器都需要保留跨块状态。

## 从一份 HAR 找到工具调用

载入[合成 HAR](examples/streams.har)。编号按 `log.entries` 中的位置从 1 算起。只列编号和正文状态。

| 条目 | 操作 |
| --- | --- |
| #2 | 查看纯文本响应，检查结束标记为什么待发。 |
| #3 | 打开 Base64 正文。4 条事件中交错记录了两次工具调用。 |
| #4 | 未保存正文，无法从这份文件复原。 |

在 #3 点击「保存 SSE · 含原文」，交给 [StreamLoom](https://github.com/DamienHarry/streamloom) 逐条查看参数来自哪一行。两个仓库相邻时，可以将合成样例直接传给命令行工具。

```sh
node wire.cjs --list examples/streams.har
node wire.cjs --entry 2 examples/streams.har
node wire.cjs --entry 3 --body examples/streams.har | node ../streamloom/summary.cjs --check -
```

最后一条命令会从 4 个片段还原 2 次完整调用。`--body` 输出原始正文，只应传给可信的本地程序。

## 在提交前检查

```sh
node wire.cjs --check examples/full.sse
node wire.cjs --check examples/tail.sse
```

第一条应返回 0，第二条特意返回 1。命令行默认只输出计数和标记，区分记录中的 `completionMarker` 和实际可派发的 `dispatchedMarker`。可用 `-` 读取标准输入。

- 返回 0 表示结束标记可派发，没有待发数据或已识别的内容异常。结束标记本身无法保证模型成功完成任务。
- 返回 1 表示缺少可派发的结束标记、仍有数据待发，或存在内容错误、取消、截断等情况。
- 返回 2 表示输入、文件或选项有误。

## 数据与边界

- 可还原常见 Chat Completions、Responses 和 Anthropic Messages 文本增量。多选项缺失索引时按本块顺序推断并提示。图片、音频和未知事件保留在日志里。
- HAR 可能包含身份信息和私密内容。请只打开可信文件。应用在本机解析完整文件，选择后显示响应正文，不发起模型请求，不保存浏览器记录。浏览器扩展、剪贴板和下载目录由使用者管理。
- 网页的「仅导出统计」保留原有 `sse-summary/1` 格式。计数也可能透露活动量。「完整 JSON」「保存 SSE」包含原文。编辑后按 LF 保存。「下载离线版」只保存程序与内置示例。
- 支持 UTF-8 SSE 和未压缩的 `.har` 或 `.har.json`。根据 MIME 类型或响应头识别 `text/event-stream`，只读内嵌文字或规范的 Base64。HAR 上限 32 MB、50,000 条记录。单条正文上限为 12 MB、400 万个 UTF-16 单元、20,000 条数据事件。
- UTF-8 分块统计包含注释和元数据。每种宽度显示首个对应字符。字面形式的 `\u` 转义属于 ASCII。一个可见字形可能由多个字符组成。

开发时运行 `node build.cjs` 更新页面，执行 `node build.cjs --check` 与 `node --test test.cjs wire.test.cjs` 复核。可选的[浏览器测试](browser_test.py)使用 Python 和 Playwright，测试数据只在本地提供。反馈问题请使用合成样例。

[MIT 许可](LICENSE) · 独立项目。
