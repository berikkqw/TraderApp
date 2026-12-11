import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { companionSkins, defaultPersonalization, type AssistantPersonalization } from '../../../shared/assistantPersonalization';
import { useAssistant } from '../../store/assistant';
import { Button, Input, Select } from '../../components/ui';
import { Character } from './Character';

export function PersonalizationForm({ voices, testVoice, stopVoice }: { voices: SpeechSynthesisVoice[]; testVoice: (text: string, preferences: AssistantPersonalization) => void; stopVoice: () => void }) {
  const { t } = useTranslation();
  const state = useAssistant(s => s.state), busy = useAssistant(s => s.busy);
  const [draft, setDraft] = useState(() => state?.settings.personalization ?? defaultPersonalization), [saved, setSaved] = useState(false);
  const update = (value: Partial<AssistantPersonalization>) => { setDraft(old => ({ ...old, ...value })); setSaved(false); };
  return <form className="space-y-4 border-b border-line p-4" onSubmit={async e => {
    e.preventDefault(); if (busy) return; useAssistant.setState({ busy: true, error: null });
    try { const r = await window.desktop.invoke('assistant:personalize', draft); if (r.ok) { useAssistant.setState({ state: r.value }); setDraft(r.value.settings.personalization); setSaved(true); stopVoice(); } else useAssistant.setState({ error: r.error }); }
    catch { useAssistant.setState({ error: 'FAILED' }); } finally { useAssistant.setState({ busy: false }); }
  }}>
    <h3 className="text-sm font-semibold">{t('companion.title')}</h3>
    <label className="block text-xs">{t('companion.name')}<Input className="mt-1 w-full" maxLength={32} value={draft.name} disabled={busy} placeholder={t('companion.fallback')} onChange={e => update({ name: e.target.value })}/></label>
    <fieldset disabled={busy}><legend className="mb-2 text-xs">{t('companion.skin')}</legend><div className="companion-skins">{companionSkins.map(skin => <button type="button" key={skin} aria-pressed={draft.skin === skin} className="companion-skin" onClick={() => update({ skin })}><span className="block h-20"><Character skin={skin}/></span><span>{t(`companion.skins.${skin}`)}</span></button>)}</div></fieldset>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.microphoneEnabled} disabled={busy} onChange={e => update({ microphoneEnabled: e.target.checked })}/>{t('localAI.microphone')}</label>
    <p className="text-xs leading-5 text-muted">{t('localAI.micHelp')}</p>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={draft.handsFreeConsent} disabled={busy} onChange={e=>update({handsFreeConsent:e.target.checked})}/>{t('automation.handsFree')}</label><p className="text-xs leading-5 text-muted">{t('localAI.privacy')}</p><p className="text-xs leading-5 text-muted">{t('automation.handsHelp')}</p>
    <label className="block text-xs">{t('localAI.speechProvider')}<Select aria-label={t('localAI.speechProvider')} className="mt-1 w-full" value={draft.speechProvider} disabled={busy} onChange={e=>update({speechProvider:e.target.value as AssistantPersonalization['speechProvider']})}><option value="local">{t('localAI.local')}</option><option value="openai">{t('localAI.cloud')}</option></Select></label>
    {draft.speechProvider==='local'&&<label className="block text-xs">{t('localAI.voiceModel')}<Select className="mt-1 w-full" value={draft.whisperModel} disabled={busy} onChange={e=>update({whisperModel:e.target.value as 'base'|'small'})}><option value="small">small</option><option value="base">base</option></Select></label>}
    <label className="block text-xs">{t('companion.recognition')}<Select aria-label={t('companion.recognition')} className="mt-1 w-full" value={draft.recognitionLanguage} disabled={busy} onChange={e => update({ recognitionLanguage: e.target.value as AssistantPersonalization['recognitionLanguage'] })}><option value="auto">{t('companion.auto')}</option><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option></Select></label>
    <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy} checked={draft.autoSpeak} onChange={e => update({ autoSpeak: e.target.checked })}/>{t('companion.autoSpeak')}</label>
    <label className="block text-xs">{t('companion.voice')}<Select aria-label={t('companion.voice')} className="mt-1 w-full" value={draft.voiceURI} disabled={busy} onChange={e => update({ voiceURI: e.target.value })}><option value="">{t('companion.automatic')}</option>{draft.voiceURI && !voices.some(v => v.voiceURI === draft.voiceURI) && <option value={draft.voiceURI}>{draft.voiceURI} — {t('companion.noVoice')}</option>}{voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} · {v.lang}</option>)}</Select></label>
    {(['rate','pitch','volume'] as const).map(key => <label key={key} className="block text-xs">{t(`companion.${key}`)} · {key === 'volume' ? `${Math.round(draft[key] * 100)}%` : `${draft[key].toFixed(1)}×`}<input className="mt-2 block w-full accent-current" type="range" min={key === 'volume' ? 0 : 0.5} max={key === 'volume' ? 1 : 2} step={0.1} value={draft[key]} disabled={busy} onChange={e => update({ [key]: Number(e.target.value) })}/></label>)}
    <p className="text-xs leading-5 text-muted">{t('companion.voiceHelp')}</p>
    <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={() => testVoice(t('companion.sample'), draft)}>{t('companion.test')}</Button><Button onClick={stopVoice}>{t('companion.stop')}</Button><Button disabled={busy} type="submit" variant="primary">{t(saved ? 'companion.saved' : 'companion.save')}</Button></div>
  </form>;
}
