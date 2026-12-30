export const LIMIT = Object.freeze({files:128, perFile:20*1024*1024, total:80*1024*1024, text:512*1024, tests:500, snapshots:12});
const HEX=/^[a-f0-9]{64}$/i;
const CTL=/[\u0000-\u001f\u007f\u202A-\u202E\u2066-\u2069]/;
const FLAGS=["matched","mismatch","missing","extra","unsupported","unreadable"];
export const blankCounts=()=>Object.fromEntries(FLAGS.map(k=>[k,0]));
export async function sha256(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error("WebCrypto needs HTTPS or localhost.");
  const result=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(result), b=>b.toString(16).padStart(2,"0")).join("");
}
const hashText = s=>sha256(new TextEncoder().encode(s));
export function pathKey(raw){
  if(typeof raw!=="string" || raw.length<1 || raw.length>240 || raw!==raw.trim() || CTL.test(raw) || raw.includes("\\") || raw.includes(":")) throw new Error("Unsafe or invalid relative path.");
  const path=raw.normalize("NFC");
  if(path.startsWith("/")||path.endsWith("/")||path.split("/").some(p=>!p||p==="."||p==="..")) throw new Error("Paths must be safe, exact relative paths.");
  return path;
}
function jsonObject(text, what) {
  if(typeof text!=="string"||new TextEncoder().encode(text).length>LIMIT.text) throw new Error(what+" exceeds 512 KiB.");
  try {return JSON.parse(text)} catch {throw new Error(what+" must contain valid JSON.")}
}
export function parseManifest(text){
 const obj=jsonObject(text,"Manifest");
 if(!obj||Array.isArray(obj)||obj.schema!=="bytewitness-manifest/v1"||!Array.isArray(obj.artifacts)||!obj.artifacts.length||obj.artifacts.length>LIMIT.files) throw new Error("Manifest requires schema bytewitness-manifest/v1 and 1–128 artifacts.");
 const seen=new Set();
 return obj.artifacts.map((a)=>{
  if(!a||Array.isArray(a)||typeof a!=="object") throw new Error("Each artifact must be an object.");
  const path=pathKey(a.path);
  if(seen.has(path))throw new Error("Duplicate manifest path: "+path);
  seen.add(path);
  if(a.bytes!==undefined&&(!Number.isSafeInteger(a.bytes)||a.bytes<0)) throw new Error("Invalid declared byte count.");
  const algorithm=a.algorithm??"sha256"; 
  if(typeof algorithm!=="string"||algorithm.length>24||CTL.test(algorithm)) throw new Error("Invalid hash algorithm.");
  const supported=algorithm.toLowerCase()==="sha256";
  if(supported&&(typeof a.sha256!=="string"||!HEX.test(a.sha256))) throw new Error("SHA-256 must be 64 hexadecimal characters for "+path);
  return Object.freeze({path,bytes:a.bytes,supported,expected:supported?a.sha256.toLowerCase():null});
 });
}
export function selectFiles(files, folder=false) {
 if(files.length>LIMIT.files)throw new Error("Select at most 128 source assets.");
 let total=0; const seen=new Set();
 return Array.from(files, f=>{
  const relative=folder&&f.webkitRelativePath?f.webkitRelativePath.split("/").slice(1).join("/"):f.name;
  const path=pathKey(relative); if(seen.has(path)) throw new Error("Duplicate selected path: "+path);
  seen.add(path);total+=f.size;if(total>LIMIT.total)throw new Error("Selection exceeds the 80 MiB total safety limit.");
  return {path,size:f.size,file:f};
 });
}
export async function checkArtifacts(manifest, selected) {
 const map=new Map(selected.map(f=>[f.path,f]));
 const rows=[];
 async function compute(file){
  if(file.size>LIMIT.perFile)return {actual:null,flag:"unsupported",why:"Asset exceeds 20 MiB per-file limit"};
  try{
   const bytes=await file.file.arrayBuffer(); 
   if(bytes.byteLength!==file.size||bytes.byteLength>LIMIT.perFile) return {actual:null,flag:"unreadable",why:"Asset changed during read"};
   return {actual:await sha256(bytes)};
  }catch{return {actual:null,flag:"unreadable",why:"Asset could not be hashed"}}
 }
 for(const entry of manifest){
   const f=map.get(entry.path);map.delete(entry.path);
   if(!f){rows.push({path:entry.path,state:"missing",expected:entry.expected,actual:null,size:null,why:"Declared asset not selected"});continue;}
   const v=await compute(f);
   let state=v.flag,why=v.why;
   if(!state){
    if(!entry.supported){state="unsupported";why="Manifest declares an unsupported algorithm";}
    else if(entry.expected!==v.actual){state="mismatch";why="Computed SHA-256 differs";}
    else if(entry.bytes!==undefined&&entry.bytes!==f.size){state="mismatch";why="Declared size differs despite matching hash";}
    else{state="matched";why="SHA-256 equals supplied manifest";}
   }
   rows.push({path:entry.path,state,expected:entry.expected,actual:v.actual,size:f.size,why});
 }
 for(const f of map.values()){
   const v=await compute(f);
   rows.push({path:f.path,state:"extra",expected:null,actual:v.actual,size:f.size,why:v.flag?"Not declared; "+v.why:"Not declared in supplied manifest"});
 }
 const counts=blankCounts();rows.forEach(r=>counts[r.state]++);
 return {rows,counts};
}
export function csvRows(text){
 const data=[];let row=[],cell="",quote=false,closed=false;
 for(let i=0;i<text.length;i++){
   const c=text[i];
   if(quote){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{quote=false;closed=true}}else cell+=c;continue;}
   if(closed&&c!==","&&c!=="\r"&&c!=="\n") throw new Error("Invalid text after quoted CSV field.");
   if(c==='"'){if(cell||closed)throw new Error("Unexpected CSV quote.");quote=true;continue;}
   if(c===","){row.push(cell);cell="";closed=false;} 
   else if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(cell);if(row.some(x=>x!==""))data.push(row);row=[];cell="";closed=false;}
   else cell+=c;
 }
 if(quote)throw new Error("Unclosed CSV quote.");
 row.push(cell);if(row.some(x=>x!==""))data.push(row);return data;
}
export function parseClaims(text, format="json"){
 if(!text.trim())return [];
 if(new TextEncoder().encode(text).length>LIMIT.text) throw new Error("Test claims exceed 512 KiB.");
 let rows;
 if(format==="csv"){
  const d=csvRows(text.replace(/^\uFEFF/,""));
  if(!d.length||!["name,status","name,status,revision"].includes(d[0].join(",")))throw new Error("CSV header must be name,status or name,status,revision.");
  const columns=d[0].length; rows=d.slice(1).map(v=>{if(v.length!==columns)throw new Error("Each CSV row must match the header.");return {name:v[0],status:v[1]}});
 }else{
  const obj=jsonObject(text,"Test claims");
  if(!obj||obj.schema!=="bytewitness-tests/v1"||!Array.isArray(obj.tests))throw new Error("Test claims require schema bytewitness-tests/v1 and tests array.");
  rows=obj.tests;
 }
 if(rows.length>LIMIT.tests)throw new Error("At most 500 declared tests.");
 const seen=new Set();
 return rows.map(t=>{
   if(!t||typeof t.name!=="string"||!t.name.trim()||t.name.length>200||CTL.test(t.name)||!["pass","fail","skip","unknown"].includes(t.status))throw new Error("Each test needs a name and status pass/fail/skip/unknown.");
   if(seen.has(t.name))throw new Error("Duplicate test name.");
   seen.add(t.name);
   return Object.freeze({name:t.name,status:t.status});
 });
}
function revisionId(value) {
 if(value===undefined||value===null||value==="")return null;
 if(typeof value!=="string"||value.length>128||value!==value.trim()||! /^[A-Za-z0-9][A-Za-z0-9._:@/+~-]*$/.test(value))throw new Error("Revision identifiers must be exact safe strings (1–128 characters). Use a full commit ID when available.");
 return value;
}
// Compares supplied identifiers only. No lookup, signature verification, or authenticated commit binding.
export function reconcileRevisions(manifestText,claimsText,format,deploymentText){
 const source=revisionId(jsonObject(manifestText,"Manifest").revision);
 const deployment=revisionId(deploymentText);
 let tests=[], absentTest=false;
 if(!claimsText.trim())absentTest=true;
 else if(format==="csv"){
  const rows=csvRows(claimsText.replace(/^\uFEFF/,""));
  if(!rows.length||rows.length===1)absentTest=true;
  else for(const row of rows.slice(1)){
   const v=rows[0].length===3?revisionId(row[2]):null;
   if(v===null)absentTest=true;else tests.push(v);
  }
 }else{
  const obj=jsonObject(claimsText,"Test claims");
  const v=revisionId(obj.revision);
  if(!obj.tests.length||v===null)absentTest=true;else tests.push(v);
 }
 const testIds=[...new Set(tests)];
 const distinct=new Set([source,deployment,...testIds].filter(v=>v!==null));
 const state=distinct.size>1?"mismatch":(!source||!deployment||absentTest||!testIds.length)?"incomplete":"agree";
 return {state,source,deployment,testIds,absentTest};
}
export function claimCounts(claims){let counts={pass:0,fail:0,skip:0,unknown:0};for(const c of claims)counts[c.status]++;return counts}
export async function makeSnapshot(result, claims, fixture=false){
 const entries=await Promise.all(result.rows.map(async r=>({key:await hashText("bytewitness/path/v1\0"+r.path),state:r.state,digest:r.actual})));
 entries.sort((a,b)=>a.key.localeCompare(b.key));
 // Intentionally persist no raw file names, content, test names, or supplied hashes.
 const core={schema:"bytewitness-snapshot/v1",at:new Date().toISOString(),fixture:!!fixture,counts:{...result.counts},claims:claimCounts(claims),revisionState:result.revision?.state??"incomplete",entries};
 return {...core,id:await hashText(JSON.stringify(core))};
}
const integer=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
export function readSnapshots(text){
 try{
  const arr=JSON.parse(text);if(!Array.isArray(arr))return [];
  const safe=[];
  for(const s of arr.slice(0,LIMIT.snapshots)){
    if(!s||s.schema!=="bytewitness-snapshot/v1"||typeof s.id!=="string"||!HEX.test(s.id)||typeof s.at!=="string"||!Number.isFinite(Date.parse(s.at))||typeof s.fixture!=="boolean"||!Array.isArray(s.entries)||s.entries.length>LIMIT.files*2)continue;
    if(!FLAGS.every(k=>integer(s.counts?.[k],LIMIT.files*2))||!["pass","fail","skip","unknown"].every(k=>integer(s.claims?.[k],LIMIT.tests)))continue;
    if(!s.entries.every(e=>e&&typeof e.key==="string"&&HEX.test(e.key)&&FLAGS.includes(e.state)&&(e.digest===null||(typeof e.digest==="string"&&HEX.test(e.digest)))))continue;
    if(new Set(s.entries.map(e=>e.key)).size!==s.entries.length)continue;
    let computed=blankCounts();s.entries.forEach(e=>computed[e.state]++);
    if(FLAGS.some(k=>computed[k]!==s.counts[k]))continue;
    if(s.revisionState!==undefined&&!["agree","mismatch","incomplete"].includes(s.revisionState))continue;
    safe.push({schema:s.schema,id:s.id,at:new Date(s.at).toISOString(),fixture:s.fixture,revisionState:s.revisionState??"incomplete",counts:Object.fromEntries(FLAGS.map(k=>[k,s.counts[k]])),claims:Object.fromEntries(["pass","fail","skip","unknown"].map(k=>[k,s.claims[k]])),entries:s.entries.map(e=>({key:e.key,state:e.state,digest:e.digest}))});
  }
  return safe;
 }catch{return []}
}
export function compareSnapshots(a,b){
 if(!a||!b||a.id===b.id)throw new Error("Choose two different snapshots.");
 const A=new Map(a.entries.map(e=>[e.key,e])),B=new Map(b.entries.map(e=>[e.key,e]));
 const summary={added:0,removed:0,byteChanged:0,statusChanged:0,unchanged:0,unobserved:0};
 for(const [key,entry] of A){
   const next=B.get(key);
   if(!next){summary.removed++;continue;}
   B.delete(key);
   if(entry.state!==next.state)summary.statusChanged++;
   if(entry.digest===null||next.digest===null)summary.unobserved++;
   else if(entry.digest!==next.digest)summary.byteChanged++;else summary.unchanged++;
 }
 summary.added=B.size;
 return {summary,revisionStates:{before:a.revisionState??"incomplete",after:b.revisionState??"incomplete"},claimDelta:Object.fromEntries(["pass","fail","skip","unknown"].map(k=>[k,b.claims[k]-a.claims[k]]))};
}
export function redactReport(result,claims,fixture=false){
 return {schema:"bytewitness-redacted-report/v1",created:new Date().toISOString(),syntheticDemo:!!fixture,independentlyComputed:{mechanism:"SHA-256 reconciliation of selected bytes against supplied manifest",counts:{...result.counts}},suppliedOnly:{mechanism:"Test outcomes supplied by operator; not executed or independently authenticated",claims:claimCounts(claims),revisionReconciliation:{state:result.revision?.state??"incomplete",mechanism:"Compared supplied source, test and deployment revision identifiers; NOT authenticated or independently verified."}},limits:["Matching hashes establish consistency with the supplied manifest only, not source authenticity, security, correct behavior or adoption.","No test execution, signature verification, provenance verification or remote release inspection. Agreement of supplied revision labels does not verify any deployment; mismatch or missing evidence prevents revision alignment.","Redacted: no file names, hashes, file contents, test names or identifiers."]};
}
