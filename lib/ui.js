"use strict";
// Capture the release before any editor, log or result is populated.
const offlineSource = "<!doctype html>\n" + document.documentElement.outerHTML;
const $ = id=>document.getElementById(id);
let zh = /^zh\b/i.test(navigator.language);
const strings = {
  app:["Save app","下载离线版"], brand:["Stream lab","流式调试"], local:["Runs locally","本机处理"],open:["Open SSE or HAR","打开 SSE 或 HAR"],
  paste:["Paste a capture","粘贴记录"],example:["Example","示例"],try:["Load","载入"],
  intro:["See what EventSource can dispatch and where a UTF-8 character could break.","核对浏览器能派发的事件，模拟中文或表情在字节之间被切开的情形。"],
  tailDemo:["Missing final blank line","末尾少一个空行"],wordDemo:["Last word pending","末尾文字没收到"],fullDemo:["Complete stream","正常结束"],harDemo:["HAR with three streams","含三条事件流的 HAR"],
  trackTitle:["Choose one response","选择一条响应"],entry:["HAR position","HAR 条目"],loadBody:["Inspect response","查看响应"],dismiss:["Close HAR","关闭 HAR"],
  harNote:["Only text/event-stream responses are listed. Check the entry number in your original log. A saved body can differ from the network stream.","只列出标明 text/event-stream 的响应。编号对应原始日志中的位置。已保存的正文可能与网络实际传输不同。"],
  frames:["Event delivery","事件派发"],readable:["In the capture","记录中可读"],dispatched:["Dispatchable","可派发"],queued:["Pending at EOF","文件结束时待发"],
  ending:["Final lines","末尾换行"],locate:["Find the pending data ↓","定位未发出的数据 ↓"],
  reconstructed:["Reconstructed text","还原文本"],strict:["Use dispatchable events only","只看可派发的事件"],includes:["Includes readable pending data.","包含可读但尚未派发的数据。"],same:["Shows all dispatchable text.","已显示所有可派发的文本。"],
  split:["UTF-8 split test","UTF-8 分块测试"],show:["First character of width","选择首个对应宽度的字符"],
  after:["Split after byte","在第几个字节后切分"],separate:["Decode separately","逐块解码"],streamed:["One decoder","连续解码"],
  decodeTip:["Keep state across chunks","让解码器保留状态"],
  buffer:["Use one decoder for the whole body. Also buffer partial lines until a delimiter arrives. A text chunk can contain several events or part of one.","对整条响应使用同一解码器。还要缓存不完整的行，直到遇到分隔符。一个文本块可能含多条事件，也可能只含半条。"],
  share:["Reproduce with substitute data","用替代数据复现"],
  safe:["One of 21 fixed examples. No captured text, headers or IDs. Open the JSON here to replay it. Counts are a separate export and can reveal activity.","从 21 份固定样例中选一份，不写入原文、请求头或标识符。可在这里打开 JSON 回放。另存的统计信息可能透露活动量。"],
  saveCase:["Save test case","保存复现样例"],counts:["Counts only","仅导出统计"],preview:["Preview the exact test file","预览将保存的完整样例"],
  source:["Source capture","原始记录"],original:["Sensitive data may appear below and in both downloads here. Pasting or editing normalizes line endings to LF.","下方内容和这里的两个下载均可能含敏感数据。粘贴或编辑会将换行符统一为 LF。"],
  inspect:["Inspect","解析"],clear:["Clear all","全部清空"],raw:["Full JSON · raw","完整 JSON · 含原文"],saveSse:["Save SSE · raw","保存 SSE · 含原文"],
  log:["Event log","逐条事件"],only:["Issues and pending data","仅异常与待发"],prev:["Previous","上一页"],next:["Next","下一页"],
  privacy:["No network requests, account or storage. Inspect a local copy before sharing.","本页不发起网络请求，不用账号，不写入浏览器存储。分享前请先复核。"],
  docs:["Source and guide ↗","源码和指南 ↗"],missing:["No saved body","正文缺失"],unsupported:["Unknown encoding","未知编码"],
  text:["Text","文本"],base64:["Base64","Base64"],case:["Open an unchanged sse-split-case/1 test file.","请打开未改动的 sse-split-case/1 复现文件。"],
  fileSize:["Use a HAR up to 32 MB or an SSE up to 12 MB.","HAR 最大为 32 MB，SSE 最大为 12 MB。"],
  streamSize:["Use up to 4 million UTF-16 units.","最多支持 400 万个 UTF-16 单元。"],
  encoding:["Invalid UTF-8 or unpaired surrogate.","UTF-8 无效或代理项不成对。"],
  badHar:["Expected a HAR with log.entries.","需要包含 log.entries 的 HAR 文件。"],tooMany:["HAR exceeds 50,000 entries.","HAR 超过 50,000 个条目。"],
  select:["Select a response.","请选择一条响应。"],base64Error:["Invalid base64 body.","Base64 正文无效。"],
  emptyHar:["No response marked text/event-stream. Try a saved raw SSE instead.","没有标明 text/event-stream 的响应。可改用原始 SSE。"],
  empty:["No data fields. Include data lines and blank lines between events.","找不到数据字段。请保留 data 行和事件间的空行。"],
  sizeEvents:["At most 20,000 data events.","最多支持 20,000 条数据事件。"],
  error:["Cannot read this capture. Check its type and encoding.","无法读取这份记录，请核对类型和编码。"],
  ready:["Choose a local file, paste SSE, or try an example.","请选择本地文件、粘贴 SSE 或试用示例。"],
  edited:["Source changed. Inspect again to update results.","原文已更改。请重新解析。"],
  wait:["Reading locally…","正在本地读取…"],loadingHar:["Choose a response below.","选择要读取的响应。"],
  sample:["Synthetic example","合成示例"],track:["HAR body","HAR 正文"],fileRaw:["Local SSE","本地 SSE"],pasted:["Editor","编辑区"],
  replay:["Synthetic case verified","合成样例回放通过"],
  marker:["A completion marker can be dispatched.","结束标记可以派发。"],absent:["No completion marker found.","未发现结束标记。"],
  held:["The completion marker is pending.","结束标记仍在等待派发。"],
  more:["The last data event has no blank line.","最后一条数据事件没有以空行结束。"],
  explain:["EventSource dispatches a data block when it reads a blank line. End of file alone does not release the block.","EventSource 读到空行才会派发数据块。单独的文件结束信号不会触发派发。"],
  noPending:["All data blocks end with a blank line. A marker alone cannot guarantee the provider finished correctly.","所有数据块均以空行结束。仅凭标记无法保证模型正常完成。"],
  partial:["Check the original server output. A saved capture may omit final line breaks.","请核对服务端输出。保存的记录也可能丢失末尾的换行。"],
  noText:["No supported text deltas. Inspect the event log for other data.","未发现支持的文本增量。其他数据请查看事件列表。"],
  possible:["This split is simulated. Saved text does not preserve network chunk boundaries.","这里模拟 UTF-8 字节边界，无法据此还原网络分块。"],
  ascii:["This capture is ASCII. A split can still interrupt a line or event. Escaped Unicode is ASCII on the wire.","这份记录只含 ASCII 字节。分块仍可能截断行或事件。Unicode 转义序列也是 ASCII。"],
  endOne:["one line ending → EOF","一次换行 → 文件结束"],endOpen:["no line ending → EOF","未换行 → 文件结束"],
  closed:["complete blank line","完整空行"],one:["one line ending","一次换行"],openTail:["no final newline","末尾无换行"],
  none:["No matching events.","没有匹配的事件。"],pending:["Pending","待发"],statusOk:["0 payload issues","内容异常 0 条"],
  missingNote:["No body in this HAR entry. Capture SSE with response content enabled.","此条目没有正文。请在允许保存响应内容的情况下重新记录。"],
  unsupportedNote:["Only embedded text and base64 bodies are supported.","仅读取内嵌文本或 Base64 正文。"]
};
const tr=k=>strings[k][zh?1:0];
const say=(en,cn)=>zh?cn:en;
const put=(id,t)=>{$(id).textContent=t;};
const count=n=>n.toLocaleString(zh?"zh-CN":"en-US");
let wire=null, recipe=null, text="", origin="ready", status="ready", failed=false;
let tracks=[], serial=0, selected=0, loaded=0, width=0, after=0, page=0, subset=[];
const PAGE_SIZE=50;
const names=["case","export","saveSse","summary"];

function displayStatus() {
  let msg=tr(status);
  if (wire) {
    const n=wire.report.issues;
    msg=tr(origin)+(loaded?" #"+loaded:"")+"  ·  "+count(wire.profile.bytes)+" "+say("bytes","字节")+"  ·  "+
        (n?say(count(n)+" payload issues",count(n)+" 条内容异常"):tr("statusOk"))+
        (wire.tail!=="closed"?say("  ·  1 pending","  ·  1 条待发"):"");
  }
  put("status",msg);
  $("status").classList.toggle("error",failed);
  $("status").classList.toggle("pending",!!wire&&(wire.tail!=="closed"||wire.report.issues>0||!wire.report.dispatchedMarker));
}
function resetReport(key,err=false) {
  wire=recipe=null;
  names.forEach(k=>{$(k).disabled=true;});
  $("analysis").hidden=$("log").hidden=true;
  $("problems").checked=$("strict").checked=false;
  for (const id of ["text","events","ribbon","caseData","left","right","broken","intact","point","choices","sourceNote","shown","eof","position"])
    $(id).replaceChildren();
  subset=[];
  document.querySelectorAll("details.tip").forEach(d=>{d.open=false;});
  status=key;
  failed=err;
  displayStatus();
}
function reset(key="ready") {
  serial++;
  tracks=[];
  selected=loaded=0;
  text="";
  $("input").value=$("file").value="";
  $("tracks").hidden=true;
  $("entry").replaceChildren();
  put("trackState","");
  resetReport(key);
}
function fail(e) {
  let key=e.message;
  if (key.startsWith("No SSE")) key="empty";
  if (key.includes("20,000")) key="sizeEvents";
  resetReport(Object.hasOwn(strings,key)?key:"error",true);
}

function inspect(source,kind,position) {
  resetReport("ready");
  text=source;
  origin=kind;
  if (kind!=="pasted") $("input").value=source;
  try {
    wire=wireReport(source);
    width=wire.profile.points[0]?.width || 0;
    after=position ?? Math.floor(width/2);
    render();
  } catch(e) {fail(e);}
}
function updateCase() {
  recipe=makeCase(width,after,wire.tail);
  const ending=tr(wire.tail==="open"?"openTail":wire.tail);
  const char=width?["","","é","海","🌊"][width]:"A";
  const chunk=width?say("split "+char+" after byte "+after,"在 "+char+" 的第 "+after+" 个字节后切开")
                   :say("split the data field name","从 data 字段名中间切开");
  put("caseNote",say("Two chunks, "+chunk+", "+ending+".","两块数据，"+chunk+"，"+ending+"。"));
  put("caseData",JSON.stringify(recipe,null,2)+"\n");
}
function pointDetails(p) {
  const v=splitView(wire.bytes,p.start,p.width,1);
  return "U+"+v.streamed.codePointAt(0).toString(16).toUpperCase().padStart(4,"0");
}
function renderCut() {
  const p=wire.profile.points.find(p=>p.width===width);
  if (p) {
    const v=splitView(wire.bytes,p.start,width,after);
    put("left",v.left);
    put("right",v.right);
    put("position",say("Boundary after byte "+count(v.boundary),"第 "+count(v.boundary)+" 个字节后"));
    put("broken",v.naive);
    const code=v.streamed.codePointAt(0);
    put("intact",code===0xfeff?"BOM":/[\p{C}\p{Z}\p{M}]/u.test(v.streamed)?pointDetails(p):v.streamed);
    for (const btn of $("choices").children) btn.setAttribute("aria-pressed",String(+btn.value===after));
  }
  updateCase();
}
function renderChoices() {
  $("choices").replaceChildren();
  for (let i=1;i<width;i++) {
    const btn=document.createElement("button");
    btn.value=String(i);
    btn.textContent=i;
    btn.onclick=()=>{after=i; renderCut();};
    $("choices").append(btn);
  }
  renderCut();
}
function renderBytes() {
  const {points,unsafe,bytes}=wire.profile;
  put("risk",say("Independent decoding can break a character at "+count(unsafe)+" of "+count(bytes-1)+" byte boundaries.",
                 "逐块解码时，"+count(bytes-1)+" 个字节间隙中有 "+count(unsafe)+" 处会切断字符。"));
  $("scope").hidden=!points.length;
  put("simulation",tr(points.length?"possible":"ascii"));
  $("point").replaceChildren();
  for (const p of points) {
    const opt=new Option(say(p.width+" bytes",p.width+" 字节")+" · "+pointDetails(p),String(p.width));
    $("point").add(opt);
  }
  $("point").value=String(width);
  renderChoices();
}
