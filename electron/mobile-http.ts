import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';

/** Deliberately tiny remote API. No general IPC, filesystem, SQL, or order route. */
export function mobileHttp(options:{token:string;allowed():boolean;status():unknown;accounts():unknown;control(enabled:boolean):unknown}) {
 const server=http.createServer(async(req,res)=>{
  const reply=(status:number,data:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
  try{
   const auth=req.headers.authorization??'';const expected='Bearer '+options.token;
   if(auth.length!==expected.length||!timingSafeEqual(Buffer.from(auth),Buffer.from(expected))){reply(401,{error:'PAIRING_REQUIRED'});return;}
   if(!options.allowed()){reply(403,{error:'DESKTOP_LOCKED'});return;}
   const origin=req.headers.origin;
   if(origin&&!['https://localhost','http://localhost','capacitor://localhost'].includes(origin)){reply(403,{error:'ORIGIN_DENIED'});return;}
   if(req.method==='GET'&&req.url==='/v1/status'){reply(200,options.status());return;}
   if(req.method==='GET'&&req.url==='/v1/accounts'){reply(200,options.accounts());return;}
   if(req.method!=='POST'||req.url!=='/v1/control'){reply(404,{error:'NOT_FOUND'});return;}
   if(req.headers['content-type']?.split(';')[0]!=='application/json'){reply(415,{error:'JSON_REQUIRED'});return;}
   let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>128){reply(413,{error:'BODY_TOO_LARGE'});return;}}
   const input=JSON.parse(body);
   if(!input||typeof input.enabled!=='boolean'||Object.keys(input).length!==1){reply(400,{error:'INVALID_CONTROL'});return;}
   reply(200,options.control(input.enabled));
  }catch{if(!res.headersSent)reply(400,{error:'REQUEST_FAILED'});else res.end();}
 });
 server.requestTimeout=10000;server.headersTimeout=10000;server.maxHeadersCount=24;
 return server;
}
