import { useEffect, useState } from 'react';
import type { PortfolioOverview } from '../../../shared/portfolioOverview';
import type { DashboardRange } from '../../../shared/dashboard';
export function usePortfolioOverview(range:DashboardRange) {
  const [state,setState]=useState<{range:DashboardRange;data:PortfolioOverview|null;error:boolean}>({range,data:null,error:false});
  const [revision,setRevision]=useState(0);
  useEffect(()=>{let active=true,inFlight=false;const load=async()=>{if(inFlight)return;inFlight=true;try{const r=await window.desktop.invoke('dashboard:portfolio',{range});if(active)setState(previous=>r.ok?{range,data:r.value,error:false}:{range,data:previous.range===range?previous.data:null,error:true});}catch{if(active)setState(previous=>({range,data:previous.range===range?previous.data:null,error:true}));}finally{inFlight=false;}};void load();const timer=setInterval(()=>{if(!document.hidden)void load();},30000);window.addEventListener('focus',load);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',load);};},[range,revision]);
  return {data:state.range===range?state.data:null,error:state.range===range&&state.error,refresh:()=>setRevision(v=>v+1)};
}
