import { useEffect, useRef, type RefObject } from 'react';

export type OrbMode = 'idle' | 'listening' | 'thinking';

/** Shoq, Claude's face in TraderApp: a small ember spirit. The flame grows with the user's voice and the mouth follows Claude's. */
export function VoiceOrb({ size = 40, mode = 'idle', level }: { size?: number; mode?: OrbMode; level?: RefObject<() => number> }) {
  const outer = useRef<SVGPathElement>(null), inner = useRef<SVGPathElement>(null), mouth = useRef<SVGEllipseElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const set = (sx: number, sy: number, sx2: number, sy2: number, open: number) => {
      if (outer.current) outer.current.style.transform = `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      if (inner.current) inner.current.style.transform = `scale(${sx2.toFixed(3)}, ${sy2.toFixed(3)})`;
      if (mouth.current) mouth.current.style.transform = `scaleY(${open.toFixed(3)})`;
    };
    if (reduce) { set(1, 1, 1, 1, 0.25); return; }
    let frame = 0, smooth = 0;
    const tick = (now: number) => {
      const t = now / 1000;
      const live = mode === 'listening' ? Math.min(1, level?.current?.() ?? 0) : 0;
      smooth += (live - smooth) * 0.3;
      const speed = mode === 'thinking' ? 9 : mode === 'idle' ? 3.2 : 7;
      const flick = Math.sin(t * speed), flick2 = Math.sin(t * speed * 1.37 + 1.2);
      const grow = mode === 'listening' ? smooth * 0.22 : mode === 'thinking' ? 0.05 : 0;
      set(1 - 0.03 * flick - grow * 0.2, 1 + 0.05 * flick + grow, 1 + 0.03 * flick2 - grow * 0.1, 1 - 0.04 * flick2 + grow * 1.2,
        mode === 'listening' ? 0.5 : 0.25);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [mode, level]);
  const flameOrigin = { transformOrigin: '100px 172px' } as const;
  return <svg className="claude-orb shoq" data-mode={mode} width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
    <circle className="shoq-halo" cx="100" cy="112" r="88" fill="none" />
    <circle className="shoq-spark" cx="62" cy="70" r="4" /><circle className="shoq-spark" cx="142" cy="60" r="3.5" style={{ animationDelay: '.8s' }} />
    <circle className="shoq-spark" cx="122" cy="38" r="3" style={{ animationDelay: '1.5s' }} />
    <path ref={outer} style={flameOrigin} d="M100 18 C120 52 158 72 158 120 C158 152 132 176 100 176 C68 176 42 152 42 120 C42 92 62 78 72 56 C78 76 86 84 92 86 C90 60 92 38 100 18Z" fill="#D97757" />
    <path ref={inner} style={flameOrigin} d="M100 60 C114 84 138 100 138 128 C138 152 120 166 100 166 C80 166 62 152 62 128 C62 108 76 98 84 84 C88 98 94 102 98 102 C96 88 96 74 100 60Z" fill="#EE9A66" />
    <ellipse cx="100" cy="140" rx="30" ry="22" fill="#FFD9A8" />
    <g className="shoq-eyes"><ellipse cx="86" cy="126" rx="8" ry="11" fill="#1F1E1D" /><ellipse cx="114" cy="126" rx="8" ry="11" fill="#1F1E1D" /></g>
    <circle cx="89" cy="122" r="2.6" fill="#fff" /><circle cx="117" cy="122" r="2.6" fill="#fff" />
    <ellipse ref={mouth} cx="100" cy="148" rx="8" ry="6" fill="#1F1E1D" style={{ transformOrigin: '100px 148px' }} />
  </svg>;
}
