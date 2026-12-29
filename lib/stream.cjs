"use strict";

const MAX_CHARS = 4000000;
const MAX_EVENTS = 20000;
const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const isIndex = n => Number.isSafeInteger(n) && n >= 0;
function inspectStream(source) {
  if (source.length > MAX_CHARS) throw Error("streamSize");
  const records = [], fragments = new Map();
  const counts = {invalid:0, provider:0, incomplete:0};
  let completed = false;
  const add = (key,value) => {
    if (typeof value === "string") fragments.set(key,(fragments.get(key)||"")+value);
  };
  let dispatchedMarker = false, dispatchedOutputs = null;
  for (const {event,data,line,lastLine,dispatched} of frames(source)) {
    if (!dispatched) dispatchedOutputs = Object.fromEntries(fragments);
    let marker = false;
    if (records.length >= MAX_EVENTS) throw Error("Use at most 20,000 SSE data events.");
    const raw = data.join("\n");
    let type = event, payload, error = "";
    const flag = (category,description) => {
      if (!error) { counts[category]++; error = description; }
    };
    if (raw.trim() === "[DONE]") { type = "[DONE]"; marker = true; }
    else {
      try { payload = JSON.parse(raw); }
      catch { flag("invalid","Invalid JSON payload"); }
      if (!isObject(payload)) flag("invalid","Expected a JSON object");
      else {
        type = typeof payload.type === "string" ? payload.type : event;
        if (payload.error || type === "error" || type === "response.failed" ||
            payload.response?.status === "failed") {
          flag("provider","Provider error");
        } else if (type === "response.incomplete" || type === "response.cancelled" ||
                   ["incomplete","cancelled"].includes(payload.response?.status)) {
          flag("incomplete","Response incomplete or cancelled");
        } else if (type === "content_block_delta" && payload.delta?.type === "text_delta" ||
                   type === "content_block_start" && payload.content_block?.type === "text") {
          const i = payload.index ?? 0;
          const content = type === "content_block_start" ? payload.content_block.text : payload.delta.text;
          if (!isIndex(i) || typeof content !== "string") flag("invalid","Invalid text block");
          else add(i === 0 ? "message" : "message block "+i,content);
        } else if (type === "response.output_text.delta") {
          const i = payload.output_index ?? 0, j = payload.content_index ?? 0;
          if (!isIndex(i) || !isIndex(j) || typeof payload.delta !== "string")
            flag("invalid","Invalid output delta");
          else add("output "+i+(j ? " part "+j : ""),payload.delta);
        } else if (Array.isArray(payload.choices)) {
          type = "chat.completion.chunk";
          for (const [position,choice] of payload.choices.entries()) {
            if (!isObject(choice) || (choice.index !== undefined && !isIndex(choice.index))) {
              flag("invalid","Invalid choice or choice index");
              continue;
            }
            // Infer missing indexes only within this chunk. Label the ambiguity.
            if (choice.index === undefined && payload.choices.length > 1)
              flag("invalid","Missing choice index, using position");
            add("choice "+(choice.index ?? position),choice.delta?.content);
            if (["length","content_filter"].includes(choice.finish_reason))
              flag("incomplete","Output limited by the provider");
          }
        }
        if (!error && (type === "message_stop" || type === "response.completed")) marker = true;
      }
    }
    if (marker) {
      completed = true;
      if (dispatched) dispatchedMarker = true;
    }
    records.push({type, raw, error, line, lastLine, dispatched});
  }
  if (!records.length) throw Error("No SSE data fields found. Paste the wire-format stream with blank lines between events.");
  const issues = counts.invalid + counts.provider + counts.incomplete;
  return {records,outputs:Object.fromEntries(fragments),issues,completed,counts,
    dispatchedMarker,dispatchedOutputs};
}

// Build an allowlist. Even event names and keys in a capture can be private.
function shareSummary(report) {
  return {format:"sse-summary/1", events:report.records.length,
    textStreams:Object.keys(report.outputs).length,completionMarker:report.completed,
    invalidEvents:report.counts.invalid,providerErrors:report.counts.provider,
    limitedOrCancelled:report.counts.incomplete};
}

// Parse delivery boundaries independently of provider semantics. Blank lines
// dispatch data buffers. A lone final CR counts as one line ending. EOF is
// useful for a human reading a partial capture, but does not trigger dispatch.
function* frames(source) {
  const s = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let pos = 0, number = 0, line = 1, event = "message", data = [];
  while (pos < s.length) {
    const lf = s.indexOf("\n", pos);
    const text = lf < 0 ? s.slice(pos) : s.slice(pos, lf);
    pos = lf < 0 ? s.length : lf + 1;
    number++;
    if (!text.length) {
      if (data.length) yield {event, data, line, lastLine: number - 1, dispatched: true};
      line = number + 1;
      data = [];
      event = "message";
      continue;
    }
    if (text.startsWith(":")) continue;
    const colon = text.indexOf(":");
    const field = colon < 0 ? text : text.slice(0, colon);
    if (field !== "event" && field !== "data") continue;
    let value = colon < 0 ? "" : text.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value || "message";
    else data.push(value);
  }
  if (data.length) yield {event, data, line, lastLine: number, dispatched: false};
}

const MAX_SSE_BYTES = 12000000;
const MAX_HAR_BYTES = 32000000;
const MAX_TRACKS = 50000;

function decodeInput(bytes, limit) {
  if (bytes.byteLength > limit) throw Error("fileSize");
  try {
    // Retain a possible initial BOM here. The grammar strips exactly one.
    return new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes);
  } catch { throw Error("encoding"); }
}

function streamBytes(text) {
  if (text.length > MAX_CHARS) throw Error("streamSize");
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) {
      if (code >= 0xdc00 || !(text.charCodeAt(++i) >= 0xdc00 &&
                            text.charCodeAt(i) < 0xe000)) throw Error("encoding");
    }
  }
  return new TextEncoder().encode(text);
}

// Select only explicit event-stream responses. No request fields, paths,
// timestamps, event names or response parameters are used to label a track.
function readHar(bytes) {
  const raw = decodeInput(bytes, MAX_HAR_BYTES).replace(/^\uFEFF/, "");
  let entries;
  try { entries = JSON.parse(raw)?.log?.entries; } catch { throw Error("badHar"); }
  if (!Array.isArray(entries)) throw Error("badHar");
  if (entries.length > MAX_TRACKS) throw Error("tooMany");
  const isStream = s => typeof s === "string" &&
      s.split(";", 1)[0].trim().toLowerCase() === "text/event-stream";
  const tracks = [];
  for (let i = 0; i < entries.length; i++) {
    const response = entries[i]?.response;
    const c = response?.content;
    if (!isStream(c?.mimeType) &&
        !(Array.isArray(response?.headers) && response.headers.some(h =>
            typeof h?.name === "string" && h.name.toLowerCase() === "content-type" &&
            isStream(h.value)))) continue;
    const state = typeof c?.text !== "string" || !c.text ? "missing"
      : c.encoding == null || c.encoding === "" ? "text"
      : c.encoding === "base64" ? "base64" : "unsupported";
    const text = state === "text" || state === "base64" ? c.text : null;
    tracks.push({entry:i+1, state, text});
  }
  return tracks;
}

function readBody(track) {
  if (!track) throw Error("select");
  if (track.state === "missing" || track.state === "unsupported") throw Error(track.state);
  if (track.state === "text") {
    streamBytes(track.text);
    return track.text;
  }
  if (track.state !== "base64") throw Error("unsupported");
  const b64 = track.text.replace(/[\t\n\r ]/g, "");
  if (b64.length > 16000000) throw Error("streamSize");
  if (!b64 || b64.length % 4 || /[^+/0-9A-Za-z=]/.test(b64)) throw Error("base64Error");
  let bin;
  try { bin = atob(b64); } catch { throw Error("base64Error"); }
  if (btoa(bin) !== b64) throw Error("base64Error");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const s = decodeInput(bytes, MAX_SSE_BYTES);
  if (s.length > MAX_CHARS) throw Error("streamSize");
  return s;
}

function listTracks(tracks) {
  return tracks.map(({entry, state}) => ({entry, state}));
}

// UTF-8 has a continuation byte at every *internal* byte boundary. Keep
// only the first code point of each width, even on very large captures.
function splitProfile(bytes) {
  let unsafe = 0;
  const points = new Map();
  for (let i = 0; i < bytes.length;) {
    const b = bytes[i];
    const width = b < 128 ? 1 : b < 224 ? 2 : b < 240 ? 3 : 4;
    if (width > 1) {
      unsafe += width - 1;
      if (!points.has(width)) points.set(width, {start:i, width});
    }
    i += width;
  }
  return {bytes:bytes.length, unsafe, points:[...points.values()].sort((a,b)=>b.width-a.width)};
}

function wireReport(source) {
  const bytes = streamBytes(source);
  const profile = splitProfile(bytes);
  const report = inspectStream(source);
  const last = report.records[report.records.length-1];
  const tail = last.dispatched ? "closed" : /[\r\n]$/.test(source) ? "one" : "open";
  const dispatched = report.records.length - Number(!last.dispatched);
  return {report, profile, bytes, dispatched, tail};
}

function wireSummary(wire) {
  const summary = shareSummary(wire.report);
  return {...summary, format:"sse-wire/1", dispatched:wire.dispatched,
    dispatchedMarker:wire.report.dispatchedMarker, tail:wire.tail,
    utf8Bytes:wire.profile.bytes, insideCharacter:wire.profile.unsafe};
}

function cleanWire(wire) {
  return !wire.report.issues && wire.report.dispatchedMarker && wire.tail === "closed";
}

function splitView(bytes, start, width, after) {
  if (!(width >= 2 && width <= 4 && Number.isInteger(after) && after >= 1 && after < width))
    throw Error("split");
  const left = bytes.subarray(start, start+after);
  const right = bytes.subarray(start+after, start+width);
  const plain = () => new TextDecoder("utf-8", {ignoreBOM:true});
  const decoder = plain();
  const hex = part => Array.from(part, x=>x.toString(16).toUpperCase().padStart(2,"0")).join(" ");
  return {
    left:hex(left), right:hex(right), boundary:start+after,
    naive:plain().decode(left) + plain().decode(right),
    streamed:decoder.decode(left, {stream:true}) + decoder.decode(right)
  };
}

// A regression case is one of exactly 21 public fixtures. Neither the
// captured bytes nor their hashes, lengths, labels or positions are inputs.
function makeCase(width, after, tail) {
  if (![0,2,3,4].includes(width) || !Number.isInteger(after) ||
      (width ? !(after > 0 && after < width) : after !== 0) ||
      !["closed","one","open"].includes(tail)) throw Error("case");
  const token = ["A", "", "é", "海", "🌊"][width];
  const delta = text => "data: " + JSON.stringify({choices:[{index:0,delta:{content:text}}]}) + "\n\n";
  const s = delta("Hi ") + delta(token) + "data: [DONE]" +
    (tail === "closed" ? "\n\n" : tail === "one" ? "\n" : "");
  const bytes = streamBytes(s);
  const cut = width ? s.indexOf(token) + after : 2;
  const base64 = part => btoa(String.fromCharCode(...part));
  return {format:"sse-split-case/1", width, after, tail,
    chunksBase64:[base64(bytes.subarray(0, cut)), base64(bytes.subarray(cut))],
    expected:{text:"Hi "+token, dispatched:tail === "closed" ? 3 : 2,
              done:tail === "closed", replacement:width !== 0}};
}

function replayCase(candidate) {
  if (!isObject(candidate)) throw Error("case");
  const recipe = makeCase(candidate.width, candidate.after, candidate.tail);
  // Compare the complete shape, allowing object properties in any order.
  function same(actual, expected) {
    if (actual === expected) return true;
    if (typeof expected !== "object" || expected === null || !actual ||
        typeof actual !== "object" || Array.isArray(actual) !== Array.isArray(expected)) return false;
    const keys = Object.keys(expected);
    return Object.keys(actual).length === keys.length &&
      keys.every(k=>Object.hasOwn(actual,k) && same(actual[k],expected[k]));
  }
  if (!same(candidate, recipe)) throw Error("case");
  const [a, b] = recipe.chunksBase64.map(s=>Uint8Array.from(atob(s), c=>c.charCodeAt(0)));
  const decoder = new TextDecoder("utf-8", {fatal:true});
  const streamed = decoder.decode(a, {stream:true}) + decoder.decode(b);
  const naive = new TextDecoder().decode(a) + new TextDecoder().decode(b);
  const wire = wireReport(streamed);
  const text = wire.report.outputs["choice 0"];
  const naiveText = inspectStream(naive).outputs["choice 0"];
  const replaced = naiveText.includes("\uFFFD");
  const done = wire.report.dispatchedMarker;
  const passed = text === recipe.expected.text && wire.dispatched === recipe.expected.dispatched &&
    done === recipe.expected.done && replaced === recipe.expected.replacement;
  if (!passed) throw Error("case");
  return {streamed, result:{format:"sse-replay/1", text, naiveText, dispatched:wire.dispatched, done, passed}};
}

if (typeof module !== "undefined") module.exports = {
  inspectStream, shareSummary, frames, wireReport, wireSummary, cleanWire, splitView,
  readHar, listTracks, readBody, decodeInput, streamBytes, makeCase, replayCase,
  MAX_CHARS, MAX_EVENTS, MAX_SSE_BYTES, MAX_HAR_BYTES
};
