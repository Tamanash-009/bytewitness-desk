import {LIMIT,parseManifest,selectFiles,checkArtifacts,parseClaims,reconcileRevisions,claimCounts,makeSnapshot,readSnapshots,compareSnapshots,redactReport} from "./core.js";
import {sample} from "./demo.js";
const $=id=>document.getElementById(id);
function stored(k){try{return localStorage.getItem(k)||""}catch{return ""}}
let files=[],result=null,claims=[],version=0,fixture=false,loaded=false,activeView="workspace",snapshots=readSnapshots(stored("bytewitness-snapshots")||"[]");
let deferredInstall;
const make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const statusLabels={matched:"Matched",mismatch:"Mismatch",missing:"Missing",extra:"Extra",unsupported:"Unsupported",unreadable:"Unreadable"};
function announce(text,error=false){$("message").textContent=text;$("message").className=error?"message err":"message";$("message").hidden=!text;}
function invalidate(message){
 version++;result=null;claims=[];$("approve").checked=false;$("export").disabled=true;$("snapshot").disabled=true;
 $("verify").disabled=false;renderResult();if(message)announce(message); 
}
function onEdit(){invalidate("Inputs changed. Run a fresh reconciliation.")}
function renderFiles(){
 $("files-count").textContent=files.length+" selected · "+(files.reduce((a,f)=>a+f.size,0)/1024).toFixed(1)+" KiB";
 const el=$("file-list");el.replaceChildren();
 if(!files.length)el.append(make("li","muted","No candidate assets selected."));
 for(const f of files.slice(0,8)){const li=make("li");li.append(make("span","file-name",f.path),make("span","tiny",f.size.toLocaleString()+" B"));el.append(li)}
 if(files.length>8)el.append(make("li","muted","+"+(files.length-8)+" more"));
}
function renderResult(){
 $("result-empty").hidden=!!result;$("audit-result").hidden=!result;
 if(!result)return;
 $("matched-count").textContent=result.counts.matched;
 $("attention-count").textContent=result.rows.length-result.counts.matched;
 $("claim-count").textContent=claims.length;
 $("result-title").textContent=result.revision?.state==="mismatch"?"Revision identifiers disagree":result.counts.matched===result.rows.length?"All observed declared bytes match":"Reconciliation needs review";
 $("result-subtitle").textContent=fixture?"Synthetic-derived workspace · clear inputs before reviewing a real release":"Local observation · supplied manifest not authenticated";
 const body=$("result-rows");body.replaceChildren();
 for(const r of result.rows){
  if($("status-filter").value!=="all"&&r.state!==$("status-filter").value)continue;
  const tr=make("tr");const td=make("td","path");td.append(make("strong",null,r.path),make("small",null,r.why));tr.append(td);
  const badge=make("span","badge "+r.state,statusLabels[r.state]);const t=make("td");t.append(badge);tr.append(t);
  const h=make("td","mono");if(r.actual||r.expected){const detail=make("details","digest-detail");detail.append(make("summary",null,r.actual?r.actual.slice(0,12)+"…":"Not observed"),make("small",null,"Observed: "+(r.actual??"unavailable")),make("small",null,"Expected: "+(r.expected??"not supplied")));h.append(detail)}else h.textContent="—";tr.append(h);body.append(tr);
 }
 if(!body.children.length){const tr=make("tr");const td=make("td","muted","No rows in this filter.");td.colSpan=3;tr.append(td);body.append(tr);}
 const b=result.revision??{state:"incomplete",source:null,deployment:null,testIds:[],absentTest:true};
 const revTitle={mismatch:"Mismatch — release alignment not established",incomplete:"Incomplete — release alignment not established",agree:"Supplied identifiers agree — not authenticated"};
 $("revision-state").textContent=revTitle[b.state];$("revision-panel").className="card revision-panel "+b.state;
 $("source-rev").textContent=b.source??"Not supplied";
 $("test-rev").textContent=b.testIds.length?b.testIds.slice(0,3).join(", ")+(b.testIds.length>3?" +"+(b.testIds.length-3)+" more":"")+(b.absentTest?" (some missing)":""):"Not supplied";
 $("deploy-rev").textContent=b.deployment??"Not supplied";
 const counts=claimCounts(claims);$("claims-counts").replaceChildren();
 for(const [k,v] of Object.entries(counts)){$("claims-counts").append(make("div","claim",k.toUpperCase()+"  "+v))}
}
async function run(){
 $("snapshot").textContent="Seal observation";const id=++version;result=null;claims=[];$("approve").checked=false;$("export").disabled=true;$("snapshot").disabled=true;renderResult();$("verify").disabled=true;announce("Reading selected bytes locally…");
 try{
  const m=parseManifest($("manifest").value);
  if(!files.length)throw new Error("Select at least one candidate asset before checking.");
  const c=parseClaims($("claims").value,$("claim-format").value);
  const revision=reconcileRevisions($("manifest").value,$("claims").value,$("claim-format").value,$("deployment-revision").value);
  const v=await checkArtifacts(m,files);if(id!==version)return;
  result={...v,revision};claims=c;$("status-filter").value="all";renderResult();$("snapshot").disabled=snapshots.length>=LIMIT.snapshots;announce("Reconciliation complete. Test outcomes remain supplied claims.");
 }catch(e){if(id===version)announce(e.message,true)}finally{if(id===version)$("verify").disabled=false}
}
function filePick(input,folder){try{files=selectFiles([...input.files],folder);renderFiles();onEdit()}catch(e){files=[];renderFiles();onEdit();announce(e.message,true)}input.value=""}
async function loadText(input,target,format){
 const f=input.files[0];input.value="";if(!f)return;
 invalidate();const token=version;
 try{if(f.size>LIMIT.text)throw new Error("File exceeds 512 KiB.");const str=await f.text();if(token!==version)return;$(target).value=str;if(format)$("claim-format").value=f.name.toLowerCase().endsWith(".csv")?"csv":"json";onEdit()}catch(e){if(token===version){$(target).value="";onEdit();announce(e.message,true)}}}
async function loadDemo(variant){
 invalidate();const token=version;const d=await sample(variant);if(token!==version)return;
 files=selectFiles(d.list);$("manifest").value=d.manifest;$("claims").value=d.claims;$("deployment-revision").value=d.deployment;$("claim-format").value="json";fixture=true;$("demo-flag").hidden=false;renderFiles();await run();
}
function reset(){
 invalidate("Workspace cleared. Saved snapshots remain in your local ledger.");
 files=[];fixture=false;$("demo-flag").hidden=true;$("manifest").value="";$("claims").value="";$("deployment-revision").value="";$("claim-format").value="json";renderFiles();
}
function download(obj,name){
 const b=new Blob([JSON.stringify(obj,null,2)+"\n"],{type:"application/json"}),url=URL.createObjectURL(b),a=make("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function renderSnapshots(){
 const list=$("snapshot-list");list.replaceChildren();$("snap-total").textContent=snapshots.length+" / "+LIMIT.snapshots;
 for(let i=0;i<snapshots.length;i++){const s=snapshots[i];const item=make("article","snapshot");
 const title=make("div");title.append(make("strong",null,"Snapshot "+(snapshots.length-i)),make("small",null,new Date(s.at).toLocaleString()+" · "+(s.fixture?"Synthetic":"Local")));
 const badge=make("span","badge "+(s.counts.mismatch?"mismatch":"matched"),s.counts.matched+" matched");item.append(title,badge);list.append(item)}
 if(!snapshots.length)list.append(make("p","muted","No saved snapshots yet. Verify assets and seal your first observation."));
 for(const id of ["before","after"]){const select=$(id);select.replaceChildren();const p=make("option",null,"Select snapshot");p.value="";select.append(p);snapshots.forEach((s,i)=>{const o=make("option",null,"Snapshot "+(snapshots.length-i)+" · "+new Date(s.at).toLocaleTimeString());o.value=s.id;select.append(o)})}
 if(snapshots.length>1){$("before").value=snapshots[1].id;$("after").value=snapshots[0].id;}
 $("compare-result").replaceChildren();$("compare-message").textContent="";$("compare").disabled=snapshots.length<2;
}
function compare(){
 try{const a=snapshots.find(s=>s.id===$("before").value),b=snapshots.find(s=>s.id===$("after").value),v=compareSnapshots(a,b);const el=$("compare-result");el.replaceChildren();
 for(const [k,n]of Object.entries(v.summary)){const cell=make("div","delta");cell.append(make("b",null,String(n)),make("span",null,({byteChanged:"Byte changes",statusChanged:"Status changes",unobserved:"Unknown byte state",added:"Paths added",removed:"Paths removed",unchanged:"Matching observed bytes"})[k]));el.append(cell)}
 $("compare-message").textContent="Supplied claim deltas (pass / fail / skip / unknown): "+Object.values(v.claimDelta).map(n=>(n>0?"+":"")+n).join(" / ")+". Status and byte changes can overlap. Supplied revision consistency: "+v.revisionStates.before+" → "+v.revisionStates.after+" (not authenticated).";
 }catch(e){$("compare-result").replaceChildren();$("compare-message").textContent=e.message}
}
async function saveSnapshot(){
 if(!result||snapshots.length>=LIMIT.snapshots)return;
 const token=version,r=result,c=claims,wasDemo=fixture;$("snapshot").disabled=true;
 try{const s=await makeSnapshot(r,c,wasDemo);if(token!==version)return;
 const next=[s,...snapshots];localStorage.setItem("bytewitness-snapshots",JSON.stringify(next));snapshots=next;renderSnapshots();announce("Observation sealed locally. No raw file names, bytes or test names stored.");$("snapshot").textContent="Saved · view ledger";
 }catch(e){announce("Could not save snapshot on this browser.",true);$("snapshot").disabled=false}
}
function show(view){
 activeView=view;for(const k of ["workspace","ledger","about"]){$(k).hidden=k!==view;document.querySelector('[data-view="'+k+'"]').classList.toggle("active",k===view)}
 window.scrollTo({top:0,behavior:"instant"});
}
$("manifest").addEventListener("input",onEdit);$("claims").addEventListener("input",onEdit);$("claim-format").addEventListener("change",onEdit);$("deployment-revision").addEventListener("input",onEdit);
$("asset-input").addEventListener("change",e=>filePick(e.target,false));$("folder-input").addEventListener("change",e=>filePick(e.target,true));
$("manifest-input").addEventListener("change",e=>loadText(e.target,"manifest"));$("claims-input").addEventListener("change",e=>loadText(e.target,"claims",true));
$("verify").onclick=()=>{$("snapshot").textContent="Seal observation";run()};
$("demo").onclick=()=>{$("snapshot").textContent="Seal observation";show("workspace");loadDemo(1)};
$("demo2").onclick=()=>{$("snapshot").textContent="Seal observation";show("workspace");loadDemo(2)};
$("clear").onclick=()=>{show("workspace");reset()};
$("status-filter").onchange=renderResult;
$("snapshot").onclick=saveSnapshot;
$("approve").onchange=()=>{$("export").disabled=!(result&&$("approve").checked)};
$("export").onclick=()=>{if(result&&$("approve").checked){download(redactReport(result,claims,fixture),"bytewitness-redacted-report.json");$("approve").checked=false;$("export").disabled=true;announce("Redacted report exported. No names, hashes, or test details included.");}};
$("compare").onclick=compare;
$("before").onchange=$("after").onchange=()=>{$("compare-result").replaceChildren();$("compare-message").textContent=""};
$("clear-ledger").onclick=()=>{if(confirm("Remove all locally saved evidence snapshots? Candidate files and external projects are not affected.")){try{localStorage.removeItem("bytewitness-snapshots");snapshots=[];renderSnapshots();if(result)$("snapshot").disabled=false;}catch{$("compare-message").textContent="Browser storage could not be cleared."}}};
document.querySelectorAll("[data-view]").forEach(el=>el.onclick=()=>show(el.dataset.view));
$("onboard-open").onclick=()=>$("onboarding").showModal();$("onboard-close").onclick=()=>{$("onboarding").close();try{localStorage.setItem("bytewitness-onboarded","1")}catch{}};
$("onboard-demo").onclick=()=>{$("onboard-close").click();show("workspace");$("demo").click()};
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();deferredInstall=e;$("install").textContent="Install app"});
$("install").onclick=async()=>{if(deferredInstall){deferredInstall.prompt();await deferredInstall.userChoice;deferredInstall=null}else{$("install-help").showModal()}};
$("install-close").onclick=()=>$("install-help").close();
window.addEventListener("offline",()=>{$("network").textContent="Offline · local processing"});window.addEventListener("online",()=>{$("network").textContent="Local processing"});
$("network").textContent=navigator.onLine?"Local processing":"Offline · local processing";
renderFiles();renderSnapshots();renderResult();
if("serviceWorker" in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{});
setTimeout(()=>{ $("boot").classList.add("done"); if(!stored("bytewitness-onboarded"))$("onboarding").showModal(); },250);
