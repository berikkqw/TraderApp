import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { VoiceOrb, type OrbMode } from './VoiceOrb';

/** Full-window voice moment: the app's edges glow with the user's voice and Claude's face sits large in the middle. */
export function VoiceOverlay({ active, mode, label, level }: { active: boolean; mode: OrbMode; label: string; level: RefObject<() => number> }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!active) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const el = root.current; if (!el) return;
    const edges = Array.from(el.querySelectorAll<HTMLElement>('.claude-voice-edge'));
    if (reduce) { edges.forEach(e => { e.style.opacity = '0.8'; }); return; }
    let frame = 0, smooth = 0;
    const tick = (now: number) => {
      const live = mode === 'listening' ? Math.min(1, level.current?.() ?? 0) : 0.35 + 0.25 * Math.sin(now / 260);
      smooth += (live - smooth) * 0.25;
      const s = 0.55 + smooth * 0.9;
      // Only transform and opacity change per frame, so the glow stays on the compositor.
      edges.forEach((e, i) => {
        const wobble = 1 + 0.06 * Math.sin(now / 180 + i * 1.7);
        e.style.opacity = String(Math.min(1, 0.45 + smooth * 0.8));
        e.style.transform = i < 2 ? `scaleY(${(s * wobble).toFixed(3)})` : `scaleX(${(s * wobble).toFixed(3)})`;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, mode, level]);
  return createPortal(<div ref={root} className="claude-voice-overlay" data-active={active || undefined} aria-hidden={!active}>
    <span className="claude-voice-edge" data-edge="top" /><span className="claude-voice-edge" data-edge="bottom" />
    <span className="claude-voice-edge" data-edge="left" /><span className="claude-voice-edge" data-edge="right" />
    {active && <div className="claude-voice-center">
      <VoiceOrb size={200} mode={mode} level={level} />
      <p aria-live="polite">{label}</p>
    </div>}
  </div>, document.body);
}
