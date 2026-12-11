import { useTranslation } from 'react-i18next';
import type { ChartError } from '../../../shared/charts';

export const controlClass = 'min-w-0 rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs disabled:opacity-50';
export const buttonClass = 'rounded-lg border border-line px-3 py-2 text-xs hover:bg-foreground/5 disabled:opacity-50';
export function ChartErrorNotice({ error }: { error: ChartError | null }) {
  const { t } = useTranslation();
  if (!error) return null;
  return <p role="alert" data-testid="chart-error" className="rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-xs leading-5 text-warning">{t(`chart.errors.${error}`)}</p>;
}
