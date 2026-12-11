import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import type { MistakeDefinition } from '../../../shared/archive';
import type { EntryWarning } from '../../domain/tradeEntryWarnings';
export function TradeReminders({warnings=[]}: {warnings?: EntryWarning[]}) {
  const {t,i18n}=useTranslation();const [mistakes,setMistakes]=useState<MistakeDefinition[]>([]);const [failed,setFailed]=useState(false);
  useEffect(()=>{let active=true;void window.desktop.invoke('mistakes:list',undefined).then(r=>{if(active){if(r.ok)setMistakes(r.value.filter(m=>!m.retiredAt).sort((a,b)=>b.usageCount-a.usageCount));else setFailed(true);}}).catch(()=>{if(active)setFailed(true);});return()=>{active=false;};},[]);
  return <aside className="rounded-2xl border border-warning/30 bg-warning/5 p-4" data-testid="trade-reminders"><h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldAlert size={17}/>{t('entryUpdate.beforeTrade')}</h3>
    {warnings.length>0&&<ul className="mt-3 space-y-2 text-xs text-warning" role="status">{warnings.map(w=><li key={w}>{t(`entryUpdate.warnings.${w}`)}</li>)}</ul>}
    <p className="mt-2 text-[11px] text-muted">{t('entryUpdate.reminderHint')}</p>
    <div className="mt-3 flex flex-wrap gap-2">{(mistakes.length?mistakes:[...['moved_sl','entered_early','revenge_trade','ignored_plan','oversized_lot','fomo'].map(code=>({id:code,code,nameRu:'',nameKk:'',usageCount:0}))]).map(m=><span key={m.id} className="rounded-xl border border-line bg-panel px-3 py-2 text-xs">{t(`entryUpdate.mistakes.${m.code}`,{defaultValue:i18n.language==='kk'?m.nameKk:m.nameRu})}{m.usageCount>0&&<span className="ml-2 text-muted">×{m.usageCount}</span>}</span>)}</div>
    {failed&&<p className="mt-2 text-xs text-warning">{t('entryUpdate.remindersUnavailable')}</p>}
  </aside>;
}
