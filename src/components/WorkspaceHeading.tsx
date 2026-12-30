import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/app';
import { Icon } from './Icon';
import { InfoNote } from './ui';
import { workspaceGroups } from './workspaceNavigation';

export function WorkspaceHeading({ design = false }: { design?: boolean }) {
  const { t } = useTranslation();
  const { t: shell } = useTranslation('designShell');
  const { t: refresh } = useTranslation('shellRefresh');
  const page = useAppStore(s => s.page), setPage = useAppStore(s => s.setPage);
  const group = workspaceGroups.find(item => item.pages.includes(page));
  return <div className="workspace-heading-block">
    {!design && <h1 className="sr-only">{t(`navigation.${page}`)}</h1>}
    {design && <div className="workspace-page-heading">
      <div className="workspace-heading-identity">
        <span className="workspace-heading-icon" aria-hidden="true"><Icon name={page} className="size-5" /></span>
        <div>
          
          <h1>{design ? shell('designTitle') : t(`navigation.${page}`)}</h1>
        </div>
      </div>
      <InfoNote>{design ? shell('designSubtitle') : t(`v2.subtitles.${page}`)}</InfoNote>
        </div>}
    {!design && group && group.pages.length > 1 && <div className="workspace-section-tabs" role="group" aria-label={refresh(`groups.${group.name}`)} data-testid="workspace-section-tabs">
      {group.pages.map(item => <button key={item} type="button" aria-current={page === item ? 'page' : undefined} onClick={() => setPage(item)}>
        <Icon name={item} className="size-4" /><span>{t(`navigation.${item}`)}</span>
      </button>)}
    </div>}
  </div>;
}
