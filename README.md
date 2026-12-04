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
