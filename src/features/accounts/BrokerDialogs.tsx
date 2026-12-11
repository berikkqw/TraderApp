import { Button, Checkbox, DataTable, Input } from '../../components/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountDetails } from '../../../shared/accounts';
import type { BrokerConnectionInfo, BrokerCredentials, ImportPreview } from '../../../shared/mt5';
import { brokerErrorCodes } from '../../../shared/mt5';
import { useAccountsStore } from '../../store/accounts';
import { useBrokerStore } from '../../store/broker';
import { Field, Review, inputStyle, primaryButton, secondaryButton } from './AccountForms';
import { Modal } from './Modal';
import { CloudBrokerLoginForm } from './CloudBrokerLoginForm';
import { BrandLogo } from './BrandLogo';

export function BrokerError({ error }: { error: string | null }) {
  const { t } = useTranslation();
  if (!error) return null;
  const known = (brokerErrorCodes as readonly string[]).includes(error);
  const key = ['METAAPI_SETUP_REQUIRED', 'METAAPI_CONSENT_REQUIRED', 'METAAPI_PROVISIONING_PENDING', 'METAAPI_PROVISIONING_FAILED', 'METAAPI_AMBIGUOUS_ACCOUNT'].includes(error) ? `brokerLogin.errors.${error}` : known ? `broker.errors.${error}` : 'broker.errors.UNKNOWN';
  return <p role="alert" className="mt-4 rounded-lg border border-loss/20 bg-loss/5 p-3 text-sm leading-6 text-loss">{t(key)}</p>;
}

function SetupGuide() {
  const { t } = useTranslation();
  return <details className="rounded-xl border border-line p-4 text-xs text-muted">
    <summary className="cursor-pointer font-medium text-foreground">{t('broker.setupTitle')}</summary>
    <ol className="mt-3 list-decimal space-y-2 pl-4 leading-5">
      <li>{t('broker.setupTerminal')}</li><li>{t('broker.setupPython')}</li>
      <li>{t('broker.setupPackage')} <code className="block break-all rounded bg-canvas px-2 py-1 font-mono text-accent">python -m pip install MetaTrader5</code></li>
      <li>{t('broker.setupLogin')}</li><li>{t('broker.setupInvestor')}</li>
    </ol>
    <p className="mt-3 leading-5">{t('broker.setupPythonPath')}</p>
  </details>;
}

export function BrokerConnectDialog({ details, onClose }: { details?: AccountDetails; onClose(): void }) {
  const { t } = useTranslation();
  const broker = useBrokerStore();
  const [provider, setProvider] = useState<'cloud-login' | 'local' | 'metaapi'>('cloud-login');
  return <Modal title={t('brokerLogin.title')} onClose={onClose} busy={broker.busy} testId="broker-connect-dialog">
    <div className="mb-4 rounded-2xl border border-accent/20 bg-gradient-to-br from-accent/10 via-panel to-panel p-3">
      <div className="flex items-center justify-between gap-3"><BrandLogo brand="broker" compact /><span className="rounded-full border border-accent/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-accent">{t('brokerLogin.readOnly')}</span></div>
      <p className="mt-2 text-xs leading-5 text-muted">{t('brokerLogin.intro')}</p>
    </div>
    <div className="mb-5"><Field label={t('brokerLogin.method')} htmlFor="broker-provider"><select id="broker-provider" disabled={broker.busy} className={inputStyle} value={provider} onChange={event => { setProvider(event.target.value as typeof provider); broker.clearError(); }}><option value="cloud-login">{t('brokerLogin.simple')}</option><option value="metaapi">{t('brokerLogin.existingCloud')}</option><option value="local">{t('broker.cloud.local')}</option></select></Field></div>
    {provider === 'cloud-login' ? <CloudBrokerLoginForm details={details} onClose={onClose} renderError={error => <BrokerError error={error} />} /> : <LegacyBrokerConnectForm key={provider} details={details} onClose={onClose} provider={provider} />}
  </Modal>;
}

function LegacyBrokerConnectForm({ details, onClose, provider }: { details?: AccountDetails; onClose(): void; provider: 'local' | 'metaapi' }) {
  const { t, i18n } = useTranslation();
  const broker = useBrokerStore();
  const [name, setName] = useState(details?.account.name ?? '');
  const [credentials, setCredentials] = useState<BrokerCredentials>({ login: details?.account.brokerLogin ?? '', server: details?.account.brokerServer ?? '', password: '', terminalPath: '', provider, token: '', cloudAccountId: '', region: 'new-york' });
  const cloud = credentials.provider === 'metaapi';
  const [tested, setTested] = useState<BrokerConnectionInfo | null>(null);
  const lockedIdentity = details?.account.source === 'mt5' && details.account.brokerLogin !== null;
  const money = (minor: number, currency: string) => `${new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${currency}`;
  function update(key: keyof BrokerCredentials, value: string) {
    setCredentials(previous => ({ ...previous, [key]: value })); setTested(null); broker.clearError();
  }
  async function testConnection(event: FormEvent) {
    event.preventDefault();
    const result = await broker.run(() => window.desktop.invoke('broker:test', credentials));
    if (result) setTested(result);
  }
  async function connect() {
    if (!tested || !name.trim()) return;
    const result = await broker.run(() => window.desktop.invoke('broker:connect', {
      ...credentials, name: name.trim(), ...(details ? { accountId: details.account.id } : {}),
    }), value => useAccountsStore.getState().applyExternalDetails(value));
    if (result) { setCredentials(previous => ({ ...previous, password: '', token: '' })); onClose(); }
  }
  return <form onSubmit={event => void testConnection(event)} className="space-y-4">
      <p className="text-sm font-semibold text-accent">{cloud ? 'MetaApi · MetaTrader 5' : 'MetaTrader 5'}</p>
      <p className="text-xs leading-5 text-muted">{t('broker.investorExplanation')}</p>
      <fieldset disabled={broker.busy} className="space-y-4">
        <Field label={t('accounts.name')} htmlFor="broker-name"><Input id="broker-name" autoFocus required maxLength={100} value={name} onChange={event => setName(event.target.value)} className={inputStyle} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('broker.login')} htmlFor="broker-login"><Input id="broker-login" required inputMode="numeric" pattern="[0-9]+" maxLength={20} readOnly={lockedIdentity} value={credentials.login} onChange={event => update('login', event.target.value.trim())} className={inputStyle} /></Field>
          <Field label={t('broker.server')} htmlFor="broker-server"><Input id="broker-server" required maxLength={200} readOnly={lockedIdentity} value={credentials.server} onChange={event => update('server', event.target.value)} className={inputStyle} /></Field>
        </div>
        {cloud ? <>
          <Field label={t('broker.cloud.accountId')} htmlFor="cloud-id"><Input id="cloud-id" required maxLength={100} value={credentials.cloudAccountId ?? ''} onChange={event => update('cloudAccountId', event.target.value.trim())} /></Field>
          <Field label={t('broker.cloud.token')} htmlFor="cloud-token"><Input id="cloud-token" required type="password" autoComplete="off" maxLength={16000} value={credentials.token ?? ''} onChange={event => update('token', event.target.value.trim())} /></Field>
          <Field label={t('broker.cloud.region')} htmlFor="cloud-region"><Input id="cloud-region" required maxLength={40} pattern="[a-z]+(-[a-z]+)*" value={credentials.region ?? ''} onChange={event => update('region', event.target.value.trim())} /></Field>
        </> : <>
        <Field label={t('broker.password')} htmlFor="broker-password"><Input id="broker-password" required type="password" autoComplete="current-password" maxLength={1024} value={credentials.password} onChange={event => update('password', event.target.value)} className={inputStyle} /></Field>
        <Field label={t('broker.terminalPath')} htmlFor="broker-terminal"><Input id="broker-terminal" maxLength={2048} value={credentials.terminalPath} onChange={event => update('terminalPath', event.target.value)} placeholder="C:\\…\\terminal64.exe" className={inputStyle} /></Field>
        </>}
      </fieldset>
      {cloud ? <div className="rounded-xl border border-line p-4 text-xs leading-6 text-muted"><p className="font-semibold text-foreground">{t('broker.cloud.guideTitle')}</p><p>{t('broker.cloud.guide')}</p><p className="mt-2">{t('broker.cloud.notice')}</p></div> : <SetupGuide />}
      <BrokerError error={broker.error} />
      {tested && <div data-testid="broker-test-result" className="space-y-3 rounded-xl border border-accent/20 bg-accent/5 p-4">
        <p role="status" className="text-sm font-medium text-accent">{t('broker.connectionVerified')}</p>
        <Review values={[[t('broker.login'), tested.login], [t('broker.server'), tested.server], [t('accounts.type'), t(`accounts.${tested.type}`)], [t('accounts.currency'), tested.currency], [t('broker.balance'), money(tested.balanceMinor, tested.currency)], [t('broker.equity'), money(tested.equityMinor, tested.currency)]]} />
        <p className="text-xs leading-5 text-muted">{t(tested.readOnly ? 'broker.readOnlyConfirmed' : 'broker.investorRecommendation')}</p>
        <p className="text-xs leading-5 text-muted">{t('broker.connectConfirmation')}</p>
      </div>}
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" disabled={broker.busy} onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button>
        <Button type="submit" disabled={broker.busy} className={secondaryButton}>{t(broker.busy ? 'broker.working' : 'broker.testConnection')}</Button>
        {tested && <Button variant="primary" type="button" disabled={broker.busy || !name.trim()} onClick={() => void connect()} className={primaryButton}>{t('broker.confirmConnect')}</Button>}
      </div>
    </form>;
}

export function BrokerDisconnectDialog({ details, onClose }: { details: AccountDetails; onClose(): void }) {
  const { t } = useTranslation();
  const broker = useBrokerStore();
  return <Modal title={t('broker.disconnect')} onClose={onClose} busy={broker.busy} testId="broker-disconnect-dialog">
    <p className="text-sm font-medium">{details.account.name}</p>
    <p className="mt-3 text-sm leading-6 text-muted">{t('broker.disconnectExplanation')}</p>
    <BrokerError error={broker.error} />
    <div className="mt-6 flex justify-end gap-3"><Button type="button" disabled={broker.busy} onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button><Button variant="primary" type="button" disabled={broker.busy} className={primaryButton} onClick={async () => {
      const result = await broker.run(() => window.desktop.invoke('broker:disconnect', { id: details.account.id }), value => useAccountsStore.getState().applyExternalDetails(value));
      if (result) onClose();
    }}>{t('broker.confirmDisconnect')}</Button></div>
  </Modal>;
}

export function StatementImportDialog({ details, onClose }: { details: AccountDetails; onClose(): void }) {
  const { t, i18n } = useTranslation();
  const broker = useBrokerStore();
  const [offset, setOffset] = useState('0');
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const offsetMinutes = Number(offset) * 60;
  const validOffset = offset.trim().length > 0 && Number.isInteger(offsetMinutes) && Math.abs(offsetMinutes) <= 14 * 60;
  async function choose() {
    if (!validOffset || !confirmed) return;
    const result = await broker.run(() => window.desktop.invoke('broker:import-preview', { id: details.account.id, utcOffsetMinutes: offsetMinutes }));
    setPreview(result);
  }
  return <Modal title={t('broker.importTitle')} onClose={onClose} busy={broker.busy} testId="statement-import-dialog">
    {!preview ? <div className="space-y-4">
      <p className="text-sm leading-6 text-muted">{t('broker.importExplanation')}</p>
      <Review values={[[t('accounts.account'), details.account.name], [t('accounts.currency'), details.account.currency]]} />
      <Field label={t('broker.utcOffset')} htmlFor="import-utc-offset"><Input id="import-utc-offset" type="number" step="0.25" min="-14" max="14" value={offset} disabled={broker.busy} onChange={event => { setOffset(event.target.value); setConfirmed(false); }} className={inputStyle} /></Field>
      <p className="text-xs leading-5 text-muted">{t('broker.utcOffsetHint')}</p>
      <label className="flex items-start gap-3 text-xs leading-5 text-muted"><Checkbox type="checkbox" checked={confirmed} disabled={broker.busy} onChange={event => setConfirmed(event.target.checked)} className="mt-1 accent-accent" />{t('broker.importConfirmCurrency', { currency: details.account.currency, offset: Number(offset) >= 0 ? `+${offset}` : offset })}</label>
      <BrokerError error={broker.error} />
      <div className="flex justify-end gap-3"><Button type="button" disabled={broker.busy} onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button><Button variant="primary" type="button" disabled={broker.busy || !confirmed || !validOffset} onClick={() => void choose()} className={primaryButton}>{t(broker.busy ? 'broker.working' : 'broker.chooseStatement')}</Button></div>
    </div> : <div className="space-y-4">
      <p className="break-words text-sm font-medium">{preview.fileName}</p>
      <Review values={[[t('accounts.account'), details.account.name], [t('accounts.currency'), preview.currency], [t('broker.importTotal'), String(preview.total)], [t('broker.importDuplicates'), String(preview.duplicates)]]} />
      <p className="text-xs leading-5 text-muted">{t('broker.importPreviewNote')}</p>
      {preview.warnings.length > 0 && <div className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning"><p role="status">{t('broker.importWarnings', { count: preview.warnings.length })}</p><ul className="mt-2 max-h-36 list-disc space-y-1 overflow-auto break-words pl-4">{preview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
      <div className="max-h-52 overflow-auto rounded-lg border border-line"><DataTable compact className="w-full text-left text-xs"><thead className="text-muted"><tr><th className="p-2">{t('broker.symbol')}</th><th className="p-2">{t('broker.side')}</th><th className="p-2">{t('broker.volume')}</th><th className="p-2">{t('broker.pnl')}</th></tr></thead><tbody>{preview.trades.slice(0, 20).map((trade, index) => <tr key={`${trade.externalTicket}-${index}`} className="border-t border-line"><td className="p-2">{trade.symbol}</td><td className="p-2">{t(`broker.${trade.side}`)}</td><td className="p-2">{trade.volume}</td><td className="p-2 tabular-nums">{new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(trade.pnlMinor / 100)} {preview.currency}</td></tr>)}</tbody></DataTable></div>
      <BrokerError error={broker.error} />
      <div className="flex flex-wrap justify-end gap-3"><Button type="button" disabled={broker.busy} onClick={() => { setPreview(null); broker.clearError(); }} className={secondaryButton}>{t('accounts.back')}</Button><Button variant="primary" type="button" disabled={broker.busy || preview.total === 0} onClick={async () => {
        const result = await broker.run(() => window.desktop.invoke('broker:import-confirm', { id: details.account.id, token: preview.token }), value => useAccountsStore.getState().applyExternalDetails(value.details));
        if (result) onClose();
      }} className={primaryButton}>{t(broker.busy ? 'broker.working' : 'broker.confirmImport')}</Button></div>
    </div>}
  </Modal>;
}
