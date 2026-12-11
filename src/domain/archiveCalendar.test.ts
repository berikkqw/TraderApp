import { describe, expect, it } from 'vitest';
import { archiveCalendar } from './archiveCalendar';
const trade=(id:string,closedAt:string,pnlMinor=100)=>({id,closedAt,pnlMinor,currency:'USD' as const,symbol:'BTCUSDT',accountName:'Demo'});
describe('archive gallery calendar',()=>{
  it('groups month boundaries using the configured offset instead of the machine timezone',()=>{
    const rows=[trade('old','2026-09-30T18:59:00Z'),trade('new','2026-09-30T19:01:00Z')];
    const result=archiveCalendar(rows,300);
    expect(result.month).toBe('2026-10');expect(result.days.map(d=>d.date)).toEqual(['2026-10-01']);
    expect(result.days[0].trades[0].id).toBe('new');
    expect(archiveCalendar(rows,300,'2026-09').days[0].trades[0].id).toBe('old');
  });
  it('counts every trade while bounding previews to three and keeping currencies separate',()=>{
    const rows=Array.from({length:120},(_,n)=>({...trade(String(n),'2026-10-04T12:00:00Z',n%2?100:-50),currency:n%2?'EUR' as const:'USD' as const}));
    const result=archiveCalendar(rows,0,'2026-10');
    expect(result.days[0].total).toBe(120);expect(result.days[0].trades).toHaveLength(3);
    expect(result.days[0].trades[0].currency).toBe('USD');expect(result.days[0].trades[1].currency).toBe('EUR');
  });
  it('supports empty months and resolves an empty archive against the configured offset',()=>{
    expect(archiveCalendar([],300,undefined,'2026-09-30T22:00:00Z')).toEqual({month:'2026-10',days:[]});
    expect(archiveCalendar([trade('t','2026-10-02T00:00:00Z')],0,'2026-09')).toEqual({month:'2026-09',days:[]});
  });
});
