#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const {decodeInput, readHar, listTracks, readBody, wireReport, wireSummary,
  cleanWire, makeCase, replayCase, MAX_HAR_BYTES, MAX_SSE_BYTES} = require("./lib/stream.cjs");

const usage = `Usage:
  node wire.cjs [--check | --case] [--entry N] FILE.sse|FILE.har|-
  node wire.cjs --list FILE.har
  node wire.cjs --entry N --body FILE.har
  node wire.cjs --replay FILE.case.json

Entry numbers are one-based positions in log.entries. Pass --entry or --list
to read HAR from stdin. The default report contains counts and flags only.
--check returns 1 on invalid events, provider issues, a missing dispatched
completion marker, or pending data. Input and option errors return 2.
--case writes one of 21 fixed synthetic regression cases.
--body writes the selected ORIGINAL response. Pipe it only to trusted local tools.
`;
async function bytes(path, max) {
  const input = path === "-" ? process.stdin : fs.createReadStream(path);
  const blocks = [];
  let total = 0;
  try {
    for await (const b of input) {
      total += b.length;
      if (total > max) throw Error();
      blocks.push(b);
    }
  } catch { throw Error("input"); }
  return Buffer.concat(blocks);
}
function emit(o) { process.stdout.write(JSON.stringify(o,null,2)+"\n"); }
const errors = new Map([
  ["usage", usage], ["input","Cannot read file or input limit exceeded."],
  ["encoding","The capture must contain valid UTF-8 and Unicode."],
  ["case","Expected an unchanged sse-split-case/1 fixture."],
  ["select","Choose a listed HAR response with --entry N."],
  ["badHar","Expected a HAR with log.entries."], ["tooMany","HAR exceeds 50,000 entries."],
  ["missing","HAR response body is absent or empty."],
  ["unsupported","Unsupported HAR body encoding."],
  ["base64Error","Invalid HAR base64."],
  ["streamSize","SSE exceeds 4 million UTF-16 units."]
]);
async function main(args) {
  if (args.length === 1 && ["--help","-h"].includes(args[0])) {
    process.stdout.write(usage);
    return 0;
  }
  let mode, entry, path;
  while (args.length) {
    const k = args.shift();
    if (["--list","--body","--replay","--check","--case"].includes(k) && !mode) mode=k;
    else if (k === "--entry" && !entry && /^[1-9][0-9]{0,4}$/.test(args[0])) entry=Number(args.shift());
    else if (!path && k && (k === "-" || !k.startsWith("-"))) path=k;
    else throw Error("usage");
  }
  if (!path || (entry && ["--list","--replay"].includes(mode)) ||
      (!entry && mode === "--body")) throw Error("usage");
  if (mode === "--replay") {
    let o;
    try { o=JSON.parse(decodeInput(await bytes(path,4096),4096)); }
    catch { throw Error("case"); }
    emit(replayCase(o).result);
    return 0;
  }
  const har = !!entry || mode === "--list" || /\.har(?:\.json)?$/i.test(path);
  const raw = await bytes(path, har ? MAX_HAR_BYTES : MAX_SSE_BYTES);
  let text;
  if (har) {
    const tracks=readHar(raw);
    if (mode === "--list") {
      emit({format:"sse-entries/1", tracks:listTracks(tracks)});
      return 0;
    }
    text=readBody(entry ? tracks.find(t=>t.entry===entry) : tracks.length===1 ? tracks[0] : null);
    if (mode === "--body") {
      process.stdout.write(text);
      return 0;
    }
  } else text=decodeInput(raw, MAX_SSE_BYTES);
  const wire=wireReport(text);
  if (mode === "--case") {
    const width=wire.profile.points[0]?.width || 0;
    emit(makeCase(width, Math.floor(width/2), wire.tail));
  } else emit(wireSummary(wire));
  return mode === "--check" && !cleanWire(wire) ? 1 : 0;
}

process.stdout.on("error",()=>{process.exitCode=2;});
main(process.argv.slice(2)).then(code=>{process.exitCode=code;}).catch(err=>{
  process.stderr.write((errors.get(err.message) ||
    "Unable to inspect this capture. Check SSE fields and size limits.")+"\n");
  process.exitCode=2;
});
