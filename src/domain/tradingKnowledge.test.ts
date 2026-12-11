import { describe,it,expect } from 'vitest';
import { tradingKnowledge, searchTradingTerms, referenceTerms } from '../../shared/tradingKnowledge';
import { assistantEducation } from '../../shared/assistantEducation';
import { boundedAssistantContext } from '../../electron/assistant-context';

describe('trading reference coverage and retrieval',()=>{
  const requested='TP SL RR BE PNL DD PIP LOT BOS CHoCH MSS HH HL LH LL SMC ICT OB FVG IFVG POI HTF LTF BSL SSL EQH EQL S&R S&D PDH PDL DOL EQ OTE NFP CPI FOMC PCE GDP PMI ATR EMA'.split(' ');
  it.each(requested)('includes %s with full expansion and three definitions',term=>{
    const row=tradingKnowledge.find(t=>t.term===term);expect(row).toBeDefined();
    expect(row!.full.length).toBeGreaterThan(3);
    for(const lang of ['ru','kk','en'] as const)expect(row!.definition[lang].length).toBeGreaterThan(20);
  });
  it('has unique terms and searchable localized explanations',()=>{
    expect(new Set(tradingKnowledge.map(t=>t.term)).size).toBe(tradingKnowledge.length);
    expect(searchTradingTerms('құбылмалылық').some(t=>t.term==='ATR')).toBe(true);
    expect(searchTradingTerms('drawdown').map(t=>t.term)).toContain('DD');
  });
  it('matches abbreviations exactly and preserves ICT 2 course selection',()=>{
    expect(referenceTerms('order market','en')).toEqual([]);
    expect(referenceTerms('CHoCH and S&R','en').map(t=>t.term)).toEqual(['CHoCH','S&R']);
    expect(assistantEducation('ICT2 IFVG','kk').lessons[0].id).toBe('ict2');
  });
  it('places the requested term inside the local model reference budget',()=>{
    for(const term of requested) {
      const reference=JSON.parse(boundedAssistantContext(assistantEducation(term,'kk'),2600));
      expect(reference.glossary.some((row:{term:string})=>row.term===term)).toBe(true);
    }
  });
  it('labels economic terms as needing external data, never as observed releases',()=>{
    for(const row of referenceTerms('NFP CPI FOMC PCE GDP PMI','en'))expect(row.kind).toBe('needs dated external release data');
  });
});
