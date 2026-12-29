"use strict";
// Regenerate the zero-install release. All code and synthetic examples are local.
const fs=require("node:fs");
const path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,file),"utf8");
const demos={
  tail:read("examples/tail.sse"),
  full:read("examples/full.sse"),
  har:read("examples/streams.har")
};
const files={
  CSS:read("lib/screen.css"), CORE:read("lib/stream.cjs"),
  DEMOS:"const samples = "+JSON.stringify(demos).replaceAll("<","\\u003C")+";",
  UI:read("lib/ui.js")+read("lib/actions.js")
};
if (Object.values(files).some(s=>/<\/(?:style|script)\b/i.test(s))) throw Error("Unsafe closing tag");
const html=read("lib/page.html").replace(/@@([A-Z]+)@@/g, (_,name)=>{
  if (!(name in files)) throw Error("Missing section");
  return files[name].trimEnd();
});
if (process.argv[2] === "--check") {
  if (read("index.html") !== html) throw Error("Stale page. Run node build.cjs.");
} else if (process.argv.length === 2) fs.writeFileSync(path.join(__dirname,"index.html"), html);
else throw Error("Use node build.cjs [--check]");
