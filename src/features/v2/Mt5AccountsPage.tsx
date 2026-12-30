import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, RefreshCw, Trash2, ShieldCheck } from 'lucide-react';
import { Button, Input, Modal } from '../../components/ui';
import { useAccountsStore } from '../../store/accounts';
import { money } from './common';

export function Mt5AccountsPage() {
  const { t, i18n } = useTranslation();
  const snapshot = useAccountsStore(s => s.snapshot);
  const [adding, setAdding] = useState(false), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', login: '', password: '', server: '', terminalPath: '' });
  useEffect(() => { void useAccountsStore.getState().load(); }, []);
  const accounts = snapshot?.accounts.filter(a => a.source === 'mt5') ?? [];
  const errorText = (code: string) => t(`broker.errors.${code}`, { defaultValue: t('v2.common.failed') });
  const refresh = () => useAccountsStore.getState().refresh();

  async function connect(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy('connect'); setError('');
    try {
      const result = await window.desktop.invoke('broker:connect', { name: form.name.trim() || `MT5 ${form.login.trim()}`, login: form.login.trim(), server: form.server.trim(), password: form.password, terminalPath: form.terminalPath.trim() });
      if (!result.ok) { setError(errorText(result.error)); return; }
      try { await window.desktop.invoke('broker:interval', { id: result.value.account.id, minutes: 5 }); } catch { /* Manual refresh still works. */ }
      setForm({ name: '', login: '', password: '', server: '', terminalPath: '' }); setAdding(false); await refresh();
    } catch { setError(t('v2.common.failed')); } finally { setBusy(null); }
  }
  async function sync(id: string) {
    setBusy(id); setError('');
    try { const r = await window.desktop.invoke('broker:sync', { id }); if (!r.ok) setError(errorText(r.error)); await refresh(); }
    catch { setError(t('v2.common.failed')); } finally { setBusy(null); }
  }
  async function remove(id: string) {
    if (!window.confirm(t('v2.common.confirmDelete'))) return;
    setBusy(id); setError('');
    try { await window.desktop.invoke('broker:disconnect', { id }).catch(() => null); await window.desktop.invoke('accounts:delete', { id }); await refresh(); }
    catch { setError(t('v2.common.failed')); } finally { setBusy(null); }
  }
  const field = (key: keyof typeof form, label: string, type = 'text', required = true) => <label className="block space-y-1.5 text-xs text-muted"><span>{label}</span>
    <Input type={type} required={required} autoComplete={type === 'password' ? 'off' : undefined} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} /></label>;

  return <section className="mt-6 space-y-5" data-testid="v2-accounts">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-xs text-muted"><ShieldCheck size={14} className="text-accent" />{t('v2.accounts.hint')}</p>
      <Button variant="primary" onClick={() => { setAdding(true); setError(''); }}><Plus size={16} />{t('v2.accounts.add')}</Button>
    </div>
    {error && !adding && <p role="alert" className="text-sm text-loss">{error}</p>}
    {!accounts.length && <div className="v2-empty"><p>{t('v2.overview.none')}</p><p className="text-xs text-muted">{t('v2.accounts.requirements')}</p></div>}
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {accounts.map(a => <article key={a.id} className="v2-card">
        <h3 className="truncate font-semibold">{a.name}</h3>
        <p className="truncate text-xs text-muted">{a.brokerLogin ?? '—'} · {a.brokerServer ?? '—'}</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div><p className="text-[11px] text-muted">{t('v2.accounts.balance')}</p><p className="font-semibold tabular-nums">{money(a.brokerBalanceMinor, a.currency, i18n.language)}</p></div>
          <div><p className="text-[11px] text-muted">{t('v2.accounts.equity')}</p><p className="font-semibold tabular-nums">{money(a.brokerEquityMinor, a.currency, i18n.language)}</p></div>
        </div>
        {a.syncError && <p className="mt-2 text-xs text-loss">{errorText(a.syncError)}</p>}
        <p className="mt-2 text-[11px] text-muted">{t('v2.accounts.lastSync')}: {a.lastSyncedAt ? new Date(a.lastSyncedAt).toLocaleString(i18n.language) : t('v2.accounts.never')}</p>
        <div className="mt-4 flex gap-2">
          <Button disabled={!!busy} onClick={() => void sync(a.id)}><RefreshCw size={14} className={busy === a.id ? 'animate-spin' : ''} />{t('v2.accounts.sync')}</Button>
          <Button variant="ghost" disabled={!!busy} onClick={() => void remove(a.id)}><Trash2 size={14} />{t('v2.accounts.remove')}</Button>
        </div>
      </article>)}
    </div>
    {adding && <Modal title={t('v2.accounts.title')} busy={busy === 'connect'} onClose={() => setAdding(false)}>
      <form onSubmit={e => void connect(e)} className="mt-2 space-y-3">
        {field('name', t('v2.accounts.name'), 'text', false)}
        {field('login', t('v2.accounts.login'))}
        {field('password', t('v2.accounts.password'), 'password')}
        {field('server', t('v2.accounts.server'))}
        {field('terminalPath', t('v2.accounts.terminal'), 'text', false)}
        <p className="text-[11px] leading-5 text-muted">{t('v2.accounts.hint')} {t('v2.accounts.requirements')}</p>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <div className="flex justify-end gap-2"><Button onClick={() => setAdding(false)}>{t('v2.common.cancel')}</Button><Button type="submit" variant="primary" disabled={busy === 'connect'}>{busy === 'connect' ? t('v2.common.loading') : t('v2.accounts.connect')}</Button></div>
      </form>
    </Modal>}
  </section>;
}
