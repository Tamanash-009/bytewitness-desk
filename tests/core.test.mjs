import test from 'node:test';
import assert from 'node:assert/strict';
import {sha256,pathKey,parseManifest,selectFiles,checkArtifacts,parseClaims,csvRows,makeSnapshot,readSnapshots,compareSnapshots,redactReport,LIMIT} from '../src/core.js';
import {sample} from '../src/demo.js';
const enc = s=>new TextEncoder().encode(s);
const file=(name,data)=>new File([data],name);
const h=await sha256(enc('abc'));
const json=(artifacts)=>JSON.stringify({schema:'bytewitness-manifest/v1',artifacts});
const manifest=parseManifest(json([{path:'a.txt',sha256:h,bytes:3}]));
test('SHA256 known vector',()=>assert.equal(h,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
test('manifest invalid schema and empty rejected',()=>{assert.throws(()=>parseManifest('{}'));assert.throws(()=>parseManifest(json([])))});
test('malformed JSON / nonhex rejected',()=>{assert.throws(()=>parseManifest('{'));assert.throws(()=>parseManifest(json([{path:'a',sha256:'x'}])))});
test('unsafe paths rejected; exact Unicode NFC canonicalization',()=>{for(const p of ['../a','a/../b','/root','a//b','a\\x','a:foo','a\u202eb',' a','a/'])assert.throws(()=>pathKey(p));assert.equal(pathKey('caf\u0065\u0301'),'café')});
test('duplicate manifest and file paths rejected',()=>{assert.throws(()=>parseManifest(json([{path:'a',sha256:h},{path:'a',sha256:h}])));assert.throws(()=>selectFiles([file('a','a'),file('a','b')]))});
test('match computed actual exact',async()=>{const r=await checkArtifacts(manifest,selectFiles([file('a.txt','abc')]));assert.equal(r.counts.matched,1);assert.equal(r.rows[0].actual,h)});
test('mismatch tamper detected',async()=>assert.equal((await checkArtifacts(manifest,selectFiles([file('a.txt','abcd')]))).counts.mismatch,1));
test('declared size mismatch with matching digest',async()=>assert.equal((await checkArtifacts(parseManifest(json([{path:'a.txt',sha256:h,bytes:4}])),selectFiles([file('a.txt','abc')]))).counts.mismatch,1));
test('missing and extra separated',async()=>{const r=await checkArtifacts(manifest,selectFiles([file('A.txt','abc')]));assert.equal(r.counts.missing,1);assert.equal(r.counts.extra,1)});
test('unsupported algorithm visible',async()=>{const r=await checkArtifacts(parseManifest(json([{path:'a.txt',algorithm:'sha1'}])),selectFiles([file('a.txt','abc')]));assert.equal(r.counts.unsupported,1);assert.equal(r.rows[0].actual,h)});
test('file bound and total bound',()=>{const a={name:'huge',size:LIMIT.total+1};assert.throws(()=>selectFiles([a]));assert.throws(()=>selectFiles(Array.from({length:129},(_,i)=>({name:String(i),size:1}))))});
test('oversize candidate not read',async()=>{const r=await checkArtifacts(manifest,[{path:'a.txt',size:LIMIT.perFile+1,file:{arrayBuffer(){throw Error('must not read')}}}]);assert.equal(r.counts.unsupported,1)});
test('unreadable candidate distinguished',async()=>{const r=await checkArtifacts(manifest,[{path:'a.txt',size:3,file:{arrayBuffer(){throw Error('unreadable')}}}]);assert.equal(r.counts.unreadable,1)});
test('strict CSV quoting / malformed rows',()=>{assert.deepEqual(csvRows('name,status\r\n"a, b",pass\r\n"say ""hi""",skip'),[['name','status'],['a, b','pass'],['say "hi"','skip']]);assert.throws(()=>csvRows('"x'));assert.throws(()=>csvRows('"x"oops,pass'));assert.throws(()=>parseClaims('name,status\na,pass,extra','csv'))});
test('claims must be explicit and unique',()=>{assert.equal(parseClaims('name,status\na,pass\nb,skip','csv').length,2);assert.throws(()=>parseClaims('name,status\na,verified','csv'));assert.throws(()=>parseClaims('name,status\na,pass\na,fail','csv'));assert.throws(()=>parseClaims('{"tests":[]}'));});
test('snapshot persists only path fingerprints/hashes and aggregate claims',async()=>{const r=await checkArtifacts(manifest,selectFiles([file('a.txt','abc')]));const snap=await makeSnapshot(r,[{name:'private test',status:'pass'}]);const str=JSON.stringify(snap);assert.ok(!str.includes('a.txt')&&!str.includes('private test'));assert.equal(readSnapshots(JSON.stringify([snap])).length,1);assert.equal(snap.claims.pass,1)});
test('tampered snapshot structurally rejected',async()=>{const r=await checkArtifacts(manifest,selectFiles([file('a.txt','abc')]));const s=await makeSnapshot(r,[]);s.counts.matched=5;assert.deepEqual(readSnapshots(JSON.stringify([s])),[])});
test('snapshot comparison separates changed observed bytes and unknowns',async()=>{const A=await makeSnapshot(await checkArtifacts(manifest,selectFiles([file('a.txt','abc')])),[]);const B=await makeSnapshot(await checkArtifacts(manifest,selectFiles([file('a.txt','abd')])),[{status:'pass',name:'example'}]);const diff=compareSnapshots(A,B);assert.equal(diff.summary.byteChanged,1);assert.equal(diff.summary.statusChanged,1);assert.equal(diff.claimDelta.pass,1);const C=await makeSnapshot(await checkArtifacts(manifest,[]),[]);assert.equal(compareSnapshots(B,C).summary.unobserved,1)});
test('redacted report no path hashes or test names',async()=>{const r=await checkArtifacts(manifest,selectFiles([file('a.txt','abc')]));const str=JSON.stringify(redactReport(r,[{status:'pass',name:'secret test'}],true));assert.ok(!str.includes('a.txt')&&!str.includes(h)&&!str.includes('secret test'));assert.ok(str.includes('not executed'));});
test('synthetic fixture demonstrates all four primary statuses and variant byte change',async()=>{const A=await sample(1);const B=await sample(2);const r=await checkArtifacts(parseManifest(A.manifest),selectFiles(A.list));assert.equal(r.counts.matched,2);assert.equal(r.counts.mismatch,1);assert.equal(r.counts.missing,1);assert.equal(r.counts.extra,1);const d=compareSnapshots(await makeSnapshot(r,parseClaims(A.claims),true),await makeSnapshot(await checkArtifacts(parseManifest(B.manifest),selectFiles(B.list)),parseClaims(B.claims),true));assert.equal(d.summary.byteChanged,1);assert.equal(d.claimDelta.pass,1)});

import {reconcileRevisions} from '../src/core.js';
const revisionManifest=rev=>JSON.stringify({schema:"bytewitness-manifest/v1",revision:rev,artifacts:[{path:"a.txt",sha256:h,bytes:3}]});
const revisionClaims=rev=>JSON.stringify({schema:"bytewitness-tests/v1",revision:rev,tests:[{name:"smoke",status:"pass"}]});
test('all file bytes match and test revision A passes but deployment B is explicitly mismatched',async()=>{
 const result=await checkArtifacts(parseManifest(revisionManifest("A")),selectFiles([file("a.txt","abc")]));
 assert.equal(result.counts.matched,1);
 result.revision=reconcileRevisions(revisionManifest("A"),revisionClaims("A"),"json","B");
 assert.equal(result.revision.state,"mismatch");
 const report=redactReport(result,parseClaims(revisionClaims("A")));
 assert.equal(report.suppliedOnly.claims.pass,1);assert.equal(report.suppliedOnly.revisionReconciliation.state,"mismatch");
 assert.ok(report.suppliedOnly.revisionReconciliation.mechanism.includes("NOT authenticated"));
});
test('source/test/deployment A agrees without release authentication',()=>{
 assert.equal(reconcileRevisions(revisionManifest("A"),revisionClaims("A"),"json","A").state,"agree");
});
test('absent identifiers or absent tests is incomplete even when known ones agree',()=>{
 assert.equal(reconcileRevisions(revisionManifest("A"),revisionClaims("A"),"json","").state,"incomplete");
 assert.equal(reconcileRevisions(revisionManifest("A"),"","json","A").state,"incomplete");
 const none=JSON.stringify({schema:"bytewitness-tests/v1",revision:"A",tests:[]});
 assert.equal(reconcileRevisions(revisionManifest("A"),none,"json","A").state,"incomplete");
});
test('mixed CSV test revisions are mismatch; incomplete CSV rows stay incomplete',()=>{
 const mixed="name,status,revision\na,pass,A\nb,pass,B";
 assert.equal(parseClaims(mixed,"csv").length,2);
 assert.equal(reconcileRevisions(revisionManifest("A"),mixed,"csv","A").state,"mismatch");
 const blank="name,status,revision\na,pass,A\nb,pass,";
 assert.equal(reconcileRevisions(revisionManifest("A"),blank,"csv","A").state,"incomplete");
});
test('revision identifiers exact and unsafe identifier rejected',()=>{
 assert.equal(reconcileRevisions(revisionManifest("A"),revisionClaims("a"),"json","A").state,"mismatch");
 assert.throws(()=>reconcileRevisions(revisionManifest("A"),revisionClaims("A"),"json","<script>"));
});
test('revision state survives snapshot without raw identifier and distinct before/after',async()=>{
 const r=await checkArtifacts(manifest,selectFiles([file("a.txt","abc")]));
 r.revision=reconcileRevisions(revisionManifest("private-revision-AAAA"),revisionClaims("private-revision-AAAA"),"json","private-revision-BBBB");
 const a=await makeSnapshot(r,[]);
 assert.equal(a.revisionState,"mismatch");assert.ok(!JSON.stringify(a).includes("private-revision"));
 r.revision=reconcileRevisions(revisionManifest("private-revision-AAAA"),revisionClaims("private-revision-AAAA"),"json","private-revision-AAAA");
 const b=await makeSnapshot(r,[]);
 assert.deepEqual(compareSnapshots(a,b).revisionStates,{before:"mismatch",after:"agree"});
});
