import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui';
import { backgroundText, type BackgroundStatus } from '../../../shared/desktopBackground';

export function BackgroundNotifications() {
  const { i18n } = useTranslation();
  const t = backgroundText[i18n.resolvedLanguage === 'kk' ? 'kk' : i18n.resolvedLanguage === 'en' ? 'en' : 'ru'];
  const [status, setStatus] = useState<BackgroundStatus | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(false), [tested, setTested] = useState(false);
  useEffect(() => {
    let alive = true;
    const refresh = () => void window.desktop.invoke('desktop:status', undefined).then(s => {
      if (alive) setStatus(s);
    }).catch(() => { if (alive) setError(true); });
    refresh();
    const timer = window.setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  async function update(enabled?: boolean) {
    setBusy(true); setError(false); setTested(false);
    try {
      const result = enabled === undefined ? await window.desktop.invoke('desktop:test-notification', undefined)
        : await window.desktop.invoke('desktop:notifications', enabled);
      setStatus(result); setTested(enabled === undefined);
    } catch { setError(true); } finally { setBusy(false); }
  }
  return <div className="space-y-2 rounded-xl border border-line p-3 text-xs">
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2"><input type="checkbox" checked={status?.notificationsEnabled ?? false}
        disabled={!status || busy} onChange={e => void update(e.target.checked)}/>{t.notifications}</label>
      <Button disabled={!status?.notificationsEnabled || !status.notificationsSupported || busy} onClick={() => void update()}>{t.test}</Button>
      <details className="text-muted"><summary>Info</summary><p className="mt-2">{t.help}</p><p>{t.delivery}</p></details>
    </div>
    {tested && <p role="status">{t.testSent}</p>}
    {(error || status?.notificationFailed || (status && !status.notificationsSupported)) && <p role="alert" className="text-warning">{t.failed}</p>}
    {status && !status.trayAvailable && <p role="alert" className="text-warning">{t.unavailable}</p>}
  </div>;
}
