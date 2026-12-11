import { Button, Input } from '../../components/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { strategyLimits, strategyText, type Strategy } from '../../../shared/strategies';
import { useStrategiesStore } from '../../store/strategies';
import { Modal } from '../accounts/Modal';
import { Field, StrategyError, inputClass, primaryButton, secondaryButton } from './Controls';

export function StrategyCloneDialog({ strategy, onClose }: { strategy: Strategy; onClose(): void }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : i18n.resolvedLanguage === 'kk' ? 'kk' : 'ru';
  const store = useStrategiesStore();
  const suffix = ` (${t('strategies.copySuffix')})`;
  const [name, setName] = useState(`${strategyText(strategy, language).name.slice(0, strategyLimits.name - suffix.length)}${suffix}`);
  return <Modal title={t('strategies.cloneTitle')} onClose={onClose} busy={store.saving} testId="strategy-clone-dialog">
    <form className="space-y-5" onSubmit={async event => { event.preventDefault(); if (await store.clone({ id: strategy.id, expectedUpdatedAt: strategy.updatedAt, language, name: name.trim() })) onClose(); }}>
      <p className="text-xs leading-5 text-muted">{t('strategies.cloneNote')}</p>
      <Field id="strategy-clone-name" label={t('strategies.name')}><Input id="strategy-clone-name" autoFocus required maxLength={strategyLimits.name} value={name} disabled={store.saving} onChange={event => setName(event.target.value)} className={inputClass} /></Field>
      <StrategyError error={store.writeError} />
      <div className="flex justify-end gap-3"><Button type="button" disabled={store.saving} onClick={onClose} className={secondaryButton}>{t('strategies.cancel')}</Button><Button variant="primary" type="submit" disabled={store.saving || !name.trim()} className={primaryButton}>{t(store.saving ? 'strategies.saving' : 'strategies.confirmClone')}</Button></div>
    </form>
  </Modal>;
}

export function StrategyDeleteDialog({ strategy, onClose }: { strategy: Strategy; onClose(): void }) {
  const { t } = useTranslation();
  const store = useStrategiesStore();
  return <Modal title={t('strategies.deleteTitle')} onClose={onClose} busy={store.saving} testId="strategy-delete-dialog">
    <p className="break-words text-sm font-medium">{strategy.name}</p>
    <p className="mt-3 text-xs leading-6 text-muted">{t('strategies.deleteWarning')}</p>
    <div className="mt-4"><StrategyError error={store.writeError} /></div>
    <div className="mt-6 flex justify-end gap-3"><Button type="button" disabled={store.saving} onClick={onClose} className={secondaryButton}>{t('strategies.cancel')}</Button><Button variant="ghost" type="button" disabled={store.saving} onClick={async () => { if (await store.remove({ id: strategy.id, expectedUpdatedAt: strategy.updatedAt })) onClose(); }} className="rounded-lg bg-loss/15 px-4 py-2.5 text-sm font-semibold text-loss hover:bg-loss/25 disabled:opacity-40">{t(store.saving ? 'strategies.saving' : 'strategies.confirmDelete')}</Button></div>
  </Modal>;
}
