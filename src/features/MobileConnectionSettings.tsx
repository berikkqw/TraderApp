import {useEffect,useState} from 'react';
import {Button,Card} from '../components/ui';
import type {MobileBridgeStatus} from '../../shared/mobileBridge';
export function MobileConnectionSettings(){
 const [state,setState]=useState<MobileBridgeStatus|null>(null),[error,setError]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;const refresh=()=>void window.desktop.invoke('mobile:status',undefined).then(s=>{if(active)setState(s);}).catch(()=>{});refresh();const timer=setInterval(refresh,2000);return()=>{active=false;clearInterval(timer);};},[]);
 async function act(channel:'mobile:start'|'mobile:stop'){setBusy(true);setError('');try{setState(await window.desktop.invoke(channel,undefined));}catch{setError('Байланыс қосылмады. Қайта көріңіз.');}finally{setBusy(false);}}
 return <Card title="Телефонмен байланыс · Android" className="mt-6"><p className="my-3 text-sm text-muted">Шоттар, ICT + SMC H1 → M5 сигналдары және ортақ 20 USDT демо-бот. Компьютер мен TraderApp қосулы тұруы керек.</p>
 <p className="my-3 text-sm">{state?.phase==='ready'?'Қосылды · HTTPS':state?.phase==='starting'?'Қосылуда…':state?.phase==='error'?'Байланыс қатесі':'Өшірулі'}</p>
 {state?.phase==='ready'?<><Button onClick={()=>setShow(!show)}>{show?'Кодты жасыру':'Телефонды қосу кодын көрсету'}</Button>{show&&<label className="block my-3 text-sm">Құпия қосу коды<input readOnly aria-label="Телефонды қосу коды" value={state.pairing??''} onFocus={e=>e.target.select()} className="mt-2 w-full rounded border border-line bg-canvas p-3"/></label>}<Button onClick={()=>void act('mobile:stop')}>Байланысты тоқтату</Button></>:<Button disabled={busy||state?.phase==='starting'} onClick={()=>void act('mobile:start')}>Телефон байланысын қосу</Button>}
 <p className="my-3 text-xs text-muted">Android → Баптаулар → Компьютерге қосылу. Кодты басқа адамға бермеңіз: ол шоттарды көруге және демо-ботты басқаруға мүмкіндік береді. Тоқтату кодты жарамсыз етеді, бірақ демо-ботты тоқтатпайды. Қайта қосқанда жаңа код керек. Бұл уақытша туннель; тәулік бойғы сервер емес.</p>{(error||state?.error)&&<p role="alert">{error||state?.error}</p>}</Card>;
}
