# LLM Stream Inspector

Paste a captured server-sent event stream to reconstruct assistant text and inspect individual API events offline. 粘贴模型输出的 SSE 记录，在本地还原文本并逐条检查事件。

[Open the live app](https://damienharry.github.io/llm-stream-inspector/)

## Try it

Download [index.html](./index.html) and open it in a modern browser. The application runs entirely on your device, with no install, account, API key, or build step.

## Examples

Three built-in captures demonstrate common text deltas from Chat Completions, Responses and Anthropic Messages. The first reconstructs `Hello world` from two chunks. Multiple choices or output items keep separate text buffers. Expand an event to see its unmodified data payload.

The inspector handles comments, multiline data, CRLF, provider errors, invalid JSON and common completion markers. Unknown events stay in the log. Tool calls, reasoning deltas, audio, and image events are available as raw payloads. A final unterminated block is accepted for inspecting partial captures. No API keys, requests or proxy configuration are needed.

## Contributing

If you find an edge case, open an issue with a small, non-sensitive input, the expected output, and the browser you used. Fixes and accessibility improvements are welcome.

## License

[MIT](./LICENSE).

## Share a failure without the prompt

Choose **Counts only** for a small JSON report with fixed keys, event and text-stream counts, a completion-marker flag, and totals for malformed, failed and interrupted events. It excludes names, identifiers, prompts, text deltas and provider messages. Inspect even these counts before sharing. **Full report** includes the raw data fields. Loading another capture or clearing the text invalidates both exports.

The inspector separates Responses content parts and Anthropic text blocks. If a multi-choice Chat Completions chunk lacks indexes, the viewer falls back to the positions within that chunk and flags the ambiguity. Fragmented or reordered chunks may need manual inspection. A completion marker may coexist with errors or truncated output. Each event contributes to at most one issue count. The log displays 300 events, while reports cover up to 20,000 events and four million UTF-16 code units.

**中文**　“仅统计”导出固定字段的事件数量和异常计数，不含原始文本、事件名或模型回复。完整报告含原文。结束标记不代表每条回答都已完整返回。需要核对工具调用时，可使用 [StreamLoom](https://github.com/DamienHarry/streamloom)。

Run `node --test test.cjs` with Node 18+ to exercise the parser shipped in the page.
