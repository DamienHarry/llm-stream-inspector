"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const {spawnSync} = require("node:child_process");
const {inspectStream, frames, wireReport, wireSummary, cleanWire, splitView,
  readHar, listTracks, readBody, decodeInput, streamBytes, makeCase, replayCase} = require("./lib/stream.cjs");
const fixture = n=>readFileSync(join(__dirname,"examples",n));
const cli = (opts,input)=>spawnSync(process.execPath,["wire.cjs",...opts.split(" ")],
  {cwd:__dirname,input,encoding:"utf8",timeout:15000});
const buf = s=>Buffer.from(s);
const har = entries=>buf(JSON.stringify({log:{entries}}));
const row = (content,headers=[])=>({request:{url:"PRIVATE_REQUEST"},response:{content,headers}});
const event = content=>row({mimeType:"text/event-stream",...content});

test("shipped release is byte-identical to its sources",()=>{
  assert.equal(spawnSync(process.execPath,["build.cjs","--check"],{cwd:__dirname}).status,0);
});
test("a readable completion marker can still be waiting for a blank line",()=>{
  const r=wireReport(fixture("tail.sse").toString());
  assert.deepEqual(wireSummary(r),{format:"sse-wire/1",events:3,textStreams:1,
    completionMarker:true,invalidEvents:0,providerErrors:0,limitedOrCancelled:0,
    dispatched:2,dispatchedMarker:false,tail:"one",utf8Bytes:132,insideCharacter:3});
  assert.equal(cleanWire(r),false);
  assert.equal(cleanWire(wireReport(fixture("full.sse").toString())),true);
  assert.deepEqual(r.report.records.map(({line,lastLine,dispatched})=>[line,lastLine,dispatched]),
    [[1,1,true],[3,3,true],[5,5,false]]);
});
test("pending text stays out of the dispatched copy, even on one-line captures",()=>{
  const chunk=s=>"data: "+JSON.stringify({choices:[{delta:{content:s}}]});
  const report=inspectStream(chunk("Morning")+"\r\n\r\n"+chunk(" tide")+"\r");
  assert.equal(report.outputs["choice 0"],"Morning tide");
  assert.equal(report.dispatchedOutputs["choice 0"],"Morning");
  assert.deepEqual(inspectStream(chunk("A")).dispatchedOutputs,{});
  assert.equal(inspectStream(chunk("A")+"\r\r").dispatchedOutputs,null);
});
test("EventSource framing handles BOM, CR, bare data, unknown fields and comments",()=>{
  for(const end of ["\n","\r","\r\n"]) {
    const s="\uFEFF: hello\nid: 7\nevent: tick\ndata:  x\ndata\ndata: y\n\nignored\n\nevent: t\n\ndata\n\ndata: a";
    const got=[...frames(s.replaceAll("\n",end))];
    assert.deepEqual(got.map(f=>[f.event,f.data.join("\n"),f.dispatched]),[
      ["tick"," x\n\ny",true],["message","",true],["message","a",false]]);
    assert.deepEqual(got.map(f=>[f.line,f.lastLine]),[[1,6],[12,12],[14,14]]);
  }
  assert.equal([...frames("\ufeff\ufeffdata: 1\n\n")].length,0);
  assert.equal(wireReport("data: {}\n\n: trailing comment").tail,"closed");
  assert.equal(wireReport("data: {}\r\n").tail,"one");
  assert.equal(wireReport("data: {}\n\r").tail,"closed");
});
test("closed means framing, not a provider success guarantee",()=>{
  for(const issue of ['{"type":"response.failed"}','{"type":"response.incomplete"}',
    '{"choices":[{"finish_reason":"length"}]}','{']) {
    const wire=wireReport("data: "+issue+"\n\ndata: [DONE]\n\n");
    assert.equal(wire.report.dispatchedMarker,true);
    assert.equal(cleanWire(wire),false);
  }
  assert.equal(cleanWire(wireReport("data: {}\n\n")),false);
  assert.equal(cleanWire(wireReport("data: [DONE]\n\ndata: {}")),false);
  for(const type of ["response.completed","message_stop"]) {
    assert.equal(cleanWire(wireReport("data: {\"type\":\""+type+"\"}\n\n")),true);
  }
});
test("the same bytes produce the intended symbol or replacements at each internal cut",()=>{
  const source=": 👤\r\ndata: é海🌊\r\n\r\n";
  const wire=wireReport(source);
  assert.equal(wire.profile.unsafe,9);
  assert.deepEqual(wire.profile.points.map(p=>p.width),[4,3,2]);
  for(const {start,width} of wire.profile.points) {
    for(let i=1;i<width;i++) {
      const r=splitView(wire.bytes,start,width,i);
      assert.ok(r.naive.includes("\ufffd"));
      assert.equal(r.streamed,["","","é","海","👤"][width]);
      assert.equal(r.boundary,start+i);
    }
  }
  assert.throws(()=>splitView(wire.bytes,2,4,4),/split/);
  assert.equal(wireReport(String.raw`data: {"delta":"\uD83C\uDF0A"}`).profile.unsafe,0);
});
test("21 substitute fixtures replay, reject changes and never copy a source",()=>{
  const seen=new Set();
  for(const tail of ["one","open","closed"]) for(const w of [0,2,3,4]) {
    for(let a=w?1:0;a<Math.max(w,1);a++) {
      const r=makeCase(w,a,tail);
      const {streamed,result}=replayCase(r);
      assert.equal(result.passed,true);
      assert.equal(result.done,tail==="closed");
      assert.equal(result.naiveText!==result.text,w!==0);
      assert.equal(wireReport(streamed).tail,tail);
      seen.add(JSON.stringify(r));
      const clone=JSON.parse(JSON.stringify(r));
      clone.chunksBase64[0]+="AAAA";
      assert.throws(()=>replayCase(clone),/case/);
      assert.throws(()=>replayCase({...r,token:"PRIVATE"}),/case/);
      assert.throws(()=>replayCase({...r,width:String(w)}),/case/);
    }
  }
  assert.equal(seen.size,21);
  assert.deepEqual(JSON.parse(fixture("tail.case.json")),makeCase(4,2,"one"));
});
test("HAR lists only declared event streams, preserves one-based archive positions",()=>{
  const tracks=readHar(har([
    row({mimeType:"text/event-streaming",text:"data: [DONE]"}),
    event({}),
    row({mimeType:"text/plain",text:"data: A"},[{name:"CONTENT-TYPE",value:" TEXT/EVENT-STREAM ; foo=PRIVATE_HEADER"}]),
    event({encoding:"strange",text:"PRIVATE_BODY"}),{},null
  ]));
  assert.deepEqual(listTracks(tracks),[{entry:2,state:"missing"},{entry:3,state:"text"},
                                      {entry:4,state:"unsupported"}]);
  assert.equal(readBody(tracks[1]),"data: A");
  assert.throws(()=>readBody(tracks[0]),/missing/);
  assert.throws(()=>readBody(tracks[2]),/unsupported/);
  assert.doesNotMatch(JSON.stringify(tracks),/PRIVATE/);
  assert.throws(()=>readBody(null),/select/);
  assert.throws(()=>readHar(buf("{")),/badHar/);
  assert.throws(()=>readHar(har(Array(50001).fill(null))),/tooMany/);
});
test("body and file bytes reject corrupt data, retain one intentional BOM",()=>{
  const text="\ufeffdata: {\"delta\":\"海\"}\r\n\r\n";
  const encoded=buf(text).toString("base64");
  const t=readHar(har([event({encoding:"base64",text:encoded.slice(0,4)+"\r\n"+encoded.slice(4)})]));
  assert.equal(readBody(t[0]),text);
  for(const b of ["////","4oI=","8A=="]) assert.throws(()=>readBody({state:"base64",text:b}),/encoding/);
  for(const b of ["A","ZB==","***=","Zg===","AA=B","   "]) assert.throws(()=>readBody({state:"base64",text:b}),/base64Error/);
  for(const s of ["\ud800","a\udc00","\ud800x","\ud801\ud803"]) assert.throws(()=>streamBytes(s),/encoding/);
  assert.throws(()=>decodeInput(new Uint8Array([255]),1),/encoding/);
  assert.throws(()=>decodeInput(buf("abc"),2),/fileSize/);
  assert.throws(()=>readBody({state:"text",text:"a".repeat(4000001)}),/streamSize/);
});
test("600 seeded streams agree with an independent field inventory and UTF-8 reference",()=>{
  let seed=70185;
  const n=k=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%k;
  const pick=xs=>xs[n(xs.length)];
  for(let iter=0;iter<600;iter++) {
    const eol=pick(["\r\n","\n","\r"]);
    const end=pick(["open","one","closed"]);
    const total=1+n(22);
    const blocks=[],expected=[];
    for(let j=0;j<total;j++) {
      const event=pick(["message","delta","t"]);
      const fields=[": heartbeat","id: "+n(100)];
      if(event!=="message") fields.push("event: "+event);
      const items=Array.from({length:n(3)+1},()=>pick([""," 🌊","x","é字","漢","[DONE]"]));
      for(const s of items) fields.push("data: "+s);
      expected.push([event,items.join("\n"),j<total-1||end==="closed"]);
      blocks.push(fields.join(eol));
    }
    const source=blocks.join(eol+eol)+(end==="open"?"":end==="one"?eol:eol+eol);
    const w=wireReport(source);
    assert.equal(w.tail,end);
    assert.deepEqual(w.report.records.map(r=>[r.raw,r.dispatched]),expected.map(r=>r.slice(1)));
    assert.deepEqual([...frames(source)].map(r=>[r.event,r.data.join("\n"),r.dispatched]),expected);
    assert.equal(w.profile.unsafe,Buffer.byteLength(source)-Array.from(source).length);
    assert.equal(w.profile.bytes,Buffer.byteLength(source));
  }
});
test("CLI exit codes, fixed vocabulary, raw opt-in and stdin",()=>{
  const ok=cli("--check examples/full.sse");
  assert.equal(ok.status,0);
  const pending=cli("--check examples/tail.sse");
  assert.equal(pending.status,1);
  assert.equal(JSON.parse(pending.stdout).dispatchedMarker,false);
  const saved=cli("--case -","event: PRIVATE_ID\ndata: {\"msg\":\"PRIVATE_SECRET👤\"}\n");
  assert.equal(saved.status,0);
  assert.doesNotMatch(saved.stdout+saved.stderr,/PRIVATE|👤/);
  assert.deepEqual(JSON.parse(saved.stdout),makeCase(4,2,"one"));
  const replay=cli("--replay -",saved.stdout);
  assert.equal(replay.status,0);
  assert.equal(JSON.parse(replay.stdout).text,"Hi 🌊");
  const inventory=cli("--list examples/streams.har");
  assert.deepEqual(JSON.parse(inventory.stdout).tracks.map(t=>t.entry),[2,3,4]);
  const body=cli("--entry 2 --body examples/streams.har");
  assert.equal(body.stdout,fixture("tail.sse").toString());
  const summary=cli("--entry 3 -",fixture("streams.har"));
  assert.equal(JSON.parse(summary.stdout).events,4);
  assert.doesNotMatch(summary.stdout,/Oslo|count_pages|example.invalid/);
  for(const args of ["--entry 4 examples/streams.har","examples/streams.har","--body -",
     "--entry 0 -","--list --check -","--case --body -","--replay -","PRIVATE_UNKNOWN.sse","-"]) {
    const r=cli(args,"PRIVATE_CAPTURE");
    assert.equal(r.status,2,args);
    assert.equal(r.stdout,"");
    assert.doesNotMatch(r.stderr,/PRIVATE/);
  }
});
