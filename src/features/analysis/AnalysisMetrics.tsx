import { useTranslation } from 'react-i18next';
import { StatusPill } from '../../components/ui';

export type Confidence = 'low' | 'medium' | 'high';

/** Percentages never appear without the cohort size and evidence label. */
export function AnalysisPercentage({ value, sampleSize, confidence, testId, large = false }: { value: number | null; sampleSize: number; confidence: Confidence; testId?: string; large?: boolean }) {
  const { t, i18n } = useTranslation();
  return <span className="inline-flex flex-col gap-1" data-testid={testId}>
    <span className={`font-mono tabular-nums ${large ? 'text-3xl tracking-tight' : 'text-sm'}`}>{value === null ? '—' : `${new Intl.NumberFormat(i18n.language === 'kk' ? 'kk-KZ' : 'ru-RU', { maximumFractionDigits: 1 }).format(value)}%`}</span>
    <span className="text-[10px] leading-4 text-muted">n={sampleSize} · {t(`analysis.confidence.${confidence}`)}</span>
  </span>;
}

export function AnalysisDirection({ direction }: { direction: 'bullish' | 'bearish' | 'neutral' }) {
  const { t } = useTranslation();
  return <StatusPill tone={direction === 'bullish' ? 'accent' : direction === 'bearish' ? 'pink' : 'neutral'}><span aria-hidden="true">{direction === 'bullish' ? '↗' : direction === 'bearish' ? '↘' : '→'}</span>{t(`analysis.direction.${direction}`)}</StatusPill>;
}
