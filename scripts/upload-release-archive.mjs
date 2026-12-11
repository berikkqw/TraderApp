// Large-asset upload fallback. Authentication stays in memory/stdin, never a file or command-line argument.
import {execFileSync,spawn} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileHash} from '../dist-electron/electron/app-updates.js';
const version=JSON.parse(readFileSync('package.json','utf8')).version;
const repo='berikkqw/TraderApp-releases',name=`TraderApp-${version}-Windows-x64.zip`,archive=path.resolve('release',name);
const release=JSON.parse(execFileSync('gh',['api',`repos/${repo}/releases?per_page=20`],{encoding:'utf8',windowsHide:true})).find(r=>r.tag_name===`v${version}`);
if(!release?.draft)throw new Error('Only upload to an existing draft');
const previous=release.assets.find(a=>a.name===name);
if(previous){if(previous.state==='uploaded'&&previous.size===statSync(archive).size&&previous.digest===`sha256:${await fileHash(archive)}`){console.log('Archive already uploaded and hash matched');process.exit(0);}execFileSync('gh',['api',`repos/${repo}/releases/assets/${previous.id}`,'--method','DELETE'],{stdio:'ignore',windowsHide:true});}
const token=execFileSync('gh',['auth','token','--hostname','github.com'],{encoding:'utf8',windowsHide:true}).trim();
if(!/^[A-Za-z0-9_]+$/.test(token))throw new Error('Unsupported credential format');
const result=path.resolve('.artifacts','github-upload-response.json');
const args=['--http1.1','--connect-timeout','30','--max-time','3600','--progress-bar','--request','POST','--config','-','--header','Content-Type: application/zip','--data-binary',`@${archive}`,'--output',result,'--write-out','%{http_code}',`https://uploads.github.com/repos/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`];
const child=spawn('curl.exe',args,{windowsHide:true,stdio:['pipe','pipe','pipe']});
child.stdin.end(`header = "Authorization: Bearer ${token}"\nheader = "Accept: application/vnd.github+json"\n`);
let status='',percent='0';child.stdout.on('data',b=>status+=b.toString());child.stderr.on('data',b=>{const matches=[...b.toString().matchAll(/(\d+\.\d)%/g)];if(matches.length)percent=matches.at(-1)[1];});
const timer=setInterval(()=>console.log(`GitHub archive upload: ${percent}%`),15000);
child.on('error',()=>{clearInterval(timer);console.error('Upload transport could not start');process.exitCode=1;});
child.on('exit',code=>{clearInterval(timer);if(code!==0||status.trim()!=='201'){console.error(`Upload incomplete (transport ${code}, HTTP ${status.trim()||'none'}). Draft remains unpublished.`);process.exitCode=1;}else{const response=JSON.parse(readFileSync(result,'utf8'));if(response.size!==statSync(archive).size)throw new Error('Asset size mismatch');console.log(`GitHub archive uploaded: ${response.size} bytes`);}});

