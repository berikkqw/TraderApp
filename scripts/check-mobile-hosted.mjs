// Credentials are supplied only through hidden stdin, never stored or logged.
process.stdin.setEncoding('utf8');if(process.stdin.isTTY)process.stdin.setRawMode(true);
console.log('Ready for private Site access JSON on stdin (hidden).');
const input=await new Promise(resolve=>{let text='';process.stdin.on('data',chunk=>{for(const char of chunk){if(char==='\r'||char==='\n'){process.stdin.pause();resolve(JSON.parse(text));return;}if(char==='\u0003')process.exit(130);text+=char;}});});
if(process.stdin.isTTY)process.stdin.setRawMode(false);
const base='https://traderapp-berik-mobile.springydahlia4.chatgpt.site';
for(const route of ['/api/tick','/api/status']){
 const response=await fetch(base+route,{method:route.endsWith('tick')?'POST':'GET',headers:{'OAI-Sites-Authorization':'Bearer '+input.token,'Content-Type':'application/json'},...(route.endsWith('tick')?{body:'{}'}:{}),signal:AbortSignal.timeout(90000)});
 const data=await response.json();
 console.log(JSON.stringify({route,http:response.status,balance:data.paper?.balance,enabled:data.paper?.enabled,updated:data.updated,error:data.error,scans:data.scans?.map(s=>({symbol:s.symbol,error:s.error,stage:s.progress?.stage})),signals:data.signals?.length}));
}
