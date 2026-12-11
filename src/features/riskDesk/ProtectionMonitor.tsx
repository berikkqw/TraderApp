import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { useRiskDesk } from '../../store/riskDesk';
import { useAppStore } from '../../store/app';
import { SignalAudio } from '../analysis/signalAudio';
import { riskDeskText } from '../../i18n/riskDesk';
export function ProtectionMonitor(){
  const {i18n}=useTranslation(),t=riskDeskText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const {data,refresh}=useRiskDesk(),audio=useRef(new SignalAudio()),[failed,setFailed]=useState(false);
  useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),15000);const unlock=()=>void audio.current.unlock().catch(()=>{});window.addEventListener('pointerdown',unlock);return()=>{clearInterval(timer);window.removeEventListener('pointerdown',unlock);audio.current.dispose();};},[refresh]);
  useEffect(()=>{if(!data)return;for(const a of data.accounts.filter(a=>a.rule.enabled&&a.latched)){
    const key=`protection-warning:${data.gate.day}:${a.id}`;
    try{if(localStorage.getItem(key)||localStorage.getItem('protection.sound')==='false')continue;
      void audio.current.play(.5,false,'zone').then(()=>{localStorage.setItem(key,'1');setFailed(false);}).catch(()=>setFailed(true));
    }catch{/* Visible banner remains. */}
  }},[data]);
  if(!data?.gate.blocked)return null;
  return <div role="alert" data-testid="protection-banner" className="mx-5 mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/30 bg-panel p-3 text-xs text-warning"><ShieldAlert size={17}/><span>{t.blocked}</span><button className="underline" onClick={()=>useAppStore.getState().setPage('riskDesk')}>{t.openDesk}</button>{failed&&<span>{t.soundError}</span>}</div>;
}
