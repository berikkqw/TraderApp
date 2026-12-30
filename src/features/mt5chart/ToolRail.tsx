import { useEffect, useRef, useState, type PointerEvent as RPointer, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { emojis, toolDef, toolGroups, type Lang, type Mode, type ToolId } from './model';
import { useDrawingStore } from './store';
import { ToolIcon } from './icons';
import { chartText } from './texts';
import { guideText } from './guideTexts';

/** The few tools an ordinary analysis needs, each with its name written under the icon. */
const few: [ToolId, Record<Lang, string>][] = [
  ['trend', { kk: 'Тренд', ru: 'Тренд', en: 'Trend' }], ['hray', { kk: 'Деңгей', ru: 'Уровень', en: 'Level' }], ['rect', { kk: 'Аймақ', ru: 'Зона', en: 'Zone' }], ['fib', { kk: 'Фибо', ru: 'Фибо', en: 'Fib' }],
  ['long', { kk: 'Лонг', ru: 'Лонг', en: 'Long' }], ['short', { kk: 'Шорт', ru: 'Шорт', en: 'Short' }], ['brush', { kk: 'Қылқалам', ru: 'Кисть', en: 'Brush' }], ['text', { kk: 'Мәтін', ru: 'Текст', en: 'Text' }],
];
const short = { cursor: { kk: 'Курсор', ru: 'Курсор', en: 'Cursor' }, measure: { kk: 'Өлшеу', ru: 'Линейка', en: 'Measure' }, magnet: { kk: 'Магнит', ru: 'Магнит', en: 'Magnet' }, more: { kk: 'Барлығы', ru: 'Все', en: 'All' }, less: { kk: 'Азайту', ru: 'Меньше', en: 'Fewer' } } as const;

const remembered = new Map<string, ToolId>(toolGroups.map(g => [g.id, g.sections[0]!.tools[0]!.id]));
interface Props { lang: Lang; mode: Mode; disabled: boolean; onMode(mode: Mode): void; emoji: string; onEmoji(value: string): void; onImage(): void; all: boolean; onAll(value: boolean): void }

/** Left toolbar: one button per group with a flyout, then ruler, zoom, magnet, locks and undo. */
export function ToolRail({ lang, mode, disabled, onMode, emoji, onEmoji, onImage, all, onAll }: Props) {
  const t = chartText(lang);
  const [open, setOpen] = useState<{ id: string; x: number; y: number } | null>(null);
  const fly = useRef<HTMLDivElement>(null);
  const store = useDrawingStore();
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !fly.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[data-flyout]')) setOpen(null); };
    window.addEventListener('pointerdown', close); window.addEventListener('keydown', close);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  function pick(id: ToolId) { const group = toolDef(id)?.group; if (group) remembered.set(group, id); setOpen(null); if (id === 'image') onImage(); else onMode(id); }
  const button = (id: string, label: string, onClick: () => void, o: { on?: boolean; off?: boolean; icon?: string } = {}) =>
    <button key={id} type="button" className="mt5-tool" title={label} aria-label={label} aria-pressed={o.on} disabled={o.off ?? disabled} onClick={onClick}><ToolIcon id={o.icon ?? id} /></button>;
  const group = toolGroups.find(g => g.id === open?.id);

  if (!all) {
    const item = (id: string, name: string, title: string, on: boolean, onClick: () => void, free = false) => <button key={id} type="button" className="mt5-named" title={title} aria-pressed={on} disabled={!free && disabled} onClick={onClick}><ToolIcon id={id} /><span>{name}</span></button>;
    return <div className="mt5-rail" role="toolbar" aria-orientation="vertical">
      {item('cursor', short.cursor[lang], t('cursor'), mode === 'cursor', () => onMode('cursor'))}
      {few.map(([id, name]) => item(id, name[lang], toolDef(id)!.name[lang], mode === id, () => onMode(mode === id ? 'cursor' : id)))}
      <hr />
      {item('measure', short.measure[lang], t('measure'), mode === 'measure', () => onMode(mode === 'measure' ? 'cursor' : 'measure'))}
      {item('magnet', short.magnet[lang], t('magnet'), store.magnet, () => store.toggle('magnet'))}
      <hr />
      <button type="button" className="mt5-named" title={guideText(lang)('allTools')} onClick={() => onAll(true)}><b aria-hidden="true">···</b><span>{short.more[lang]}</span></button>
    </div>;
  }
  return <div className="mt5-rail" role="toolbar" aria-orientation="vertical">
    {button('cursor', t('cursor'), () => onMode('cursor'), { on: mode === 'cursor' })}
    {toolGroups.map(g => {
      const current = remembered.get(g.id)!, name = toolDef(current)!.name[lang];
      return <div key={g.id} className="mt5-tool-split">
        <button type="button" className="mt5-tool" title={name} aria-label={name} aria-pressed={toolDef(mode)?.group === g.id} disabled={disabled} onClick={() => pick(current)}>{g.id === 'emoji' ? <span className="mt5-emoji">{emoji}</span> : <ToolIcon id={current} />}</button>
        <button type="button" className="mt5-more" data-flyout aria-label={g.sections.map(s => s.name[lang]).join(', ')} aria-expanded={open?.id === g.id} disabled={disabled}
          onClick={e => { const r = e.currentTarget.parentElement!.getBoundingClientRect(); setOpen(open?.id === g.id ? null : { id: g.id, x: r.right + 8, y: r.top }); }}>›</button>
      </div>;
    })}
    <hr />
    {button('measure', t('measure'), () => onMode('measure'), { on: mode === 'measure' })}
    {button('zoom', t('zoom'), () => onMode('zoom'), { on: mode === 'zoom' })}
    <hr />
    {button('magnet', t('magnet'), () => store.toggle('magnet'), { on: store.magnet })}
    {button('keep', t('keep'), () => store.toggle('keep'), { on: store.keep })}
    {button('lock', t(store.locked ? 'unlockAll' : 'lockAll'), () => store.toggle('locked'), { on: store.locked, icon: store.locked ? 'lock' : 'unlock' })}
    {button('eye', t(store.hidden ? 'showAll' : 'hideAll'), () => store.toggle('hidden'), { on: store.hidden, icon: store.hidden ? 'eyeOff' : 'eye' })}
    <hr />
    <button type="button" className="mt5-tool mt5-less" title={guideText(lang)('fewTools')} aria-label={guideText(lang)('fewTools')} onClick={() => onAll(false)}>«</button>
    {open && group && createPortal(<Flyout refEl={fly} at={open}>
      {group.id === 'emoji' ? <div className="mt5-emoji-grid">{emojis.map(e => <button key={e} type="button" onClick={() => { onEmoji(e); pick('emoji'); }}>{e}</button>)}</div>
        : group.sections.map(s => <section key={s.id}><h4>{s.name[lang]}</h4>{s.tools.map(tool => <div key={tool.id} className="mt5-row" data-on={mode === tool.id || undefined}>
          <button type="button" onClick={() => pick(tool.id)}><ToolIcon id={tool.id} /><span>{tool.name[lang]}</span>{tool.hot && <kbd>{tool.hot.replace(/\+/g, ' + ')}</kbd>}</button>
          <button type="button" className="mt5-star" aria-pressed={store.favourites.includes(tool.id)} aria-label={t(store.favourites.includes(tool.id) ? 'unstar' : 'star')} title={t(store.favourites.includes(tool.id) ? 'unstar' : 'star')} onClick={() => store.star(tool.id)}><ToolIcon id="star" size={16} /></button>
        </div>)}</section>)}
    </Flyout>, document.body)}
  </div>;
}

/** Undo, redo and delete everything on this symbol. */
export function HistoryButtons({ symbol, lang }: { symbol: string; lang: Lang }) {
  const t = chartText(lang), store = useDrawingStore(), book = store.books[symbol], count = book?.list.length ?? 0;
  const [asking, setAsking] = useState(false);
  const button = (id: string, label: string, off: boolean, onClick: () => void) => <button type="button" className="mt5-tool" title={label} aria-label={label} disabled={off} onClick={onClick}><ToolIcon id={id} size={18} /></button>;
  return <div className="mt5-history">
    {button('undo', t('undo'), !book?.past.length, () => store.undo(symbol))}
    {button('redo', t('redo'), !book?.future.length, () => store.redo(symbol))}
    {button('trash', t('removeAll'), !count, () => setAsking(true))}
    {asking && createPortal(<div className="mt5-modal" role="dialog" aria-modal="true" onPointerDown={e => { if (e.target === e.currentTarget) setAsking(false); }}><div className="mt5-ask"><p>{t('removeConfirm', { n: count })}</p><div><button type="button" onClick={() => setAsking(false)}>{t('no')}</button><button type="button" className="is-danger" autoFocus onClick={() => { store.change(symbol, () => []); setAsking(false); }}>{t('yes')}</button></div></div></div>, document.body)}
  </div>;
}

function Flyout({ at, refEl, children }: { at: { x: number; y: number }; refEl: React.RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const [top, setTop] = useState(at.y);
  useEffect(() => { const h = refEl.current?.offsetHeight ?? 0; setTop(Math.max(8, Math.min(at.y, window.innerHeight - h - 8))); }, [at, refEl]);
  return <div ref={refEl} className="mt5-flyout" style={{ left: at.x, top }}>{children}</div>;
}

/** Floating bar with the starred tools; can be dragged anywhere in the window. */
export function FavouriteBar({ lang, mode, disabled, onMode, onImage }: Pick<Props, 'lang' | 'mode' | 'disabled' | 'onMode' | 'onImage'>) {
  const t = chartText(lang), { favourites, barPos, moveBar } = useDrawingStore();
  const bar = useRef<HTMLDivElement>(null), drag = useRef<{ dx: number; dy: number } | null>(null), [pos, setPos] = useState(barPos);
  const fit = (x: number, y: number) => ({ x: Math.max(4, Math.min(x, window.innerWidth - (bar.current?.offsetWidth ?? 200) - 4)), y: Math.max(4, Math.min(y, window.innerHeight - (bar.current?.offsetHeight ?? 40) - 4)) });
  useEffect(() => { const resize = () => setPos(p => p && fit(p.x, p.y)); resize(); window.addEventListener('resize', resize); return () => window.removeEventListener('resize', resize); }, [favourites.length]);
  if (!favourites.length) return null;
  const start = (e: RPointer<HTMLSpanElement>) => { const r = bar.current!.getBoundingClientRect(); drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }; e.currentTarget.setPointerCapture(e.pointerId); };
  return createPortal(<div ref={bar} className="mt5-favbar" data-free={pos ? true : undefined} role="toolbar" aria-label={t('favourites')} style={pos ? { left: pos.x, top: pos.y } : undefined}>
    <span className="mt5-grip" title={t('dragBar')} onPointerDown={start} onPointerMove={e => { if (drag.current) setPos(fit(e.clientX - drag.current.dx, e.clientY - drag.current.dy)); }} onPointerUp={() => { if (drag.current) { drag.current = null; moveBar(pos); } }} onDoubleClick={() => { setPos(null); moveBar(null); }}><i /><i /><i /><i /><i /><i /></span>
    {favourites.map(id => <button key={id} type="button" className="mt5-tool" title={toolDef(id)!.name[lang]} aria-label={toolDef(id)!.name[lang]} aria-pressed={mode === id} disabled={disabled} onClick={() => (id === 'image' ? onImage() : onMode(mode === id ? 'cursor' : id))}><ToolIcon id={id} /></button>)}
  </div>, document.body);
}
