import { useEffect, useState } from 'react';

/** Resolve tokens for canvas APIs, which do not accept CSS custom properties. */
export function chartTheme() {
  const styles = getComputedStyle(document.documentElement);
  const token = (name: string) => styles.getPropertyValue(name).trim();
  return {
    panel: token('--color-panel'), text: token('--color-secondary'), border: token('--color-line'),
    grid: token('--chart-grid'), crosshair: token('--chart-crosshair'),
    up: token('--chart-up'), down: token('--chart-down'),
    entry: token('--color-blue'), stop: token('--color-loss'), target: token('--color-profit'),
    drawing: token('--color-warning'),
    // Stable serialized default; display follows the active theme through `drawing`.
    defaultDrawing: token('--chart-drawing-default'),
  };
}

export function useChartTheme() {
  const [theme, setTheme] = useState(chartTheme);
  useEffect(() => {
    const update = () => setTheme(chartTheme());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', update);
    update();
    return () => { observer.disconnect(); media.removeEventListener('change', update); };
  }, []);
  return theme;
}
