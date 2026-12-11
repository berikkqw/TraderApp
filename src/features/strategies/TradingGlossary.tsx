import { useState } from 'react';
import type { Language } from '../../../shared/settings';
import { searchTradingTerms, type KnowledgeGroup } from '../../../shared/tradingKnowledge';
import { Input, Select } from '../../components/ui';

const labels={
  ru:{title:'Словарь трейдера',search:'Термин или слово…',all:'Все разделы',empty:'Ничего не найдено',note:'Учебный справочник. Наличие термина не означает автоматический детектор. Новостям нужны актуальные данные и источник.',risk:'Риск и сделки',structure:'Структура',ict:'SMC / ICT',levels:'Уровни',news:'Новости',indicators:'Индикаторы'},
  kk:{title:'Трейдер сөздігі',search:'Термин немесе сөз…',all:'Барлық бөлім',empty:'Табылмады',note:'Оқу анықтамалығы. Терминнің болуы автоматты детектор бар деген сөз емес. Жаңалыққа өзекті дерек пен дереккөз қажет.',risk:'Тәуекел және мәміле',structure:'Құрылым',ict:'SMC / ICT',levels:'Деңгейлер',news:'Жаңалықтар',indicators:'Индикаторлар'},
  en:{title:'Trading glossary',search:'Term or keyword…',all:'All sections',empty:'No results',note:'Educational reference. A listed term does not imply an automatic detector. News requires dated data and a source.',risk:'Risk and trades',structure:'Structure',ict:'SMC / ICT',levels:'Levels',news:'News',indicators:'Indicators'},
};
export function TradingGlossary({language}:{language:Language}) {
  const [query,setQuery]=useState(''),[group,setGroup]=useState('');const text=labels[language];
  const rows=searchTradingTerms(query).filter(row=>!group||row.group===group);
  return <details className="rounded-xl border border-line p-4" data-testid="trading-glossary">
    <summary className="cursor-pointer font-medium">{text.title}</summary>
    <p className="my-3 text-xs text-muted">{text.note}</p>
    <div className="flex flex-wrap gap-2"><Input aria-label={text.search} placeholder={text.search} value={query} onChange={e=>setQuery(e.target.value)}/><Select aria-label={text.all} value={group} onChange={e=>setGroup(e.target.value)}><option value="">{text.all}</option>{(['risk','structure','ict','levels','news','indicators'] as KnowledgeGroup[]).map(g=><option key={g} value={g}>{text[g]}</option>)}</Select></div>
    <div className="mt-3 max-h-96 overflow-auto space-y-2">{!rows.length&&<p role="status">{text.empty}</p>}{rows.map(row=><details key={row.term} className="rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm"><strong>{row.term}</strong><span className="ml-2 text-xs text-muted">{row.full}</span></summary><p className="mt-2 text-sm leading-6">{row.definition[language]}</p></details>)}</div>
  </details>;
}
