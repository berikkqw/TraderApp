import type { ReactNode } from 'react';
import { Drawer } from '../../components/ui';

export function ArchiveDrawer({ title, children, onClose, busy = false }: { title: string; children: ReactNode; onClose(): void; busy?: boolean }) {
  return <Drawer title={title} onClose={onClose} busy={busy} testId="archive-detail" className="sm:p-8">{children}</Drawer>;
}
