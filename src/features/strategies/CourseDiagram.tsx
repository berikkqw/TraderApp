import type { CourseId } from '../../../shared/strategyEducation';

function Point({ x, y, n }: { x: number; y: number; n: number }) {
  return <g><circle cx={x} cy={y} r="13" fill="#f5f5f5" /><text x={x} y={y + 4} textAnchor="middle" fill="#101418" fontSize="12" fontWeight="700">{n}</text></g>;
}
/** Original vector teaching illustrations, independent of live prices. */
export function CourseDiagram({ kind, label }: { kind: CourseId | 'risk'; label: string }) {
  const risk = kind === 'risk';
  return <svg role="img" aria-label={label} viewBox="0 0 700 310" className="w-full rounded-2xl border border-line" data-testid="course-diagram">
    <title>{label}</title>
    <rect width="700" height="310" rx="18" fill="#101418" />
    {[60, 110, 160, 210, 260].map(y => <line key={y} x1="30" x2="670" y1={y} y2={y} stroke="#283039" strokeWidth="1" />)}
    <g fontFamily="sans-serif" fill="#f3f4f6" fontSize="13">
      {risk ? <>
        <rect x="220" y="40" width="320" height="160" fill="#ffffff" opacity=".09"/>
        <rect x="220" y="200" width="320" height="80" fill="#f87171" opacity=".13"/>
        <path d="M50 250 L105 220 L145 240 L220 200 L300 185 L340 210 L410 100 L455 130 L540 40" fill="none" stroke="#f5f5f5" strokeWidth="3" strokeDasharray="7 5"/>
        <line x1="80" x2="550" y1="40" y2="40" stroke="#f5f5f5"/><text x="565" y="45">TP 104 · +2R</text>
        <line x1="80" x2="550" y1="200" y2="200" stroke="#f5f5f5"/><text x="565" y="205">100 · BUY</text>
        <line x1="80" x2="550" y1="280" y2="280" stroke="#f87171"/><text x="565" y="285" fill="#fca5a5">SL 98 · −1R</text>
        <text x="350" y="95">4 ÷ 2 = 2R</text><Point x={220} y={200} n={1}/><Point x={220} y={280} n={2}/><Point x={540} y={40} n={3}/>
      </> : kind === 'custom' ? <>
        <path d="M100 155 H600" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="6 5"/>
        {['HTF', 'TRIGGER', 'SL', 'TP / R'].map((label, i) => <g key={label}><rect x={35 + i * 170} y="110" width="120" height="95" rx="16" fill="#202832" stroke="#64748b"/><Point x={95 + i * 170} y={110} n={i + 1}/><text x={95 + i * 170} y="170" textAnchor="middle">{label}</text></g>)}
      </> : kind === 'ict2' ? <>
        <text x="35" y="40">ICT 2 · POWER OF THREE</text>
        <rect x="40" y="120" width="210" height="80" fill="#ffffff" opacity=".08"/>
        <path d="M40 160 L75 130 L110 185 L145 135 L180 180 L215 150 L270 250 L315 170 L365 75 L400 100 L455 70 L505 175 L550 125 L625 55" fill="none" stroke="#f3f4f6" strokeWidth="3"/>
        <path d="M40 200 H315 M40 120 H365" fill="none" stroke="#94a3b8" strokeDasharray="5 5"/>
        <rect x="300" y="150" width="280" height="45" fill="#ffffff" opacity=".16"/>
        <text x="410" y="220">OB / IFVG</text>
        <Point x={140} y={100} n={1}/><Point x={270} y={270} n={2}/><Point x={365} y={60} n={3}/><Point x={505} y={180} n={4}/>
      </> : kind === 'ict' ? <>
        <text x="35" y="40">ICT · TIME + SWEEP + FVG</text><Point x={285} y={36} n={1}/>
        <path d="M40 205 L65 235 L90 200 L115 235 L140 270 L175 195" fill="none" stroke="#cbd5e1" strokeWidth="3"/>
        <line x1="40" x2="185" y1="235" y2="235" stroke="#94a3b8" strokeDasharray="5 5"/><Point x={140} y={280} n={2}/>
        <rect x="255" y="120" width="355" height="60" fill="#ffffff" opacity=".12"/>
        <line x1="255" x2="610" y1="120" y2="120" stroke="#94a3b8" strokeDasharray="5 5"/><line x1="255" x2="610" y1="180" y2="180" stroke="#94a3b8" strokeDasharray="5 5"/>
        <line x1="260" x2="260" y1="180" y2="265" stroke="white"/><rect x="247" y="200" width="26" height="45" fill="#f87171"/>
        <line x1="350" x2="350" y1="90" y2="230" stroke="white"/><rect x="337" y="110" width="26" height="105" fill="#f5f5f5"/>
        <line x1="440" x2="440" y1="50" y2="120" stroke="white"/><rect x="427" y="65" width="26" height="35" fill="#f5f5f5"/>
        <text x="255" y="290">A</text><text x="345" y="290">B</text><text x="435" y="290">C</text>
        <text x="480" y="155">FVG</text><Point x={535} y={150} n={3}/>
        <path d="M460 85 L590 150 L645 65" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="6 5"/><Point x={590} y={150} n={4}/>
      </> : kind === 'snr' || kind === 'breakout' ? <>
        <text x="35" y="40">{kind === 'snr' ? 'SNR' : 'CRYPTO'} · BREAKOUT + RETEST</text>
        <rect x="70" y="120" width="510" height="20" fill="#ffffff" opacity=".1"/>
        <line x1="40" x2="625" y1="130" y2="130" stroke="#cbd5e1" strokeDasharray="6 5"/>
        <line x1="40" x2="340" y1="225" y2="225" stroke="#64748b" strokeDasharray="6 5"/>
        <path d="M50 210 L115 130 L175 225 L245 130 L305 210 L385 80 L460 130 L550 50 L615 80" fill="none" stroke="#f5f5f5" strokeWidth="3"/>
        <Point x={115} y={130} n={1}/><Point x={385} y={80} n={2}/><Point x={460} y={130} n={3}/><Point x={550} y={50} n={4}/>
        <text x="160" y="112">S/R</text><text x="430" y="165">RETEST</text>
        <path d="M460 130 L510 205" stroke="#f87171" strokeWidth="2" strokeDasharray="5 5"/><text x="520" y="215" fill="#fca5a5">×</text>
      </> : <>
        <text x="35" y="40">{kind === 'smc' ? 'SMC · STRUCTURE' : 'CRYPTO · PULLBACK'}</text>
        <rect x="300" y="160" width="260" height="35" fill="#ffffff" opacity=".12"/>
        <path d="M50 260 L130 160 L190 215 L270 115 L330 180 L420 65 L490 175 L580 50 L635 80" fill="none" stroke="#f5f5f5" strokeWidth="3"/>
        <text x="120" y="145">H</text><text x="180" y="240">HL</text><text x="260" y="95">HH</text><text x="320" y="215">HL</text>
        {kind === 'smc' && <><line x1="270" x2="435" y1="115" y2="115" stroke="#cbd5e1" strokeDasharray="6 5"/><text x="367" y="105">BOS</text><text x="375" y="185">OB</text></>}
        <Point x={130} y={160} n={1}/><Point x={kind === 'smc' ? 420 : 330} y={kind === 'smc' ? 65 : 180} n={2}/><Point x={490} y={175} n={3}/><Point x={580} y={50} n={4}/>
        <path d="M490 175 L530 245" stroke="#f87171" strokeDasharray="5 5" strokeWidth="2"/><text x="540" y="252" fill="#fca5a5">×</text>
      </>}
    </g>
  </svg>;
}
