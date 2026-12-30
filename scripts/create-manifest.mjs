#!/usr/bin/env node
// Explicit-file producer helper. No directory traversal or implicit scanning.
import {realpath,stat,readFile} from "node:fs/promises";
import path from "node:path";
import {LIMIT,pathKey,sha256} from "../src/core.js";
try{
 const [, ,base,...names]=process.argv;
 if(!base||!names.length||names.length>LIMIT.files)throw Error("Usage: node scripts/create-manifest.mjs PROJECT_ROOT file1 [relative/file2 ...] (1–128 explicit paths)");
 const root=await realpath(base),seen=new Set(),artifacts=[];
 let total=0;
 for(const name of names){
  const key=pathKey(name);if(seen.has(key))throw Error("Duplicate path: "+key);seen.add(key);
  const abs=await realpath(path.resolve(root,key));const rel=path.relative(root,abs);
  if(rel.startsWith(".."+path.sep)||rel===".."||path.isAbsolute(rel))throw Error("Path resolves outside project root.");
  const info=await stat(abs);if(!info.isFile()||info.size>LIMIT.perFile)throw Error("Not a bounded ordinary file: "+key);
  total+=info.size;if(total>LIMIT.total)throw Error("Selection exceeds 80 MiB.");
  const data=await readFile(abs);if(data.byteLength!==info.size)throw Error("File changed during read.");
  artifacts.push({path:key,sha256:await sha256(data),bytes:data.byteLength});
 }
 console.log(JSON.stringify({schema:"bytewitness-manifest/v1",artifacts},null,2));
}catch(e){console.error(e.message);process.exitCode=1}
