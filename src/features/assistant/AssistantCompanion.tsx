import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/ui';
export function AssistantSettings() {
  const { t } = useTranslation();
  return <Card title="Claude" className="mt-6"><p className="mb-4 text-sm text-muted">{t('quickTrade.claudeHint')}</p><a href="https://claude.ai/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-line px-4 py-3"><ExternalLink size={16}/>{t('quickTrade.claude')}</a></Card>;
}
/** Opens the website; never handles subscription tokens or account passwords. */
export function AssistantCompanion() {
  const { t } = useTranslation();
  return <a href="https://claude.ai/" target="_blank" rel="noopener noreferrer" aria-label={t('quickTrade.claude')} title={t('quickTrade.claudeHint')} className="fixed bottom-24 right-6 z-40 flex items-center gap-2 rounded-full border border-line bg-panel px-4 py-3 text-sm text-foreground shadow-lg"><ExternalLink size={16}/>Claude</a>;
}
