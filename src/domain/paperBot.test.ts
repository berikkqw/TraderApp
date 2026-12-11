import {describe,it,expect} from 'vitest';
import {initialPaperState,sizePaper,paperExit,closePaper} from './paperBot';
import type {PaperTrade} from '../../shared/paperBot';
const f={step:.001,min:.001,max:100,notional:5,tick:.01};
const position:PaperTrade={id:'test',symbol:'SOLUSDT',side:'buy',entry:100,stop:99,target:103,quantity:.08,margin:8/3,risk:.09,opened:100,checked:100};
describe('paper-only risk and execution',()=>{
 it('starts disabled with exactly 20 virtual USDT',()=>{expect(initialPaperState().balance).toBe(20);expect(initialPaperState().enabled).toBe(false);});
 it('caps cost inclusive risk and margin and rounds quantity down',()=>{const p=sizePaper(20,100,99,103,'buy',f,.4)!;expect(p).not.toBeNull();expect(p.risk).toBeLessThanOrEqual(.1);expect(p.margin).toBeLessThanOrEqual(10);expect(p.quantity).toBe(.087);});
 it('skips minimum notional instead of increasing risk',()=>expect(sizePaper(20,100,99,103,'buy',{...f,notional:100},.4)).toBeNull());
 it('rejects inadequate net reward and exhausted daily budget',()=>{expect(sizePaper(20,100,99,102,'buy',f,.4)).toBeNull();expect(sizePaper(20,100,99,103,'buy',f,0)).toBeNull();});
 it('selects stop first for ambiguous bars and adverse gap open',()=>{expect(paperExit(position,{open:100,low:98,high:104})).toEqual({price:99,reason:'SL'});expect(paperExit(position,{open:97,low:96,high:100})?.price).toBe(97);});
 it('handles short stops and targets',()=>{const p={...position,side:'sell' as const,stop:101,target:97};expect(paperExit(p,{open:100,low:96,high:102})?.reason).toBe('SL');expect(paperExit(p,{open:100,low:96,high:100})?.price).toBe(97);});
 it('persists net results exactly once including roundtrip costs',()=>{const s=initialPaperState();s.position={...position};closePaper(s,103,200,'TP');expect(s.balance).toBeGreaterThan(20);expect(s.balance).toBeLessThan(20.24);expect(s.history).toHaveLength(1);expect(s.position).toBeNull();const b=s.balance;closePaper(s,103,210,'TP');expect(s.balance).toBe(b);});
});

