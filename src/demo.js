import {sha256} from "./core.js";
const content={ "index.html":"<!doctype html><h1>Fictional release preview</h1>\n", "app.js":"console.log('synthetic demo');\n","styles.css":"body{color:#123456}\n","README.md":"# Fictional evidence bundle\n","extra.txt":"Unmanifested artifact\n"};
export async function sample(variant=1){
 const enc=new TextEncoder();
 const list=Object.entries(content).filter(([p])=>p!=="README.md").map(([path,v])=>new File([variant===2&&path==="app.js"?"console.log('updated synthetic demo');\n":v],path,{type:"text/plain"}));
 const artifacts=await Promise.all(Object.entries(content).filter(([p])=>p!=="extra.txt").map(async([path,v])=>({path,sha256:await sha256(enc.encode(path==="styles.css"?"body{color:black}\n":v)),bytes:enc.encode(v).length})));
 if(variant===2){const a=artifacts.find(x=>x.path==="app.js");const updated="console.log('updated synthetic demo');\n";a.sha256=await sha256(enc.encode(updated));a.bytes=enc.encode(updated).length;}
 return {list,deployment:"synthetic-rev-B",manifest:JSON.stringify({schema:"bytewitness-manifest/v1",revision:variant===1?"synthetic-rev-A":"synthetic-rev-B",artifacts},null,2),claims:JSON.stringify({schema:"bytewitness-tests/v1",revision:variant===1?"synthetic-rev-A":"synthetic-rev-B",tests:[{name:"fictional smoke test",status:"pass"},{name:"fictional keyboard test",status:variant===1?"fail":"pass"},{name:"fictional mobile install",status:"skip"}]},null,2)};
}
