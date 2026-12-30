import {mkdir,copyFile,readdir} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const path of ['public','src']) for(const name of await readdir(path))await copyFile(path+'/'+name,'dist/'+name);
console.log("Static bundle assembled.");
