function renderFrames() {
  const {report:r,dispatched,tail}=wire;
  const pending=tail!=="closed";
  put("buffered",count(r.records.length));
  put("sent",count(dispatched));
  put("queued",pending?"1":"0");
  $("queued").classList.toggle("warn",pending);
  $("ribbon").replaceChildren();
  // Compress large captures to keep the final boundary visible.
  for (let i=0;i<Math.min(32,r.records.length);i++) {
    const span=document.createElement("i");
    if (pending && i===Math.min(32,r.records.length)-1) span.className="last";
    $("ribbon").append(span);
  }
  const marker=r.dispatchedMarker?"marker":r.completed?"held":"absent";
  put("marker",tr(marker));
  $("marker").classList.toggle("warn",marker!=="marker");
  put("why",tr(pending?"explain":"noPending"));
  $("tail").hidden=!pending;
  if (pending) {
    put("eof",tr(tail==="one"?"endOne":"endOpen"));
    put("hint",tr("partial"));
  }
  $("strictOption").hidden=!pending;
  renderText();
}
function renderText() {
  const r=wire.report;
  const strict=$("strict").checked && !!r.dispatchedOutputs;
  put("scopeNote",tr(strict||!r.dispatchedOutputs?"same":"includes"));
  const parts=Object.entries(strict?r.dispatchedOutputs:r.outputs);
  put("text",parts.length===1?parts[0][1]:parts.map(([k,v])=>"["+k+"]\n"+v).join("\n\n") || tr("noText"));
  put("sourceNote",tr(origin)+(loaded?" #"+loaded:""));
}

function renderLog(index=0) {
  const total=subset.length;
  const last=Math.max(0,Math.ceil(total/PAGE_SIZE)-1);
  page=Math.min(last,Math.max(0,index));
  const first=page*PAGE_SIZE, next=Math.min(first+PAGE_SIZE,total);
  put("shown",total?say("Showing "+(first+1)+"–"+next+" of "+count(total), "显示第 "+(first+1)+"–"+next+" 条，共 "+count(total)+" 条"):tr("none"));
  $("events").replaceChildren();
  for (const i of subset.slice(first,next)) {
    const row=wire.report.records[i];
    const details=document.createElement("details");
    const title=document.createElement("summary");
    const body=document.createElement("pre");
    const span=String(row.line)+(row.lastLine>row.line?"–"+row.lastLine:"");
    const prefix="#"+(i+1)+" · "+say("L"+span,"行 "+span);
    const notes=[!row.dispatched&&tr("pending"),row.error].filter(Boolean);
    title.textContent=[prefix,...notes,row.type].join(" · ");
    if (notes.length) details.className="warn";
    if (!row.dispatched) details.id="lastData";
    body.dir="auto";
    body.tabIndex=0;
    body.textContent=row.raw;
    details.append(title,body);
    $("events").append(details);
  }
  put("page",(page+1)+" / "+(last+1));
  $("prev").disabled=page===0;
  $("next").disabled=page===last;
}
function filterLog() {
  subset=[];
  const only=$("problems").checked;
  wire.report.records.forEach((r,i)=>{if (!only || r.error || !r.dispatched) subset.push(i);});
  renderLog();
}
function render() {
  $("analysis").hidden=$("log").hidden=false;
  names.forEach(k=>{$(k).disabled=false;});
  displayStatus();
  renderFrames();
  renderBytes();
  filterLog();
}
function renderSelected() {
  const t=tracks[selected];
  const ok=t.state==="text" || t.state==="base64";
  $("loadBody").disabled=!ok;
  $("trackState").classList.toggle("error",!ok);
  put("trackState",!ok?tr(t.state+"Note"):loaded===t.entry?say("Opened #"+loaded,"已打开 #"+loaded):
    say("The original response will appear below.","打开后，下方会出现原始响应正文。"));
}
function renderTracks() {
  $("tracks").hidden=false;
  $("entry").replaceChildren();
  const options=document.createDocumentFragment();
  tracks.forEach((t,i)=>options.append(new Option("#"+t.entry+" · "+tr(t.state),String(i))));
  $("entry").append(options);
  $("entry").value=String(selected);
  renderSelected();
}
function openHar(bytes) {
  const available=readHar(bytes);
  if (!available.length) throw Error("emptyHar");
  tracks=available;
  selected=0;
  resetReport("loadingHar");
  renderTracks();
}
function openSelected() {
  const t=tracks[selected];
  if (!t) return;
  try {
    const body=readBody(t);
    loaded=t.entry;
    inspect(body,"track");
    renderSelected();
  } catch (e) {fail(e);}
}
function showLanguage() {
  document.documentElement.lang=zh?"zh-CN":"en";
  $("lang").lang=zh?"en":"zh-CN";
  put("lang",zh?"English":"中文");
  for (const el of document.querySelectorAll("[data-t]")) el.textContent=tr(el.dataset.t);
  if (tracks.length) renderTracks();
  if (wire) render();
  else displayStatus();
}
function demo(key) {
  reset();
  $("demo").value=key;
  if (key==="har") {
    openHar(new TextEncoder().encode(samples.har));
    openSelected();
    return;
  }
  const examples={
    word:[{choices:[{index:0,delta:{content:"Morning"}}]},{choices:[{index:0,delta:{content:" tide"}}]}],
    chat:[{choices:[{index:0,delta:{content:"Hello "}}]},{choices:[{index:0,delta:{content:"world"}}]},"[DONE]"],
    messages:[{type:"content_block_delta",index:0,delta:{type:"text_delta",text:"你好"}},{type:"message_stop"}],
    responses:[{type:"response.output_text.delta",output_index:0,delta:"A short response."},{type:"response.completed"}]
  };
  const source=examples[key]?examples[key].map(x=>(x.type?"event: "+x.type+"\n":"")+"data: "+
    (typeof x==="string"?x:JSON.stringify(x))).join("\n\n")+(key==="word"?"\n":"\n\n"):samples[key];
  inspect(source,"sample");
}

async function readFile(file) {
  reset("wait");
  const current=serial;
  try {
    const har=/\.har(?:\.json)?$/i.test(file.name);
    const replay=!har && /\.json$/i.test(file.name);
    const max=har?MAX_HAR_BYTES:replay?4096:MAX_SSE_BYTES;
    if (file.size>max) throw Error(replay?"case":"fileSize");
    const raw=new Uint8Array(await file.arrayBuffer());
    if (current!==serial) return;
    if (har) {openHar(raw);return;}
    const s=decodeInput(raw,max);
    if (replay) {
      let value;
      try {value=JSON.parse(s);} catch {throw Error("case");}
      const {streamed}=replayCase(value);
      inspect(streamed,"replay",value.after);
    } else inspect(s,"fileRaw");
  } catch (e) {if (current===serial) fail(e);}
}

function save(name,value,raw=false,kind="text/plain;charset=utf-8") {
  const content=raw?value:JSON.stringify(value,null,2)+"\n";
  const blob=new Blob([content],{type:raw?kind:"application/json"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download=name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
}

$("app").onclick=()=>save("llm-stream-inspector.html",offlineSource,true,"text/html;charset=utf-8");
$("pick").onclick=()=>$("file").click();
$("file").onchange=e=>{const f=e.target.files[0];if (f) readFile(f);};
$("lang").onclick=()=>{zh=!zh;showLanguage();};
$("load").onclick=()=>demo($("demo").value);
$("entry").onchange=()=>{
  selected=Number($("entry").value);loaded=0;
  text=$("input").value="";
  resetReport("loadingHar");
  renderSelected();
};
$("loadBody").onclick=openSelected;
$("forget").onclick=()=>{reset();$("pick").focus();};
$("input").oninput=()=>{
  serial++;
  tracks=[];selected=loaded=0;
  $("entry").replaceChildren();
  $("tracks").hidden=true;
  text=$("input").value;
  origin="pasted";
  resetReport(text?"edited":"ready");
};
$("parse").onclick=()=>{
  serial++;
  inspect(text,["fileRaw","track","replay","sample"].includes(origin)?origin:"pasted",origin==="replay"?after:undefined);
  $("status").scrollIntoView({block:"start"});
};
$("clear").onclick=()=>{reset();$("input").focus();};
$("paste").onclick=()=>{$("input").focus();$("input").select();};
$("point").onchange=()=>{
  width=Number($("point").value);
  after=Math.floor(width/2);
  renderChoices();
};
$("strict").onchange=renderText;
$("problems").onchange=filterLog;
$("prev").onclick=()=>{renderLog(page-1);$("log").scrollIntoView();};
$("next").onclick=()=>{renderLog(page+1);$("log").scrollIntoView();};
$("pending").onclick=()=>{
  renderLog(Math.floor((subset.length-1)/PAGE_SIZE));
  const last=$("lastData");
  if (last) {last.open=true;last.querySelector("summary").focus();last.scrollIntoView({block:"center"});}
};
$("case").onclick=()=>{if (recipe) save("split.case.json",recipe);};
$("summary").onclick=()=>{if (wire) save("stream-counts.json",shareSummary(wire.report));};
$("export").onclick=()=>{if (wire) save("stream-report.json",wire.report);};
$("saveSse").onclick=()=>{if (wire) save("response.sse",text,true);};
showLanguage();
demo(location.hash==="#har"?"har":location.hash==="#chat"?"chat":"tail");
