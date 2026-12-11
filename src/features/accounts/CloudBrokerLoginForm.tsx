import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountDetails } from '../../../shared/accounts';
import type { CloudGatewayStatus } from '../../../shared/mt5';
import { Button, Checkbox, Input } from '../../components/ui';
import { useAccountsStore } from '../../store/accounts';
import { useBrokerStore } from '../../store/broker';
import { Field, inputStyle, secondaryButton } from './AccountForms';

export function CloudBrokerLoginForm({ details, onClose, renderError }: {
  details?: AccountDetails; onClose(): void; renderError(error: string | null): ReactNode;
}) {
  const { t } = useTranslation();
  const broker = useBrokerStore();
  const [status, setStatus] = useState<CloudGatewayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState('');
  const [region, setRegion] = useState('new-york');
  const [setupOpen, setSetupOpen] = useState(false);
  const [name, setName] = useState(details?.account.name ?? '');
  const [brokerKind, setBrokerKind] = useState<'xm' | 'prop' | 'other'>(details && !details.account.broker.startsWith('XM') ? 'other' : 'xm');
  const [brokerName, setBrokerName] = useState(details?.account.broker.replace(' (MetaApi Cloud)', '') ?? '');
  const [login, setLogin] = useState(details?.account.brokerLogin ?? '');
  const [server, setServer] = useState(details?.account.brokerServer ?? '');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const lockedIdentity = details?.account.source === 'mt5' && details.account.brokerLogin !== null;
  const pending = broker.error === 'METAAPI_PROVISIONING_PENDING' || broker.error === 'METAAPI_NOT_READY';

  useEffect(() => {
    let active = true;
    void window.desktop.invoke('broker:cloud-status', undefined).then(result => {
      if (!active) return;
      if (result.ok) { setStatus(result.value); setRegion(result.value.region ?? 'new-york'); setSetupOpen(!result.value.configured); }
      else useBrokerStore.setState({ error: result.error });
    }).catch(() => { if (active) useBrokerStore.setState({ error: 'UNKNOWN' }); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  function edit(action: () => void) { action(); broker.clearError(); }
  async function configure() {
    const result = await broker.run(() => window.desktop.invoke('broker:cloud-configure', { token: token.trim(), region: region.trim() }));
    if (result) { setStatus(result); setToken(''); setSetupOpen(false); }
  }
  async function forgetSetup() {
    const result = await broker.run(() => window.desktop.invoke('broker:cloud-clear', undefined));
    if (result) { setStatus(result); setToken(''); setSetupOpen(true); }
  }
  async function connect(event: FormEvent) {
    event.preventDefault();
    if (!status?.configured || !consent || broker.busy) return;
    const label = brokerKind === 'xm' ? 'XM' : brokerName.trim();
    const result = await broker.run(() => window.desktop.invoke('broker:cloud-login', {
      name: name.trim() || `${label} · ${login.slice(-4)}`, broker: label, login: login.trim(), server: server.trim(), password, consent,
      ...(details ? { accountId: details.account.id } : {}),
    }), value => useAccountsStore.getState().applyExternalDetails(value));
    if (result) { setPassword(''); setToken(''); onClose(); }
  }

  return <form onSubmit={event => void connect(event)} className="space-y-4" data-testid="cloud-login-form">
    <fieldset disabled={broker.busy || loading} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('brokerLogin.brokerType')} htmlFor="broker-kind"><select id="broker-kind" className={inputStyle} value={brokerKind} onChange={event => edit(() => setBrokerKind(event.target.value as typeof brokerKind))}><option value="xm">XM</option><option value="prop">{t('brokerLogin.prop')}</option><option value="other">{t('brokerLogin.otherBroker')}</option></select></Field>
        <Field label={t('brokerLogin.accountName')} htmlFor="broker-name"><Input id="broker-name" maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder={t('brokerLogin.accountNamePlaceholder')} /></Field>
      </div>
      {brokerKind !== 'xm' && <Field label={t('brokerLogin.brokerName')} htmlFor="broker-company"><Input id="broker-company" required maxLength={100} value={brokerName} onChange={event => edit(() => setBrokerName(event.target.value))} placeholder={t('brokerLogin.brokerNamePlaceholder')} /></Field>}
      <Field label={t('broker.server')} htmlFor="broker-server"><Input id="broker-server" required maxLength={200} readOnly={lockedIdentity} value={server} onChange={event => edit(() => setServer(event.target.value))} placeholder="XMGlobal-MT5 5" autoComplete="off" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('broker.login')} htmlFor="broker-login"><Input id="broker-login" required inputMode="numeric" pattern="[0-9]+" maxLength={20} readOnly={lockedIdentity} value={login} onChange={event => edit(() => setLogin(event.target.value.trim()))} autoComplete="off" /></Field>
        <Field label={t('broker.password')} htmlFor="broker-password"><Input id="broker-password" required type="password" autoComplete="off" maxLength={1024} value={password} onChange={event => edit(() => setPassword(event.target.value))} /></Field>
      </div>
    </fieldset>
    <div className="rounded-xl border border-line bg-panel/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-foreground">{t('brokerLogin.gateway')}</span><span data-testid="cloud-gateway-status" className="text-xs text-muted">{t(loading ? 'brokerLogin.checking' : status?.configured ? 'brokerLogin.configured' : 'brokerLogin.setupRequired')}</span></div>
      {status?.configured && <p className="mt-2 text-xs text-muted">{t('brokerLogin.savedGateway', { region: status.region })}</p>}
      <details open={setupOpen} onToggle={event => setSetupOpen(event.currentTarget.open)} className="mt-3 text-xs">
        <summary className="cursor-pointer font-medium text-accent">{t(status?.configured ? 'brokerLogin.changeSetup' : 'brokerLogin.setupTitle')}</summary>
        <div className="mt-4 space-y-3">
          <p className="leading-6 text-muted">{t('brokerLogin.setupExplanation')}</p>
          <fieldset disabled={broker.busy || loading} className="space-y-3">
            <Field label={t('broker.cloud.token')} htmlFor="cloud-setup-token"><Input id="cloud-setup-token" type="password" autoComplete="off" maxLength={16000} value={token} onChange={event => setToken(event.target.value)} /></Field>
            <Field label={t('broker.cloud.region')} htmlFor="cloud-setup-region"><Input id="cloud-setup-region" maxLength={40} value={region} onChange={event => setRegion(event.target.value)} /></Field>
            <p className="leading-5 text-muted">{t('brokerLogin.setupPrivacy')}</p>
            <Button type="button" disabled={!token.trim() || !/^[a-z]+(-[a-z]+)*$/.test(region.trim())} onClick={() => void configure()}>{t('brokerLogin.saveSetup')}</Button>
            {status?.configured && <div className="border-t border-line pt-3"><p className="mb-2 leading-5 text-muted">{t('brokerLogin.forgetNotice')}</p><Button type="button" onClick={() => void forgetSetup()}>{t('brokerLogin.forgetSetup')}</Button></div>}
          </fieldset>
        </div>
      </details>
    </div>
    <fieldset disabled={broker.busy || loading} className="space-y-4">
      <p className="rounded-xl border border-accent/15 bg-accent/5 p-3 text-xs leading-6 text-muted">{t('brokerLogin.investorHint')}</p>
      <p className="text-xs leading-5 text-muted">{t('brokerLogin.reuseNotice')}</p>
      <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-xs leading-6 text-muted"><Checkbox id="cloud-consent" type="checkbox" required checked={consent} onChange={event => setConsent(event.target.checked)} className="mt-1" /><span>{t('brokerLogin.consent')}</span></label>
    </fieldset>
    {pending ? <div data-testid="cloud-login-pending" role="status" className="rounded-xl border border-warning/25 bg-warning/5 p-4 text-xs leading-6 text-warning">{t('brokerLogin.errors.METAAPI_PROVISIONING_PENDING')}</div> : renderError(broker.error)}
    <p className="text-[11px] leading-5 text-muted">{t('brokerLogin.supportNotice')}</p>
    <div className="flex flex-wrap justify-end gap-3"><Button type="button" disabled={broker.busy} onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button><Button variant="primary" type="submit" disabled={broker.busy || loading || !status?.configured || !consent} data-testid="cloud-login-connect">{t(broker.busy ? 'brokerLogin.connecting' : pending ? 'brokerLogin.retry' : 'brokerLogin.connect')}</Button></div>
  </form>;
}
