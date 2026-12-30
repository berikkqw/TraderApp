import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore, type Page } from '../store/app';
import { Icon } from './Icon';
import { workspaceGroups } from './workspaceNavigation';

/** Primary destinations only; child pages live in section tabs. */
export function Sidebar() {
  const { t } = useTranslation();
  const { t: groupLabel } = useTranslation('shellRefresh');
  const page = useAppStore(s => s.page), setPage = useAppStore(s => s.setPage);
  const destinations = workspaceGroups.map(group => ({ page: group.pages[0], pages: group.pages, label: groupLabel(`groups.${group.name}`) }));
  destinations.push({ page: 'settings', pages: ['settings'], label: t('navigation.settings') });
  const dock = useRef<HTMLElement>(null), [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!dock.current) return;
    const watch = new ResizeObserver(() => { const el = dock.current; if (el) setSize({ w: el.offsetWidth, h: el.offsetHeight }); });
    watch.observe(dock.current); return () => watch.disconnect();
  }, []);
  return <><LiquidLens {...size} /><nav ref={dock} className="workspace-dock" data-testid="app-dock" aria-label={t('shell.navigation')}>
    {destinations.map(item => <button key={item.page} type="button" aria-label={item.label} title={item.label}
      aria-current={item.pages.includes(page) ? 'page' : undefined} data-destination={item.page}
      onClick={() => setPage(item.page as Page)}>
      <Icon name={item.page} className="size-5" /><span className="dock-tooltip" aria-hidden="true">{item.label}</span>
    </button>)}
  </nav></>;
}

/** Bends what is behind the dock near its edges, like a thick piece of glass; the middle stays clear. */
function LiquidLens({ w, h }: { w: number; h: number }) {
  if (!w || !h) return null;
  // Red moves pixels sideways, green up and down; mid-grey means "do not move".
  const map = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f0"/><stop offset="1" stop-color="#000"/></linearGradient><filter id="b" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="7"/></filter></defs><rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" fill="url(#x)"/><rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/><rect x="11" y="11" width="${Math.max(1, w - 22)}" height="${Math.max(1, h - 22)}" rx="${(h - 22) / 2}" fill="#808000" filter="url(#b)"/></svg>`;
  return <svg className="liquid-lens" width="0" height="0" aria-hidden="true"><filter id="liquid-lens" x="0" y="0" width={w} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
    <feImage href={`data:image/svg+xml,${encodeURIComponent(map)}`} x="0" y="0" width={w} height={h} result="map" preserveAspectRatio="none" />
    <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="soft" />
    <feDisplacementMap in="soft" in2="map" scale="30" xChannelSelector="R" yChannelSelector="G" />
  </filter></svg>;
}
