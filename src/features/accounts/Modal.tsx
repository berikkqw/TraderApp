import type { ReactNode } from 'react';
import { Modal as Dialog } from '../../components/ui';

/** Compatibility adapter: account/trade forms use the shared focus-trapped surface. */
export function Modal({ title, children, onClose, busy = false, testId }: {
  title: string; children: ReactNode; onClose(): void; busy?: boolean; testId?: string;
}) {
  return <Dialog title={title} onClose={onClose} busy={busy} testId={testId}>{children}</Dialog>;
}
