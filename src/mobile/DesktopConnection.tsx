import {useEffect,useState} from 'react';
import {connectDesktop,disconnectDesktop,savedPairing} from './connection';
export function DesktopConnection(){
 const [connected,setConnected]=useState(false),[code,setCode]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{void savedPairing().then(p=>setConnected(!!p));},[]);
 async function connect(){setBusy(true);setMessage('');try{await connectDesktop(code);setConnected(true);setCode('');setMessage('Қосылды. Шоттар мен сигналдарды ашуға болады.');}catch(e){setMessage(e instanceof Error?e.message:'Байланыс жоқ');}finally{setBusy(false);}}
 return <section className="card"><h2>Компьютерге қосылу</h2><p>Компьютер: Баптаулар → Телефонмен байланыс → Қосу кодын көрсету.</p><label>Құпия қосу коды<input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={code} onChange={e=>setCode(e.target.value)} placeholder="TM1.…"/></label><button className="primary" disabled={busy||!code} onClick={()=>void connect()}>{busy?'Тексерілуде…':'Тексеру және сақтау'}</button>{connected&&<button onClick={()=>void disconnectDesktop().then(()=>{setConnected(false);setMessage('Осы телефон ажыратылды.');}).catch(()=>setMessage('Ажырату аяқталмады.'))}>Телефонды ажырату</button>}<p>Компьютер мен TraderApp қосулы болуы керек. Қайта қосылған туннельге жаңа код енгізіледі. Телефонды ажырату демо-ботты тоқтатпайды.</p>{message&&<p role="status" className="notice">{message}</p>}</section>;
}
