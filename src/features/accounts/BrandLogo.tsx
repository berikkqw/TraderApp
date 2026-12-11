import binanceMark from '../../assets/brands/binance.svg';
import bybitMark from '../../assets/brands/bybit.svg';

export type PortfolioBrand = 'broker' | 'binance' | 'bybit';

/** Local vector marks: provider identity is available without a network connection. */
export function BrandLogo({ brand, compact = false, className = '' }: {
  brand: PortfolioBrand; compact?: boolean; className?: string;
}) {
  return <span className={`portfolio-brand portfolio-brand-${brand} ${compact ? 'is-compact' : ''} ${className}`} aria-hidden="true">
    {brand === 'broker' ? <svg viewBox="0 0 32 32" fill="none" className="size-8">
      <path d="M7 9.5h18M10 5v9M16 12v15M22 7v13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
      <rect x="7.5" y="7" width="5" height="8" rx="1.5" fill="currentColor"/><rect x="13.5" y="16" width="5" height="7" rx="1.5" fill="currentColor"/><rect x="19.5" y="10" width="5" height="7" rx="1.5" fill="currentColor"/>
    </svg> : brand === 'binance' ? <img src={binanceMark} alt="" className="portfolio-binance-symbol" /> : <img src={bybitMark} alt="" className="portfolio-bybit-wordmark" />}
  </span>;
}
