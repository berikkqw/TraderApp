import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { drawingId, emojis, palette, toolDef, defaultStyle, type Dash, type Drawing, type Lang, type Style } from './model';
import { saveToolStyle, useDrawingStore } from './store';
import { ToolIcon } from './icons';
import { chartText, type TextKey } from './texts';
import { readImage } from './image';

function ColorInput({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) {
  return <label className="mt5-color" title={label}><span style={{ background: value }} /><input type="color" value={value} aria-label={label} onChange={e => onChange(e.target.value)} /></label>;
}
const Dashes = ({ value, onChange, t }: { value: Dash; onChange(v: Dash): void; t: (k: TextKey) => string }) => <div className="mt5-seg">{(['solid', 'dashed', 'dotted'] as const).map(d => <button key={d} type="button" aria-pressed={value === d} title={t(d)} aria-label={t(d)} onClick={() => onChange(d)}><svg width="26" height="10"><line x1="2" x2="24" y1="5" y2="5" stroke="currentColor" strokeWidth="2" strokeDasharray={d === 'solid' ? undefined : d === 'dashed' ? '6 4' : '1.500 4'} strokeLinecap="round" /></svg></button>)}</div>;

/** Small toolbar for the selected drawing. */
export function QuickBar({ symbol, drawing, lang, onSettings, onSelect }: { symbol: string; drawing: Drawing; lang: Lang; onSettings(): void; onSelect(id: string | null): void }) {
  const t = chartText(lang), change = useDrawingStore(s => s.change), fields = toolDef(drawing.tool)?.fields ?? '', s = drawing.style;
  const [colors, setColors] = useState(false);
  const patch = (style: Partial<Style>) => change(symbol, l => l.map(d => (d.id === drawing.id ? { ...d, style: { ...d.style, ...style } } : d)));
  const main = fields.includes('L') || fields === 'T' ? 'color' : 'fillColor';
  return <div className="mt5-quick" role="toolbar" aria-label={toolDef(drawing.tool)?.name[lang]}>
    <b>{toolDef(drawing.tool)?.name[lang]}</b>
    {/[LFT]/.test(fields) && <div className="mt5-pop-wrap"><button type="button" title={t('color')} aria-label={t('color')} aria-expanded={colors} onClick={() => setColors(v => !v)}><span className="mt5-swatch" style={{ background: s[main] }} /></button>
      {colors && <div className="mt5-palette">{palette.map(c => <button key={c} type="button" aria-label={c} style={{ background: c }} onClick={() => { patch(main === 'color' ? { color: c, ...(fields.includes('F') && s.fillColor === s.color ? { fillColor: c } : {}) } : { fillColor: c }); setColors(false); }} />)}</div>}</div>}
    {fields.includes('L') && <><select value={s.width} aria-label={t('width')} title={t('width')} onChange={e => patch({ width: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map(w => <option key={w} value={w}>{w}px</option>)}</select><Dashes value={s.dash} onChange={dash => patch({ dash })} t={t} /></>}
    <button type="button" title={t('settings')} aria-label={t('settings')} onClick={onSettings}><ToolIcon id="gear" size={18} /></button>
    <button type="button" title={t('clone')} aria-label={t('clone')} onClick={() => { const copy: Drawing = { ...drawing, id: drawingId(), points: drawing.points.map(p => ({ time: p.time, price: p.price * 1.0006 })), style: { ...s, levels: s.levels.map(l => ({ ...l })) }, locked: false }; delete copy.by; change(symbol, l => [...l, copy]); onSelect(copy.id); }}><ToolIcon id="copy" size={18} /></button>
    <button type="button" title={t(drawing.locked ? 'unlock' : 'lock')} aria-label={t(drawing.locked ? 'unlock' : 'lock')} aria-pressed={!!drawing.locked} onClick={() => change(symbol, l => l.map(d => (d.id === drawing.id ? { ...d, locked: !d.locked } : d)))}><ToolIcon id={drawing.locked ? 'lock' : 'unlock'} size={18} /></button>
    <button type="button" title={t('remove')} aria-label={t('remove')} onClick={() => { change(symbol, l => l.filter(d => d.id !== drawing.id)); onSelect(null); }}><ToolIcon id="trash" size={18} /></button>
  </div>;
}

const toLocal = (time: number) => { const d = new Date(time * 1000), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

/** Full settings of one drawing: look, levels, text and exact coordinates. Changes show at once. */
export function SettingsDialog({ symbol, drawing, lang, precision, onClose }: { symbol: string; drawing: Drawing; lang: Lang; precision: number; onClose(): void }) {
  const t = chartText(lang), change = useDrawingStore(s => s.change), def = toolDef(drawing.tool)!, f = def.fields, s = drawing.style, has = (c: string) => f.includes(c);
  const first = useRef(true), [note, setNote] = useState(''), box = useRef<HTMLDivElement>(null);
  const update = (next: (d: Drawing) => Drawing) => { change(symbol, l => l.map(d => (d.id === drawing.id ? next(d) : d)), first.current); first.current = false; };
  const patch = (style: Partial<Style>) => update(d => ({ ...d, style: { ...d.style, ...style } }));
  const tabs = [...(/[LFXSPRDIE]/.test(f) ? ['style'] : []), ...(has('V') ? ['levels'] : []), ...(has('T') ? ['text'] : []), 'points'] as TextKey[];
  const [tab, setTab] = useState<TextKey>(has('T') && !s.text && !has('X') && !/^(rect|circle|ellipse|arrow)/.test(drawing.tool) ? 'text' : tabs[0]!);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; window.addEventListener('keydown', key, true); return () => window.removeEventListener('keydown', key, true); }, [onClose]);
  const check = (key: 'fill' | 'extendL' | 'extendR' | 'labels' | 'reverse' | 'bold', label: TextKey) => <label className="mt5-check"><input type="checkbox" checked={s[key]} onChange={e => patch({ [key]: e.target.checked })} />{t(label)}</label>;
  const number = (key: 'account' | 'risk' | 'rows' | 'deviation' | 'fontSize', min: number, max: number, step: number) => <label className="mt5-field"><span>{t(key)}</span><NumberInput value={s[key]} min={min} max={max} step={step} onChange={v => patch({ [key]: v })} /></label>;
  const pointName = (i: number) => (/^(long|short)$/.test(drawing.tool) ? t((['entry', 'target', 'stop'] as const)[i]!) : `#${i + 1}`);

  return createPortal(<div className="mt5-modal" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} className="mt5-dialog" role="dialog" aria-modal="true" aria-label={def.name[lang]} data-testid="drawing-settings">
      <header><ToolIcon id={def.id} /><strong>{def.name[lang]}</strong><button type="button" aria-label={t('close')} onClick={onClose}>×</button></header>
      <nav role="tablist">{tabs.map(k => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{t(k)}</button>)}</nav>
      <div className="mt5-dialog-body">
        {tab === 'style' && <>
          {has('L') && <div className="mt5-field"><span>{t('color')}</span><div className="mt5-inline"><ColorInput value={s.color} label={t('color')} onChange={color => patch({ color })} /><select value={s.width} aria-label={t('width')} onChange={e => patch({ width: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map(w => <option key={w} value={w}>{w}px</option>)}</select><Dashes value={s.dash} onChange={dash => patch({ dash })} t={t} /></div></div>}
          {has('F') && <div className="mt5-field">{check('fill', 'fill')}<div className="mt5-inline"><ColorInput value={s.fillColor} label={t('fill')} onChange={fillColor => patch({ fillColor })} /><input type="range" min={0} max={100} value={Math.round(s.fillOpacity * 100)} aria-label={t('opacity')} onChange={e => patch({ fillOpacity: Number(e.target.value) / 100 })} /><small>{Math.round(s.fillOpacity * 100)}%</small></div></div>}
          {has('X') && <div className="mt5-field"><div className="mt5-inline">{check('extendL', 'extendL')}{check('extendR', 'extendR')}</div></div>}
          {has('S') && <div className="mt5-field">{check('labels', 'labels')}</div>}
          {/^(fib|fibExt|fibSpiral)$/.test(drawing.tool) && <div className="mt5-field">{check('reverse', 'reverse')}</div>}
          {has('P') && <>{number('account', 1, 1e9, 100)}{number('risk', 0.01, 100, 0.25)}<label className="mt5-field"><span>{t('opacity')}</span><input type="range" min={0} max={60} value={Math.round(s.fillOpacity * 100)} onChange={e => patch({ fillOpacity: Number(e.target.value) / 100 })} /></label></>}
          {has('R') && number('rows', 4, 200, 1)}{has('D') && number('deviation', 0, 10, 0.5)}
          {has('E') && <><div className="mt5-emoji-grid">{emojis.map(e => <button key={e} type="button" aria-pressed={s.text === e} onClick={() => patch({ text: e })}>{e}</button>)}</div>{number('fontSize', 8, 96, 2)}</>}
          {has('I') && <div className="mt5-field"><button type="button" onClick={() => void readImage().then(v => { if (v) patch({ image: v.src }); }).catch(() => setNote(t('imageError')))}>{t('chooseImage')}</button></div>}
        </>}
        {tab === 'levels' && <div className="mt5-levels">{s.levels.map((l, i) => { const set = (p: Partial<typeof l>) => patch({ levels: s.levels.map((v, j) => (j === i ? { ...v, ...p } : v)) }); return <div key={i}><input type="checkbox" checked={l.on} aria-label={String(l.v)} onChange={e => set({ on: e.target.checked })} /><NumberInput value={l.v} min={-100} max={1000} step={0.001} onChange={v => set({ v })} /><ColorInput value={l.color} label={t('color')} onChange={color => set({ color })} /><button type="button" aria-label={t('remove')} onClick={() => patch({ levels: s.levels.filter((_, j) => j !== i) })} disabled={s.levels.length < 2}>×</button></div>; })}
          <button type="button" disabled={s.levels.length >= 24} onClick={() => patch({ levels: [...s.levels, { v: 0.5, color: s.color, on: true }] })}>+ {t('addLevel')}</button></div>}
        {tab === 'text' && <><textarea autoFocus rows={drawing.tool === 'table' ? 7 : 4} maxLength={2000} value={s.text} aria-label={t('text')} placeholder={drawing.tool === 'table' ? 'A | B\n1 | 2' : ''} onChange={e => patch({ text: e.target.value })} />{drawing.tool === 'table' && <small>{t('tableHint')}</small>}
          <div className="mt5-field"><span>{t('color')}</span><div className="mt5-inline"><ColorInput value={s.color} label={t('color')} onChange={color => patch({ color })} />{check('bold', 'bold')}</div></div>{number('fontSize', 8, 96, 1)}</>}
        {tab === 'points' && <div className="mt5-points">{drawing.points.slice(0, 40).map((p, i) => { const set = (v: Partial<typeof p>) => update(d => ({ ...d, points: d.points.map((q, j) => (j === i ? { ...q, ...v } : q)) })); return <div key={i}><b>{pointName(i)}</b><NumberInput label={t('price')} value={Number(p.price.toFixed(precision))} min={-1e9} max={1e9} step={10 ** -precision} onChange={price => set({ price })} /><input type="datetime-local" aria-label={t('time')} value={toLocal(p.time)} onChange={e => { const v = new Date(e.target.value).getTime() / 1000; if (Number.isFinite(v)) set({ time: Math.round(v) }); }} /></div>; })}</div>}
      </div>
      <footer><button type="button" onClick={() => { saveToolStyle(drawing.tool, s); setNote(t('saved')); }}>{t('saveDefault')}</button><button type="button" onClick={() => { saveToolStyle(drawing.tool, null); const d = defaultStyle(drawing.tool); patch({ ...d, text: s.text, image: s.image }); setNote(''); }}>{t('resetDefault')}</button><em role="status">{note}</em><button type="button" className="is-main" onClick={onClose}>{t('close')}</button></footer>
    </div>
  </div>, document.body);
}

/** Keeps what the user is typing until it is a valid number. */
function NumberInput({ value, onChange, min, max, step, label }: { value: number; onChange(v: number): void; min: number; max: number; step: number; label?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input type="number" value={draft ?? value} min={min} max={max} step={step} aria-label={label} onChange={e => { setDraft(e.target.value); const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v) && v >= min && v <= max) onChange(v); }} onBlur={() => setDraft(null)} />;
}
