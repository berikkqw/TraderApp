import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Hover, keyboard focus and click expose the same help without moving content. */
export function InfoNote({ children, label, className = '' }: { children: ReactNode; label?: string; className?: string }) {
  const { t } = useTranslation();
  const id = useId(), trigger = useRef<HTMLButtonElement>(null), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [position,setPosition] = useState<{left:number;top:number;above:boolean}|null>(null);
  function show() {
    clearTimeout(timer.current);
    const rect=trigger.current?.getBoundingClientRect(); if(!rect)return;
    setPosition({left:Math.max(12,Math.min(rect.left,window.innerWidth-352)),top:rect.bottom+8,above:rect.bottom>window.innerHeight*.6});
  }
  function leave() { timer.current=setTimeout(()=>setPosition(null),150); }
  useEffect(()=>{
    const close=()=>setPosition(null);
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')close();};
    window.addEventListener('keydown',escape);window.addEventListener('resize',close);
    return()=>{clearTimeout(timer.current);window.removeEventListener('keydown',escape);window.removeEventListener('resize',close);};
  },[]);
  return <span className={`compact-info ${className}`}>
    <button ref={trigger} type="button" aria-label={label??t('markets.info')} aria-describedby={position?id:undefined}
      onMouseEnter={show} onMouseLeave={leave} onFocus={show} onBlur={leave} onClick={()=>position?setPosition(null):show()}><Info size={14}/></button>
    {position&&createPortal(<div id={id} role="tooltip" className="info-flyout" onMouseEnter={()=>clearTimeout(timer.current)} onMouseLeave={leave}
      style={{left:position.left,...(position.above?{bottom:window.innerHeight-position.top+40}:{top:position.top})}}>{children}</div>,document.body)}
  </span>;
}
