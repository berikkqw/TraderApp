import { PropFields } from './PropPanel';
import { defaultPropRules, validatePropRules } from '../../domain/propAccounts';
import { Button, Input, Select, Textarea } from '../../components/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { currencies, type AccountDetails, type AccountInput, type AccountType, type CashTransaction, type CashTransactionInput } from '../../../shared/accounts';
import { formatMoneyInput, parseMoneyInput } from '../../domain/accounts';
import { useAccountsStore } from '../../store/accounts';
import { Modal } from './Modal';

export const primaryButton = 'rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-contrast transition disabled:cursor-not-allowed disabled:opacity-40';
export const secondaryButton = 'rounded-lg border border-line px-3 py-2 text-sm text-muted transition hover:bg-foreground/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';
export const inputStyle = 'mt-2 w-full rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm text-foreground disabled:opacity-50';

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return <div><label htmlFor={htmlFor} className="block font-mono text-[11px] font-medium text-secondary">{label}</label>{children}</div>;
}
export function Review({ values }: { values: [string, string][] }) {
  return <dl className="divide-y divide-line rounded-xl border border-line px-4">{values.map(([label, value]) => <div key={label} className="flex justify-between gap-5 py-3 text-sm"><dt className="text-muted">{label}</dt><dd className="max-w-[65%] break-words text-right">{value}</dd></div>)}</dl>;
}
function Errors({ invalid }: { invalid?: boolean }) {
  const { t } = useTranslation();
  const writeError = useAccountsStore(state => state.writeError);
  return <>{invalid && <p role="alert" className="mt-4 text-sm text-loss">{t('accounts.invalidInput')}</p>}{writeError && <p role="alert" className="mt-4 text-sm text-loss">{t('accounts.saveError')}</p>}</>;
}

export function AccountForm({ details, type, onClose, onConnect, propAccount=false }: { propAccount?:boolean; details?: AccountDetails; type: AccountType; onClose(): void; onConnect?(): void }) {
  const { t, i18n } = useTranslation();
  const storeSaving = useAccountsStore(state => state.saving);
  const [propEnabled,setPropEnabled]=useState(propAccount);
  const [propRules,setPropRules]=useState({...defaultPropRules});
  const [propBusy,setPropBusy]=useState(false);
  const [propError,setPropError]=useState('');
  const [propStarted,setPropStarted]=useState(()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);});
  const saving=storeSaving||propBusy;
  const save = useAccountsStore(state => state.saveAccount);
  const [name, setName] = useState(details?.account.name ?? '');
  const [broker, setBroker] = useState(details?.account.broker ?? '');
  const [currency, setCurrency] = useState(details?.account.currency ?? 'KZT');
  const [accountType, setType] = useState(details?.account.type ?? type);
  const [balance, setBalance] = useState(formatMoneyInput(details?.account.startingBalanceMinor ?? 0));
  const [review, setReview] = useState<AccountInput | null>(null);
  const [invalid, setInvalid] = useState(false);
  const brokerLocked = details?.account.source === 'mt5';
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const startingBalanceMinor = parseMoneyInput(balance);
      if (!name.trim() || startingBalanceMinor < 0 || startingBalanceMinor > 1_000_000_000_000) throw new Error('Invalid account');
      if(propEnabled) validatePropRules({...propRules,initialCapitalMinor:startingBalanceMinor});
      setReview({ name: name.trim(), broker: broker.trim(), currency, type: accountType, startingBalanceMinor });
      setInvalid(false);
    } catch { setInvalid(true); }
  }
  const money = (minor: number) => `${new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${currency}`;
  return (
    <Modal title={review ? t('accounts.reviewAccount') : t(details ? 'accounts.editAccount' : 'accounts.createAccount')} onClose={onClose} busy={saving} testId={review ? 'confirmation-dialog' : 'account-form'}>
      {review ? <>
        <Review values={[[t('accounts.name'), review.name], [t('accounts.broker'), review.broker], [t('accounts.type'), t(`accounts.${review.type}`)], [t('accounts.currency'), currency], [t('accounts.startingBalance'), money(review.startingBalanceMinor)]]} />
        {details && <p className="mt-4 text-xs leading-5 text-muted">{t(brokerLocked ? 'broker.fieldsLocked' : 'accounts.editBalanceNote')}</p>}
        {propEnabled&&<p className="mt-3 text-xs">{t('prop.title')} · {propRules.company} · {propRules.payoutDays} d · {propRules.traderSharePercent}%</p>}
        {propError&&<p role="alert" className="text-loss">{t(`prop.errors.${propError}`)}</p>}
        <Errors />
        <div className="mt-6 flex justify-end gap-3"><Button type="button" onClick={() => setReview(null)} disabled={saving} className={secondaryButton}>{t('accounts.back')}</Button><Button variant="primary" type="button" onClick={async () => {
          if(propEnabled&&!details){if(propBusy)return;setPropBusy(true);setPropError('');try{const r=await window.desktop.invoke('prop:create',{account:review,rules:{...propRules,initialCapitalMinor:review.startingBalanceMinor},startedAt:new Date(propStarted+'T00:00:00').toISOString()});if(!r.ok){setPropError(r.error);return;}onClose();await useAccountsStore.getState().applyExternalDetails(r.value.details);}catch{setPropError('PROP_FAILED');}finally{setPropBusy(false);}}
          else if(await save(review,details?.account.id))onClose();
        }} disabled={saving} className={primaryButton}>{t(saving ? 'accounts.saving' : 'accounts.confirmSave')}</Button></div>
      </> : <form onSubmit={submit}>
        {!details && onConnect && <div className="mb-5 rounded-xl border border-accent/20 bg-accent/5 p-4"><p className="text-xs leading-5 text-muted">{t('broker.createChoice')}</p><Button type="button" onClick={onConnect} className={`${secondaryButton} mt-3`}>{t('broker.connect')}</Button></div>}
        <fieldset disabled={saving} className="space-y-4">
          <Field label={t('accounts.name')} htmlFor="account-name"><Input id="account-name" autoFocus required maxLength={100} value={name} onChange={event => setName(event.target.value)} className={inputStyle} name="account-name" /></Field>
          <Field label={t('accounts.broker')} htmlFor="account-broker"><Input id="account-broker" disabled={brokerLocked} maxLength={100} value={broker} onChange={event => setBroker(event.target.value)} className={inputStyle} name="account-broker" list="manual-venues" /><datalist id="manual-venues"><option value="XM"/><option value="Binance"/><option value="Bybit"/></datalist></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t('accounts.type')} htmlFor="account-type"><Select id="account-type" disabled={brokerLocked} value={accountType} onChange={event => setType(event.target.value as AccountType)} className={inputStyle}><option value="real">{t('accounts.real')}</option><option value="demo">{t('accounts.demo')}</option></Select></Field>
            <Field label={t('accounts.currency')} htmlFor="account-currency"><Select id="account-currency" value={currency} disabled={brokerLocked || details?.account.isProp || details?.hasHistory} onChange={event => setCurrency(event.target.value as AccountInput['currency'])} className={inputStyle}>{currencies.map(item => <option key={item}>{item}</option>)}</Select></Field>
          </div>
          {details?.hasHistory && <p className="text-xs leading-5 text-muted">{t('accounts.currencyLocked')}</p>}
          <Field label={t('accounts.startingBalance')} htmlFor="account-starting-balance"><Input id="account-starting-balance" disabled={brokerLocked || details?.account.isProp} required inputMode="decimal" value={balance} onChange={event => setBalance(event.target.value)} className={inputStyle} name="starting-balance" /></Field>
          {brokerLocked && <p className="text-xs leading-5 text-muted">{t('broker.fieldsLocked')}</p>}
          {!details&&<><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={propEnabled} onChange={e=>setPropEnabled(e.target.checked)}/>{t('prop.enable')}</label>{propEnabled&&<><label className="block space-y-2 text-xs text-muted">{t('prop.startedAt')}<Input type="date" required value={propStarted} onChange={e=>setPropStarted(e.target.value)}/></label><PropFields value={propRules} onChange={setPropRules}/></>}</>}
          <p className="text-xs text-muted">{t('accounts.moneyPrecision')}</p>
        </fieldset>
        <Errors invalid={invalid} />
        <div className="mt-6 flex justify-end gap-3"><Button type="button" onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button><Button variant="primary" className={primaryButton} type="submit">{t('accounts.review')}</Button></div>
      </form>}
    </Modal>
  );
}

function localDateInput(iso: string) {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function TransactionForm({ details, transaction, onClose }: { details: AccountDetails; transaction?: CashTransaction; onClose(): void }) {
  const { t, i18n } = useTranslation();
  const saving = useAccountsStore(state => state.saving);
  const save = useAccountsStore(state => state.saveTransaction);
  const [type, setType] = useState<CashTransactionInput['type']>(transaction?.type ?? 'deposit');
  const [amount, setAmount] = useState(transaction ? formatMoneyInput(transaction.amountMinor) : '');
  const [date, setDate] = useState(localDateInput(transaction?.occurredAt ?? new Date().toISOString()));
  const [note, setNote] = useState(transaction?.note ?? '');
  const [review, setReview] = useState<CashTransactionInput | null>(null);
  const [invalid, setInvalid] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const amountMinor = parseMoneyInput(amount);
      const timestamp = new Date(date).getTime();
      if (amountMinor <= 0 || amountMinor > 1_000_000_000_000 || !Number.isFinite(timestamp) || timestamp > Date.now() + 60_000 || new Date(timestamp).getUTCFullYear() < 1900) throw new Error('Invalid transaction');
      setReview({ accountId: details.account.id, type, amountMinor, occurredAt: new Date(timestamp).toISOString(), note: note.trim() });
      setInvalid(false);
    } catch { setInvalid(true); }
  }
  const money = (minor: number) => `${new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${details.account.currency}`;
  return <Modal title={review ? t('accounts.reviewTransaction') : t(transaction ? 'accounts.editTransaction' : 'accounts.addTransaction')} onClose={onClose} busy={saving} testId={review ? 'confirmation-dialog' : 'transaction-form'}>
    {review ? <>
      <Review values={[[t('accounts.account'), details.account.name], [t('accounts.operation'), t(`accounts.${review.type}`)], [t('accounts.amount'), money(review.amountMinor)], [t('accounts.date'), new Date(review.occurredAt).toLocaleString(i18n.language)], [t('accounts.note'), review.note || '—']]} />
      <Errors />
      <div className="mt-6 flex justify-end gap-3"><Button type="button" onClick={() => setReview(null)} disabled={saving} className={secondaryButton}>{t('accounts.back')}</Button><Button variant="primary" type="button" disabled={saving} onClick={async () => { if (await save(review, transaction?.id)) onClose(); }} className={primaryButton}>{t(saving ? 'accounts.saving' : 'accounts.confirmSave')}</Button></div>
    </> : <form onSubmit={submit}>
      <fieldset disabled={saving} className="space-y-4">
        <Field label={t('accounts.operation')} htmlFor="transaction-type"><Select id="transaction-type" autoFocus value={type} onChange={event => setType(event.target.value as CashTransactionInput['type'])} className={inputStyle}><option value="deposit">{t('accounts.deposit')}</option><option value="withdrawal">{t('accounts.withdrawal')}</option></Select></Field>
        <Field label={`${t('accounts.amount')} · ${details.account.currency}`} htmlFor="transaction-amount"><Input id="transaction-amount" required inputMode="decimal" name="transaction-amount" value={amount} onChange={event => setAmount(event.target.value)} className={inputStyle} /></Field>
        <Field label={t('accounts.date')} htmlFor="transaction-date"><Input id="transaction-date" required type="datetime-local" step="1" name="transaction-date" value={date} onChange={event => setDate(event.target.value)} className={inputStyle} /></Field>
        <p className="text-xs leading-5 text-muted">{t('accounts.dateHint')}</p>
        <Field label={t('accounts.note')} htmlFor="transaction-note"><Textarea id="transaction-note" rows={2} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} className={inputStyle} /></Field>
      </fieldset>
      <Errors invalid={invalid} />
      <div className="mt-6 flex justify-end gap-3"><Button type="button" onClick={onClose} className={secondaryButton}>{t('accounts.cancel')}</Button><Button variant="primary" type="submit" className={primaryButton}>{t('accounts.review')}</Button></div>
    </form>}
  </Modal>;
}

export function DeleteConfirmation({ details, transaction, onClose }: { details: AccountDetails; transaction?: CashTransaction; onClose(): void }) {
  const { t, i18n } = useTranslation();
  const saving = useAccountsStore(state => state.saving);
  const deleteAccount = useAccountsStore(state => state.deleteAccount);
  const deleteTransaction = useAccountsStore(state => state.deleteTransaction);
  const target = transaction ? `${t(`accounts.${transaction.type}`)} · ${formatMoneyInput(transaction.amountMinor)} ${details.account.currency} · ${new Date(transaction.occurredAt).toLocaleString(i18n.language)}` : details.account.name;
  return <Modal title={t(transaction ? 'accounts.deleteTransaction' : 'accounts.deleteAccount')} onClose={onClose} busy={saving} testId="confirmation-dialog">
    <p className="break-words text-sm font-medium">{target}</p>
    <p className="mt-3 text-sm leading-6 text-muted">{t(transaction ? 'accounts.deleteTransactionWarning' : 'accounts.deleteAccountWarning')}</p>
    <Errors />
    <div className="mt-6 flex justify-end gap-3">
      <Button type="button" onClick={onClose} disabled={saving} className={secondaryButton}>{t('accounts.cancel')}</Button>
      <Button variant="ghost" type="button" disabled={saving} onClick={async () => { const ok = transaction ? await deleteTransaction(transaction.id, details.account.id) : await deleteAccount(details.account.id); if (ok) onClose(); }} className="rounded-lg bg-loss/15 px-4 py-2.5 text-sm font-semibold text-loss hover:bg-loss/25 disabled:opacity-40">{t(saving ? 'accounts.saving' : 'accounts.confirmDelete')}</Button>
    </div>
  </Modal>;
}
