import {rolldown} from 'rolldown';
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const site=path.resolve('sites/traderapp-mobile');
const assets={};const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.woff2':'font/woff2'};
async function walk(dir,prefix=''){for(const item of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,item.name),name=prefix+item.name;if(item.isDirectory())await walk(file,name+'/');else assets[name]={body:(await readFile(file)).toString('base64'),type:types[path.extname(name)]||'application/octet-stream'};}}
await walk('dist-mobile');
const build=await rolldown({input:'src/mobile/server.ts',plugins:[{name:'embed-mobile-assets',resolveId(id){if(id==='virtual:mobile-assets')return '\0mobile-assets';},load(id){if(id==='\0mobile-assets')return 'export default '+JSON.stringify(assets);}}]});
await mkdir(path.join(site,'dist/server'),{recursive:true});
await build.write({file:path.join(site,'dist/server/index.js'),format:'esm'});await build.close();
const manifest=JSON.parse(await readFile(path.join(site,'.openai/hosting.json'),'utf8'));
delete manifest.static;manifest.r2='BUCKET';
await writeFile(path.join(site,'.openai/hosting.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('Mobile Worker bundled with immutable static assets and R2 state.');
