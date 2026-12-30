/** TraderApp mark "Shoq": the ember spirit — a small flame with two eyes, the same face as the Claude assistant. */
const FLAME = 'M128 20 C150 60 198 86 198 146 C198 192 166 226 128 226 C90 226 58 192 58 146 C58 110 82 92 94 66 C102 90 110 100 118 102 C114 72 116 46 128 20 Z';

export function BrandMark({ className = 'size-8' }: { className?: string }) {
  return <svg viewBox="0 0 256 256" className={className} aria-hidden="true">
    <rect width="256" height="256" rx="60" fill="var(--brand-tile)" />
    <g transform="translate(35.8 34) scale(0.72)">
      <path d={FLAME} fill="var(--brand-frame)" />
      <ellipse cx="104" cy="148" rx="12" ry="16" fill="var(--brand-lit)" />
      <ellipse cx="152" cy="148" rx="12" ry="16" fill="var(--brand-lit)" />
    </g>
  </svg>;
}
