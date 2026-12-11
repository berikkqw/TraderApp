import { Button, Skeleton, SegmentedControl } from '../../components/ui';
import { LayoutGrid, List } from 'lucide-react';
import { TradeGallery } from './TradeGallery';
import { TradeCalendar } from './TradeCalendar';
import { galleryText } from './galleryText';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { emptyArchiveFilters, type ArchiveError, type ArchiveQuery, type ArchiveSnapshot } from '../../../shared/archive';
import { ArchiveFilters } from './ArchiveFilters';
import { ArchiveTable } from './ArchiveTable';
import { ArchiveSummary, ArchiveAnalytics } from './ArchiveAnalytics';
import { ArchiveDetail } from './ArchiveDetail';
import { ArchiveErrorNotice, secondaryClass, useArchiveAction, utcLabel } from './common';
import { useNavigationStore } from '../../store/navigation';

const initialQuery: ArchiveQuery = { filters: { ...emptyArchiveFilters }, sortBy: 'date', sortDirection: 'desc', page: 1, pageSize: 25, trendPeriod: 'week' };
export function ArchivePage() {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState<ArchiveQuery>(initialQuery); const [snapshot, setSnapshot] = useState<ArchiveSnapshot | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState<ArchiveError | null>(null);
  const [tab, setTab] = useState<'trades' | 'analytics'>('trades'); const [selected, setSelected] = useState<string | null>(null);
  const [view,setView]=useState<'gallery'|'list'>(()=>{try{return localStorage.getItem('archive.tradeView')==='list'?'list':'gallery';}catch{return 'gallery';}});
  const [photoReview,setPhotoReview]=useState(false);
  const labels=galleryText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  function chooseView(next:'gallery'|'list'){setView(next);try{localStorage.setItem('archive.tradeView',next);}catch{/* Session preference. */}}
  function openTrade(id:string,photo=false){setPhotoReview(photo);setSelected(id);}
  const [exported, setExported] = useState<number | null>(null); const action = useArchiveAction(); const sequence = useRef(0);
  const language = i18n.language;
  const target = useNavigationStore(state => state.target);
  useEffect(() => {
    if (target?.page === 'archive') { setPhotoReview(Boolean(target.review)); setSelected(target.tradeId); useNavigationStore.getState().consume(); }
  }, [target]);
  const load = useCallback(async () => {
    const current = ++sequence.current; setLoading(true); setError(null);
    try {
      const result = await window.desktop.invoke('archive:list', query);
      if (current !== sequence.current) return;
      if (result.ok) setSnapshot(result.value); else setError(result.error);
    } catch { if (current === sequence.current) setError('ARCHIVE_FAILED'); }
    finally { if (current === sequence.current) setLoading(false); }
  }, [query, language]);
  useEffect(() => { void load(); return () => { sequence.current++; }; }, [load]);
  function changeQuery(value: ArchiveQuery) { setQuery(value); setExported(null); action.setError(null); }
  async function exportCsv() { setExported(null); const result = await action.run('archive:export', query); if (result?.ok && !result.value.cancelled) setExported(result.value.exported); }
  const busy = loading || action.busy;
  return <div className="mt-7 space-y-6" data-testid="archive-page">
    <div className="flex flex-wrap items-center justify-between gap-4"><div className="prism-segmented" role="tablist" aria-label={t('navigation.archive')}>{(['trades', 'analytics'] as const).map(item => <Button variant="ghost" type="button" role="tab" id={`archive-tab-${item}`} aria-selected={tab === item} aria-controls="archive-panel" tabIndex={tab === item ? 0 : -1} key={item} data-testid={`archive-tab-${item}`} onClick={() => setTab(item)} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const next = item === 'trades' ? 'analytics' : 'trades'; setTab(next); document.getElementById(`archive-tab-${next}`)?.focus(); } }} className={`prism-segment !border-transparent px-4 py-2.5 text-sm ${tab === item ? '!bg-accent !text-accent-contrast' : 'text-muted'}`}>{t(`archive.${item}Tab`)}</Button>)}</div><div className="flex gap-2"><Button type="button" disabled={busy} onClick={() => void load()} className={secondaryClass}>{t('archive.refresh')}</Button><Button type="button" data-testid="archive-export" disabled={busy || !snapshot?.total} onClick={() => void exportCsv()} className={secondaryClass}>{t(action.busy ? 'archive.exporting' : 'archive.export')}</Button></div></div>
    <p className="text-xs leading-5 text-muted">{t('archive.exportHint')}</p>{exported !== null && <p role="status" className="text-sm text-accent">{t('archive.exported', { count: exported })}</p>}<ArchiveErrorNotice error={action.error ?? error} />
    {loading && <div role="status" className="space-y-3"><span className="sr-only">{t('archive.loading')}</span><Skeleton className="!h-5 !w-44" /><Skeleton className="!h-24" /></div>}{error && <Button type="button" disabled={loading} onClick={() => void load()} className={secondaryClass}>{t('archive.retry')}</Button>}
    {snapshot && <>
      <ArchiveFilters key={JSON.stringify(query.filters)} compact={tab==='trades'&&view==='gallery'} value={query.filters} options={snapshot.options} offset={snapshot.sessions.utcOffsetMinutes} busy={busy} onApply={filters => changeQuery({ ...query, filters, page: 1 })} />
      <p className="text-xs leading-5 text-muted">{t('archive.filterScope')} · {utcLabel(snapshot.sessions.utcOffsetMinutes)}</p>
      {!error && <>{(view==='list'||tab==='analytics')&&<div aria-busy={loading} className={loading ? 'opacity-50' : ''}><ArchiveSummary performance={snapshot.performance} /></div>}
      <div id="archive-panel" role="tabpanel" aria-labelledby={`archive-tab-${tab}`} aria-busy={loading} className={loading ? 'pointer-events-none opacity-50' : ''}>{tab === 'trades' ? <>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><SegmentedControl<'gallery'|'list'> value={view} onChange={chooseView} options={[{value:'gallery',label:<><LayoutGrid size={14}/>{labels.gallery}</>},{value:'list',label:<><List size={14}/>{labels.list}</>}]}/><span className="text-xs text-muted">{t('archive.totalRows',{count:snapshot.total})}</span></div>
        {view==='list'?<ArchiveTable snapshot={snapshot} query={query} busy={busy} onQuery={changeQuery} onOpen={openTrade}/>:<>
          <TradeGallery trades={snapshot.trades} offset={snapshot.sessions.utcOffsetMinutes} onOpen={openTrade} onPhoto={id=>openTrade(id,true)}/>
          {!snapshot.total&&<p className="py-10 text-center text-sm text-muted">{labels.empty}</p>}
          {snapshot.total>query.pageSize&&<div className="mt-5 flex items-center justify-end gap-3 text-xs"><Button disabled={busy||snapshot.page<=1} data-testid="gallery-previous" onClick={()=>changeQuery({...query,page:snapshot.page-1})}>{t('archive.previous')}</Button><span>{t('archive.page',{page:snapshot.page,pages:Math.ceil(snapshot.total/query.pageSize)})}</span><Button disabled={busy||snapshot.page*query.pageSize>=snapshot.total} data-testid="gallery-next" onClick={()=>changeQuery({...query,page:snapshot.page+1})}>{t('archive.next')}</Button></div>}
          {snapshot.calendar&&<TradeCalendar calendar={snapshot.calendar} busy={busy} onMonth={calendarMonth=>changeQuery({...query,calendarMonth})} onOpen={openTrade} onDay={date=>changeQuery({...query,page:1,filters:{...query.filters,dateFrom:date,dateTo:date}})}/>}
        </>}
      </> : <ArchiveAnalytics snapshot={snapshot} period={query.trendPeriod} busy={busy} onPeriod={trendPeriod => changeQuery({ ...query, trendPeriod })} />}</div></>}
      {selected && <ArchiveDetail key={selected} id={selected} initialReview={photoReview} mistakes={snapshot.options.mistakes} offset={snapshot.sessions.utcOffsetMinutes} onClose={() => {setSelected(null);setPhotoReview(false);}} onChanged={load} />}
    </>}
  </div>;
}
