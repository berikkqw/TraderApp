import { UpdateSettings } from './UpdateSettings';
import { MobileConnectionSettings } from './MobileConnectionSettings';
import { useTranslation } from 'react-i18next';
import type { Language } from '../../shared/ipc';
import { useAppStore } from '../store/app';
import { DisciplineSettings } from './dailyPlan/DisciplineSettings';
import { MistakesSettings } from './archive/MistakesSettings';
import { SessionSettings } from './archive/SessionSettings';
import { ForexSettings } from './chart/ForexSettings';
import { Card, Select } from '../components/ui';
import { ThemeSelect } from '../components/ThemeSelect';
import { AssistantSettings } from './assistant/AssistantCompanion';
import { TelegramSettings } from './analysis/TelegramSettings';
import { LicenseSettings } from './LicenseSettings';
import { PaperBotPanel } from './PaperBotPanel';

export function SettingsPage() {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const settings = useAppStore(state => state.settings);
  const saving = useAppStore(state => state.saving);
  const saveError = useAppStore(state => state.saveError);
  const setLanguage = useAppStore(state => state.setLanguage);

  return (
    <><Card variant="hud" aria-labelledby="preferences-title" className="mt-6 overflow-hidden p-0">
      <div className="border-b border-line px-7 py-5">
        <h2 id="preferences-title" className="text-sm font-semibold">{t('settings.interface')}</h2>
      </div>
      <div className="px-7">
        <div className="flex items-center justify-between gap-6 border-b border-line py-7">
          <div>
            <label htmlFor="language" className="text-sm font-medium">{t('settings.language')}</label>
            <p id="language-description" className="mt-1.5 text-xs leading-5 text-muted">{t('settings.languageDescription')}</p>
          </div>
          <Select
            id="language"
            aria-describedby="language-description language-status"
            value={settings?.language ?? 'ru'}
            disabled={!settings || saving}
            onChange={event => void setLanguage(event.target.value as Language)}
            className="min-w-36 rounded-[10px] border border-line bg-canvas px-3 py-2.5 text-sm disabled:opacity-50"
          >
            <option value="ru">{t('settings.russian')}</option>
            <option value="en">English</option><option value="kk">{t('settings.kazakh')}</option>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-6 py-7">
          <div>
            <label htmlFor="settings-theme" className="text-sm font-medium">{t('settings.theme')}</label>
            <p className="mt-1.5 text-xs leading-5 text-secondary">{shell('themeDescription')}</p>
          </div>
          <ThemeSelect id="settings-theme" />
        </div>
      </div>
      <div className="border-t border-line bg-canvas/30 px-7 py-4">
        <p id="language-status" role="status" className="text-xs text-muted">{saving ? t('settings.saving') : t('settings.autoSave')}</p>
        {saveError && <p role="alert" className="mt-2 text-sm text-loss">{t('settings.saveError')}</p>}
      </div>
    </Card><UpdateSettings /><MobileConnectionSettings /><PaperBotPanel /><LicenseSettings /><TelegramSettings /><AssistantSettings /><DisciplineSettings /><SessionSettings /><ForexSettings /><MistakesSettings /></>
  );
}

