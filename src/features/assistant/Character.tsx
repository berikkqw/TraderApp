import type { CompanionSkin } from '../../../shared/assistantPersonalization';

/** Original vector costumes: no external images, fonts, or downloaded assets. */
export function Character({ busy = false, skin = 'terminal', speaking = false }: { busy?: boolean; skin?: CompanionSkin; speaking?: boolean }) {
  const palette = { terminal: ['#e7e7ed','#242630','#f8fafc'], bull: ['#c9aa81','#3c3029','#e6cfac'], bear: ['#91a8b9','#243547','#c6d6e0'], quant: ['#d0c9eb','#292039','#eee9ff'], gold: ['#e4bf61','#46331b','#fff0bc'], bitcoin: ['#f0a34b','#33291e','#ffe4bd'] }[skin];
  return <svg viewBox="0 0 96 104" aria-hidden="true" data-skin={skin} className={`lumi-character ${busy ? 'is-thinking' : ''} ${speaking ? 'is-speaking' : ''}`}>
    <ellipse cx="48" cy="97" rx="25" ry="4" fill="currentColor" opacity=".15"/>
    <g className="lumi-body">
      {skin === 'bull' ? <><path d="M29 32Q9 27 13 7Q20 21 36 23M67 32Q87 27 83 7Q76 21 60 23" fill="#eee0c4" stroke="#8c785b"/><path d="m20 32-13-7 5 15m64-8 13-7-5 15" fill={palette[0]}/></>
        : skin === 'bear' ? <><circle cx="24" cy="28" r="13" fill={palette[0]}/><circle cx="72" cy="28" r="13" fill={palette[0]}/><circle cx="24" cy="28" r="7" fill={palette[1]}/><circle cx="72" cy="28" r="7" fill={palette[1]}/></>
        : skin === 'quant' ? <><path d="M29 32 19 15l22 10m26 7L77 15 55 25" fill={palette[0]}/><path d="M48 23V9" stroke={palette[0]} strokeWidth="3"/><circle cx="48" cy="7" r="4" fill={palette[2]}/></>
        : <><path d="M25 37Q14 10 29 12L41 29M55 29L67 12Q82 10 71 37" fill={palette[0]} stroke="#888"/>{skin === 'bitcoin' && <path d="m18 35 7-16h46l7 16" fill="#f7931a"/>}</>}
      <path d="M29 61Q19 85 32 91L43 87Q48 93 53 87L64 91Q77 85 67 61" fill={palette[1]} stroke={palette[0]}/>
      <path d="M30 69 40 80l8-6 8 6 10-11" fill={palette[2]}/>
      <path d="M19 53C12 19 83 17 77 53Q76 75 48 77Q20 75 19 53" fill={palette[2]} stroke={palette[0]} strokeWidth="1.5"/>
      <rect x="25" y="38" width="46" height="28" rx={skin === 'quant' ? 7 : 13} fill={palette[1]}/>
      <g className="lumi-eyes" fill="#fff"><rect x="35" y="46" width="5" height="10" rx="2.5"/><rect x="56" y="46" width="5" height="10" rx="2.5"/></g>
      {skin === 'quant' && <g stroke="#bca9ef" fill="none"><rect x="30" y="42" width="15" height="17" rx="4"/><rect x="51" y="42" width="15" height="17" rx="4"/><path d="M45 48h6"/></g>}
      <path className="companion-mouth" d="M44 60Q48 63 52 60" stroke="#fff" fill="none" strokeWidth="1.5" strokeLinecap="round"/>
      {skin === 'bitcoin' ? <g fill="#fff" fontSize="10" fontWeight="bold" textAnchor="middle"><circle cx="48" cy="30" r="7" fill="#f7931a"/><text x="48" y="34">₿</text></g>
        : skin === 'gold' ? <path d="m39 26 3-7h12l3 7Z" fill="#d6a82b" stroke="#8c6c16"/>
        : <path d="M39 32v-7m5 9v-11m5 8v-6m5 9V23" stroke={palette[0]} strokeWidth="2"/>}
      {skin === 'bull' ? <path d="m37 85 7-6 6 3 10-8m-8 0h8v8" fill="none" stroke="#b4cf98" strokeWidth="2"/>
        : skin === 'bear' ? <path d="m37 78 7 6 6-3 10 7m-8 0h8v-8" fill="none" stroke="#eaaca4" strokeWidth="2"/>
        : <path d="m43 81 5 7 5-7-5-4Z" fill={palette[0]}/>}
      {skin === 'terminal' && <g fill={palette[1]} stroke={palette[0]}><rect x="8" y="65" width="18" height="18" rx="3"/><path d="m11 78 4-6 4 3 4-7" fill="none"/></g>}
    </g>
  </svg>;
}
