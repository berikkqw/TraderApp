import { useEffect, useState } from 'react';
import type { LicenseStatus } from '../../shared/license';
import { useAppStore } from '../store/app';
import { Button, Card } from '../components/ui';
const texts = {
  kk: { title: 'Лицензия', development: 'Әзірлеуші нұсқасы', active: 'Белсенді', permanent: 'Мерзімсіз', device: 'Компьютер коды', copy: 'Кодты көшіру', import: 'Лицензия файлын ашу', error: 'Лицензия қабылданбады', loadError: 'Лицензия күйін оқу мүмкін болмады' },
  ru: { title: 'Лицензия', development: 'Версия для разработки', active: 'Активна', permanent: 'Бессрочная', device: 'Код компьютера', copy: 'Копировать код', import: 'Открыть файл лицензии', error: 'Лицензия не принята', loadError: 'Не удалось прочитать статус лицензии' },
  en: { title: 'License', development: 'Development version', active: 'Active', permanent: 'Perpetual', device: 'Device code', copy: 'Copy device code', import: 'Open license file', error: 'License was not accepted', loadError: 'Could not read license status' },
};
export function LicenseSettings() {
  const language = useAppStore(s => s.settings?.language ?? 'ru');
  const text = texts[language];
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void window.desktop.invoke('license:status', undefined).then(setStatus).catch(() => setError(true)); }, []);
  const importLicense = async () => {
    setBusy(true); setError(false);
    try {
      const next = await window.desktop.invoke('license:import', undefined);
      if (next.state === 'active') setStatus(next); else setError(true);
    } catch { setError(true); } finally { setBusy(false); }
  };
  return <Card className="mt-6 p-6">
    <h2 className="text-sm font-semibold">{text.title}</h2>
    {status && <p className="mt-3 text-sm">{status.mode === 'development' ? text.development : `${status.holder ?? ''} · ${text.active} · ${status.expiresAt ? new Date(status.expiresAt).toLocaleString(language) : text.permanent}`}</p>}
    {status?.mode === 'licensed' && <>
      <p className="mt-3 break-all font-mono text-xs text-muted" title={text.device}>{status.device}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => { void window.desktop.invoke('license:copy-device', undefined).catch(() => setError(true)); }}>{text.copy}</Button>
        <Button disabled={busy} onClick={() => void importLicense()}>{text.import}</Button>
      </div>
    </>}
    {error && <p role="alert" className="mt-3 text-sm text-loss">{status ? text.error : text.loadError}</p>}
  </Card>;
}
