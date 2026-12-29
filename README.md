# LLM Stream Inspector

**Your log has `[DONE]`. Did the browser get it?** Check a saved SSE or HAR, see the final pending block, and reproduce a broken UTF-8 split with two synthetic chunks.

[Try the missing event](https://damienharry.github.io/llm-stream-inspector/) · [Try a HAR](https://damienharry.github.io/llm-stream-inspector/#har) · [Single HTML file](index.html) · [简体中文](README.zh-CN.md)

[![Three data blocks are readable, two can dispatch. Decoding the wave emoji across both chunks restores it.](docs/en-US-1220.png)](https://damienharry.github.io/llm-stream-inspector/)

[Small screen preview](docs/en-US-320.png) · **Save app** downloads the standalone page with built-in samples. It excludes the current capture.

## A 30-second diagnosis

1. Open `index.html`. The [first capture](examples/tail.sse) contains two text chunks and `[DONE]` with just one newline. **3** blocks are readable, **2** have the blank line needed to dispatch. Click **Find the pending data** to go to line 5.
2. Choose **Last word pending**, then **Load**. Toggle **Use dispatchable events only**. The text changes from `Morning tide` to `Morning`. Compare the [complete stream](examples/full.sse).
3. Load the first example again. Split `F0 9F | 8C 8A`. Decoding the two pieces independently produces `���`. One streaming decoder recovers 🌊. Try the other two cuts.

The split is a simulation. Saved response text cannot tell us how the network, proxy or SDK actually divided it. A HAR recorder or clipboard may change line endings. Compare the original bytes before changing server code.

## Give a maintainer a small fixture

**Save test case** writes one of 21 fixed JSON fixtures. It uses only a character width, split position within that character and final delimiter type. It always emits a synthetic Chat Completions stream, even for other providers. It does not reproduce a provider payload, error message or real timing. Review the preview, then reopen the file here or use the CLI.

```sh
node wire.cjs --case examples/tail.sse > split.case.json
node wire.cjs --replay split.case.json
```

[The sample fixture](examples/tail.case.json) contains two base64 chunks and expected results. Pass the chunks to a client's parser separately and finish the stream. Do not join them before the test. The sample yields `Hi 🌊`, two dispatched data events and no dispatched completion marker.

```js
const { chunksBase64 } = require("./examples/tail.case.json")
const decoder = new TextDecoder("utf-8", { fatal: true })
let text = ""
for (const b64 of chunksBase64) {
  text += decoder.decode(Buffer.from(b64, "base64"), { stream: true })
}
text += decoder.decode()
console.log(text)
```

This code illustrates the byte-to-text step only. Keep partial lines between calls to the event parser too. Dispatch data on a blank line according to the [HTML event stream rules](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation). At EOF, report an incomplete record separately. The tool does not append missing bytes.

## Open a HAR without printing requests

Load [streams.har](examples/streams.har). Choose an entry by its **one-based position** in `log.entries`. The selector exposes only that position and the saved body state.

| Entry | What to check |
| --- | --- |
| #2 | Plain text. The last marker is pending. |
| #3 | Base64. Four events hold two interleaved tool calls. |
| #4 | No saved body. Recover the response from a different recording. |

Open only trusted captures. A HAR file can include passwords, cookies, prompts and private replies. The whole file is parsed locally. The selected response is shown as raw text. No capture is sent to a provider or saved in local storage. Browser extensions, clipboards and downloads are outside this page's control.

## Command line

Node.js 18+ with no install. Use `-` for stdin. Default output is a fixed set of counts and flags. `--check` returns 0 for a dispatched completion marker with no pending data or flagged events, 1 for a review, and 2 for an option or input error. A provider can finish incorrectly even when the marker is present.

```sh
node wire.cjs --check examples/full.sse
node wire.cjs --list examples/streams.har
node wire.cjs --entry 2 examples/streams.har
node wire.cjs --check examples/tail.sse
```

The last command deliberately exits 1. The [CLI summary](lib/stream.cjs) separates `completionMarker` from `dispatchedMarker`. The browser's older **Counts only** export keeps `sse-summary/1` for compatibility. Counts can still reveal usage. **Full JSON**, **Save SSE** and `--body` include original data. Files saved from the editor use LF after edits.

For tool arguments, use [StreamLoom](https://github.com/DamienHarry/streamloom). Open the saved SSE in that app, or pipe the synthetic entry directly if the two repositories are adjacent. Only the final step prints a count summary.

```sh
node wire.cjs --entry 3 --body examples/streams.har | node ../streamloom/summary.cjs --check -
```

## What the numbers mean

- The reader recognizes common Chat Completions choices, Responses output text parts and Anthropic text blocks. Unknown payloads remain in the log. Missing choice indexes fall back to array position, with a warning for multiple choices. It does not reconstruct audio, tool calls or attachments.
- A data block ending at EOF remains available for inspection. The dispatch count models SSE framing on the supplied string. It cannot prove delivery, reconnection, success or a particular SDK's behavior.
- Internal UTF-8 cuts are counted over the entire re-encoded capture, including comments and metadata. The inspector shows the first character of each width. Literal `\u` escapes are ASCII. Grapheme clusters can span multiple characters.
- Use raw UTF-8 or a plain `.har` / `.har.json` with `text/event-stream` in the MIME type or response headers. Only embedded text and canonical padded base64 are supported. Compressed archives, binary references, UTF-16 files and client-specific event dumps are out of scope.
- Limits are 32 MB and 50,000 entries per HAR, 12 MB of UTF-8 and 4 million UTF-16 code units per body, and 20,000 data events. Only one response is inspected at a time. No API key is needed.

## Development

```sh
node build.cjs --check
node --test test.cjs wire.test.cjs
```

Edit [the core](lib/stream.cjs) or [the page](lib/page.html) and run `node build.cjs`. The CLI and the standalone page use the same core. Optional [browser tests](browser_test.py) use Python and Playwright with in-memory fixtures. Set `TEST_ENGINE` to `chromium`, `firefox` or `webkit`. Contributions should include synthetic data only.

[MIT](LICENSE) · Independent tool.
