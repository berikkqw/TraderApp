/** Tumar, TraderApp's own mascot: a little diamond amulet (тұмар) with a face, cut from the logo's lattice. */
export function Tumar({ size = 40, thinking = false }: { size?: number; thinking?: boolean }) {
  return <svg viewBox="0 0 64 64" width={size} height={size} className="tumar" data-thinking={thinking || undefined} aria-hidden="true">
    <path d="M32 3 L61 32 L32 61 L3 32 Z" fill="var(--brand-lit)" stroke="var(--brand-frame)" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M32 13 L51 32 L32 51 L13 32 Z" fill="var(--brand-tile)" />
    <g className="tumar-eyes">
      <ellipse cx="25.5" cy="30" rx="3.2" ry="4.2" fill="#FFFFFF" /><ellipse cx="38.5" cy="30" rx="3.2" ry="4.2" fill="#FFFFFF" />
      <circle className="tumar-pupil" cx="26" cy="31" r="1.7" fill="var(--brand-tile)" /><circle className="tumar-pupil" cx="39" cy="31" r="1.7" fill="var(--brand-tile)" />
    </g>
    <path d="M27.5 38 Q32 41.5 36.5 38" fill="none" stroke="var(--brand-lit)" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M32 0.5 L34.5 3 L32 5.5 L29.5 3 Z" fill="var(--brand-frame)" />
  </svg>;
}
