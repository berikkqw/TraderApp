import { useState } from 'react';
import { ShieldCheck, ArrowUpRight, BookOpen, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { InfoNote, StatusPill } from '../../components/ui';
import { AccountsPage } from './AccountsPage';
import { ExchangePanel } from './ExchangePanel';
import { BrandLogo } from './BrandLogo';
import './portfolio.css';

type HubTab = 'binance' | 'bybit' | 'journal';
export function AccountHub() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<HubTab>(() => {
    try { const saved = localStorage.getItem('traderapp.accountHub.tab'); if (saved === 'xm') return 'journal'; if (saved === 'binance' || saved === 'bybit' || saved === 'journal') return saved; } catch { /* Storage may be unavailable. */ }
    return 'journal';
  });
  function selectTab(value: HubTab) { setTab(value); try { localStorage.setItem('traderapp.accountHub.tab', value); } catch { /* Navigation remains usable. */ } }
  return <section className="portfolio-hub mt-5 space-y-4" data-testid="account-hub">
    <div className="portfolio-hero mt-3">
      <div className="relative z-1 min-w-0"><h2 className="text-xl font-semibold tracking-tight">{t('portfolio.title')}</h2><InfoNote>{t('portfolio.subtitle')}</InfoNote></div>
      <div className="portfolio-hero-actions relative z-1"><StatusPill tone="purple"><ShieldCheck size={12} />{t('portfolio.readonlyAccess')}</StatusPill></div>
    </div>
    <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label={t('accountHub.providers')}>
      {(['journal','binance','bybit'] as const).map(provider => <button key={provider} type="button" data-testid={provider === 'journal' ? 'account-journal' : `provider-${provider}`} title={t(provider === 'journal' ? 'accountHub.manualHint' : provider === 'binance' ? 'portfolio.binanceHint' : 'portfolio.bybitHint')} aria-pressed={tab === provider} onClick={() => selectTab(provider)} className={`portfolio-provider portfolio-provider-${provider} ${tab === provider ? 'is-selected' : ''}`}>
        <div className="flex min-w-0 items-center gap-3">{provider === 'journal' ? <span className="flex size-11 items-center justify-center rounded-xl bg-accent/10 text-accent"><BookOpen size={22}/></span> : <BrandLogo brand={provider} compact/>}<p className="min-w-0 flex-1 text-[13px] font-semibold leading-5">{provider === 'journal' ? t('accountHub.journal') : provider === 'binance' ? 'Binance' : 'Bybit'}</p><span className="portfolio-provider-check shrink-0">{tab === provider ? <Check size={13}/> : <ArrowUpRight size={13}/>}</span></div>
        <p className="text-[11px] leading-5 text-muted">{t(provider === 'journal' ? 'accountHub.manualHint' : provider === 'binance' ? 'portfolio.binanceHint' : 'portfolio.bybitHint')}</p>
      </button>)}
    </div>
    {tab === 'journal' ? <AccountsPage /> : <ExchangePanel key={tab} provider={tab}/>} 
  </section>;
}
