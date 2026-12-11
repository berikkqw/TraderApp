import { Droplets, Flame, Gem } from 'lucide-react';
import type { MarketAsset } from '../../../shared/markets';

export function AssetLogo({ asset, large = false }: { asset: MarketAsset; large?: boolean }) {
  const colors: Record<string, string> = { btc: '#f7931a', eth: '#6579d5', bnb: '#e9b928', sol: '#7155d9', xrp: '#1e2d42', ada: '#1769bf', doge: '#b39a42', avax: '#d74e59', xau: '#b98b2f', xag: '#8393aa', xpt: '#7e91ae', xpd: '#789da0' };
  const shape = asset.id === 'btc' ? <text x="24" y="35" textAnchor="middle" fill="white" fontSize="34" fontFamily="Arial" fontWeight="bold">₿</text>
    : asset.id === 'eth' ? <><path d="M24 6 13 24 24 30 35 24Z" fill="white"/><path d="m13 27 11 16 11-16-11 7Z" fill="white" opacity=".7"/><path d="M24 6v24l11-6Z" fill="#cbd3ff"/></>
    : asset.id === 'bnb' ? <g fill="white"><path d="m24 7 9 9-4 4-5-5-5 5-4-4Z M24 41l-9-9 4-4 5 5 5-5 4 4Z M7 24l5-5 5 5-5 5Z M31 24l5-5 5 5-5 5Z M19 24l5-5 5 5-5 5Z"/></g>
    : asset.id === 'sol' ? <g fill="white"><path d="m13 12 25 0-5 6H8Z M8 21h25l5 6H13Z M13 30h25l-5 6H8Z"/></g>
    : asset.id === 'xrp' ? <g stroke="white" strokeWidth="4" fill="none" strokeLinecap="round"><path d="m12 13 7 7q5 5 10 0l7-7M12 35l7-7q5-5 10 0l7 7"/></g>
    : asset.id === 'doge' ? <text x="24" y="35" textAnchor="middle" fill="white" fontSize="34" fontFamily="Arial" fontWeight="bold">Ð</text>
    : asset.id === 'ada' ? <g fill="white">{Array.from({ length: 12 }, (_, index) => <circle key={index} cx={24 + Math.cos(index * Math.PI / 6) * (index % 2 ? 10 : 16)} cy={24 + Math.sin(index * Math.PI / 6) * (index % 2 ? 10 : 16)} r={index % 2 ? 2.6 : 1.5} />)}<circle cx="24" cy="24" r="3"/></g>
    : asset.id === 'avax' ? <g fill="white"><path d="M21 11 7 35h14l7-12Z M32 26l-5 9h10Z"/></g> : null;
  return <span className={`asset-logo ${large ? 'asset-logo-large' : ''}`} style={{ background: colors[asset.id] ?? (asset.group === 'energy' ? '#42607e' : '#7167ae') }} aria-hidden="true">
    {shape ? <svg viewBox="0 0 48 48">{shape}</svg> : asset.group === 'metals' ? <Gem size={large ? 30 : 20} /> : asset.group === 'energy' ? asset.id === 'gas' ? <Flame size={large ? 30 : 20}/> : <Droplets size={large ? 30 : 20}/> : <span className="text-[11px] font-bold">{asset.symbol.split('/')[0]}</span>}
  </span>;
}
