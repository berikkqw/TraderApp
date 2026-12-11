import {describe,it,expect,vi} from 'vitest';
const mocks=vi.hoisted(()=>({get:vi.fn(),set:vi.fn(),clear:vi.fn(),request:vi.fn()}));
vi.mock('@capacitor/core',()=>({registerPlugin:()=>mocks,CapacitorHttp:{request:mocks.request}}));
import {parsePairing,connectDesktop,desktopRequest} from './connection';
const encode=(v:unknown)=>'TM1.'+Buffer.from(JSON.stringify(v)).toString('base64url');
const valid={version:1,url:'https://test-example.trycloudflare.com',token:'x'.repeat(43)};
describe('phone pairing',()=>{
 it('rejects cleartext, URLs with credentials, query secrets, and lookalike domains',()=>{
  for(const url of ['http://test-example.trycloudflare.com','https://test-example.trycloudflare.com.evil.test','https://x@test-example.trycloudflare.com','https://test-example.trycloudflare.com/?token=x'])expect(()=>parsePairing(encode({...valid,url}))).toThrow();
  expect(parsePairing(encode(valid))).toEqual(valid);
 });
 it('does not persist a code rejected by the desktop',async()=>{mocks.request.mockResolvedValue({status:401});await expect(connectDesktop(encode(valid))).rejects.toThrow('ескірді');expect(mocks.set).not.toHaveBeenCalled();});
 it('uses encrypted native storage and never sends the token in URLs or follows redirects',async()=>{
  mocks.request.mockResolvedValue({status:200,data:{paper:{},scans:[],signals:[]}});await connectDesktop(encode(valid));expect(mocks.set).toHaveBeenCalledWith({value:encode(valid)});
  mocks.get.mockResolvedValue({value:encode(valid)});await desktopRequest('/v1/accounts');
  expect(mocks.request).toHaveBeenLastCalledWith(expect.objectContaining({url:valid.url+'/v1/accounts',headers:expect.objectContaining({Authorization:'Bearer '+valid.token}),disableRedirects:true}));
 });
});
