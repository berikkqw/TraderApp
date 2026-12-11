import { create } from 'zustand';
import type { RiskDeskSnapshot } from '../../shared/riskDesk';
export const useRiskDesk=create<{data:RiskDeskSnapshot|null;error:boolean;loading:boolean;refresh():Promise<void>}>((set,get)=>({data:null,error:false,loading:false,refresh:async()=>{
  if(get().loading)return;set({loading:true});try{const r=await window.desktop.invoke('risk:snapshot',undefined);if(r.ok)set({data:r.value,error:false});else set({error:true});}catch{set({error:true});}finally{set({loading:false});}
}}));
