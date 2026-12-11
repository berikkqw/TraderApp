import { BarChart3, CalendarDays, NotebookPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/app';

export function JournalNavigation() {
  const {t}=useTranslation(),page=useAppStore(s=>s.page),setPage=useAppStore(s=>s.setPage);
  return <div className="journal-navigation" role="group" aria-label="Trading journal">
    {([{page:'dashboard',Icon:BarChart3},{page:'journal',Icon:NotebookPen},{page:'calendar',Icon:CalendarDays}] as const).map(item=><button key={item.page} type="button" aria-pressed={page===item.page} onClick={()=>setPage(item.page)}><item.Icon size={15}/>{t(`navigation.${item.page}`)}</button>)}
  </div>;
}
