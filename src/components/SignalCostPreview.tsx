import { useTranslation } from 'react-i18next';
import { useFuturesRisk } from '../store/futuresRisk';
import { estimateSignalCosts } from '../domain/signalCosts';

export function SignalCostPreview({entry,stopLoss,takeProfit,direction,onOpen}:{entry:number;stopLoss:number;takeProfit:number;direction:'buy'|'sell';onOpen:()=>void}) {
  const {i18n} = useTranslation(), preferences = useFuturesRisk(s=>s.preferences);
  const t = {
    kk:{net:'Таза R:R ≈',cost:'TP шығындары ≈',bad:'Шығындар TP пайдасын жабады',weak:'Таза пайда тәуекелден аз',invalid:'Комиссияны тексеріңіз',hint:'Калькулятордағы комиссия, сырғу және funding бойынша болжам. Нақты Binance тарифі емес. Бағалар Spot графигінен; USD-M бағасын бөлек тексеріңіз.'},
    ru:{net:'Чистый R:R ≈',cost:'Расходы от TP ≈',bad:'Расходы перекрывают прибыль TP',weak:'Чистая прибыль меньше риска',invalid:'Проверьте комиссии',hint:'Оценка по комиссиям, проскальзыванию и funding из калькулятора. Это не фактический тариф Binance. Цены из графика Spot; проверьте котировку USD-M отдельно.'},
    en:{net:'Net R:R ≈',cost:'Costs / gross TP ≈',bad:'Costs exceed TP profit',weak:'Net reward is below risk',invalid:'Check fee assumptions',hint:'Estimate using calculator fees, slippage and funding, not your actual Binance fee tier. Prices are from Spot candles; check the USD-M quote separately.'},
  }[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const cost = estimateSignalCosts({...preferences,entry,stopLoss,takeProfit,direction});
  return <button type="button" data-testid="signal-costs" className={`mt-1 block text-left text-xs ${!cost||cost.rr<1?'text-warning':'text-muted'}`} title={t.hint}
    onClick={e=>{e.stopPropagation();onOpen();}}>
    {cost ? <>{t.net} 1:{cost.rr.toFixed(2)} · {t.cost} {cost.costSharePercent.toFixed(1)}%{cost.rr<1&&<span className="block">{cost.rr<=0?t.bad:t.weak}</span>}</> : t.invalid}
  </button>;
}
