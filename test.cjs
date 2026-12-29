"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const script=fs.readFileSync(path.join(__dirname,"index.html"),"utf8").split("<script>")[1].split("</script>")[0];
new vm.Script(script);
const core=fs.readFileSync(path.join(__dirname,"lib/stream.cjs"),"utf8").trimEnd();
assert.ok(script.includes(core));
const {inspectStream,shareSummary}=require("./lib/stream.cjs");
const inspect=(...events)=>inspectStream(events.map(e=>"data: "+(typeof e==="string"?e:JSON.stringify(e))).join("\n\n"));
const choice=(index,content)=>({index,delta:{content}});
test("BOM, comments, multi-line JSON, carriage returns and partial final block",()=>{
  const r=inspectStream('\uFEFF: ping\r\nevent: response.output_text.delta\r\ndata: {\r\ndata: "delta":"文"}\r\rdata: [DONE]');
  assert.equal(r.outputs["output 0"],"文");
  assert.equal(r.records.length,2);
  assert.equal(r.issues,0);
  assert.equal(r.completed,true);
});
test("bad choices, primitives and broken JSON do not discard good text",()=>{
  const r=inspect({choices:[null,choice(2,"hi")]},"{",null,[],{choices:[choice(-1,"bad"),choice(2,"!")]});
  assert.equal(r.issues,5);
  assert.equal(r.outputs["choice 2"],"hi!");
  assert.equal(Object.keys(r.outputs).length,1);
});
test("missing indexes flag positional fallback",()=>{
  const r=inspect({choices:[choice(undefined,"A"),choice(undefined,"B")]});
  assert.equal(r.outputs["choice 0"],"A");
  assert.equal(r.outputs["choice 1"],"B");
  assert.equal(r.counts.invalid,1);
});
test("separate text parts and block indexes",()=>{
  const r=inspect({type:"content_block_start",content_block:{type:"text",text:"one"}},
    {type:"content_block_delta",index:1,delta:{type:"text_delta",text:"two"}},
    {type:"response.output_text.delta",output_index:1,content_index:2,delta:"three"},
    {type:"response.output_text.delta",output_index:1,content_index:0,delta:"four"});
  assert.deepEqual({...r.outputs},{"message":"one","message block 1":"two","output 1 part 2":"three","output 1":"four"});
});
test("completion markers never hide failed or interrupted responses",()=>{
  const r=inspect({type:"response.failed"},{type:"response.incomplete"},{type:"response.cancelled"},
    {choices:[{finish_reason:"length"}]},{error:{message:"why"}},"[DONE]");
  assert.equal(r.completed,true);
  assert.equal(r.counts.provider,2);
  assert.equal(r.counts.incomplete,3);
  assert.equal(r.issues,5);
});
test("counts have a fixed vocabulary regardless of untrusted labels and data",()=>{
  const r=inspect({type:"secret-label",error:"secret-message"},{choices:[choice(99,"secret-text")]});
  const counts=shareSummary(r);
  assert.deepEqual({...counts},{format:"sse-summary/1",events:2,textStreams:1,completionMarker:false,
    invalidEvents:0,providerErrors:1,limitedOrCancelled:0});
  assert.doesNotMatch(JSON.stringify(counts),/secret|99/);
  assert.match(JSON.stringify(r),/secret/);
});
test("reject missing or oversized streams",()=>{
  assert.throws(()=>inspectStream(": keepalive\n\n"),/No SSE/);
  assert.throws(()=>inspectStream("data: {}\n\n".repeat(20001)),/20,000/);
  assert.throws(()=>inspectStream("x".repeat(4000001)),/streamSize/);
});
