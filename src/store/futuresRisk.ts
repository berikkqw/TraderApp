import { create } from 'zustand';
import { persist } from 'zustand/middleware';
export const riskDefaults={deposit:'20',riskPercent:'0.5',leverage:'20',entryFee:'0.05',exitFee:'0.05',slippage:'0.05',funding:'0'};
type Preferences=typeof riskDefaults;
export const useFuturesRisk=create<{preferences:Preferences;set:(key:keyof Preferences,value:string)=>void}>()(persist(
  set=>({preferences:riskDefaults,set:(key,value)=>set(state=>({preferences:{...state.preferences,[key]:value}}))}),
  {name:'traderapp-futures-risk-v1',partialize:state=>({preferences:state.preferences})},
));
