import {describe,it,expect,vi} from 'vitest';
import {mobileHttp} from './mobile-http';
describe('private mobile API',()=>{
 it('requires bearer auth, refuses web origins and exposes only demo controls',async()=>{
  const control=vi.fn(enabled=>({paper:{enabled}})),accounts=vi.fn(()=>({accounts:[]}));
  let allowed=true;
  const server=mobileHttp({token:'x'.repeat(43),allowed:()=>allowed,status:()=>({paper:{enabled:false}}),accounts,control});
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const a=server.address();if(!a||typeof a==='string')throw Error();
  const base=`http://127.0.0.1:${a.port}`,headers={Authorization:'Bearer '+'x'.repeat(43),'Content-Type':'application/json'};
  try{
   expect((await fetch(base+'/v1/accounts')).status).toBe(401);expect(accounts).not.toHaveBeenCalled();
   expect((await fetch(base+'/v1/accounts',{headers:{...headers,Origin:'https://evil.example'}})).status).toBe(403);
   expect((await fetch(base+'/v1/accounts',{headers})).status).toBe(200);
   expect((await fetch(base+'/v1/control',{method:'POST',headers,body:'{"enabled":true,"order":"BUY"}'})).status).toBe(400);
   expect((await fetch(base+'/v1/order',{method:'POST',headers,body:'{}'})).status).toBe(404);
   expect((await fetch(base+'/v1/control',{method:'POST',headers,body:'{"enabled":true}'})).status).toBe(200);expect(control).toHaveBeenCalledExactlyOnceWith(true);
   allowed=false;expect((await fetch(base+'/v1/accounts',{headers})).status).toBe(403);
  }finally{server.closeAllConnections();await new Promise<void>(r=>server.close(()=>r()));}
 });
});
