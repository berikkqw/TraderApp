import { dialog, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { skillErrors, type SkillError, type SkillResult } from '../../shared/skills.js';
import type { SkillLearner, SkillStore } from '../skills.js';
import { handleIpc } from './handle.js';

async function result<T>(operation: () => T | Promise<T>): Promise<SkillResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) { const code = error instanceof Error ? error.message : ''; return { ok: false, error: skillErrors.includes(code as SkillError) ? code as SkillError : 'FAILED' }; }
}
const idOf = (raw: unknown) => { const v = raw as { id?: unknown } | null; if (!v || typeof v.id !== 'string' || !/^[a-z0-9]{6,32}$/.test(v.id)) throw new Error('VALIDATION_ERROR'); return v.id; };

export function registerSkillsIpc(trusted: (event: IpcMainInvokeEvent) => boolean, store: SkillStore, learner: SkillLearner,
  window: () => BrowserWindow | null, language: () => 'kk' | 'ru' | 'en', documents: () => string): void {
  handleIpc('skills:list', trusted, () => result(() => store.list()));
  handleIpc('skills:get', trusted, request => result(() => store.get(idOf(request))));
  handleIpc('skills:status', trusted, () => result(() => learner.current()));
  handleIpc('skills:cancel', trusted, () => result(() => learner.cancel()));
  handleIpc('skills:toggle', trusted, request => result(() => {
    const v = request as { enabled?: unknown } | null;
    if (!v || typeof v.enabled !== 'boolean') throw new Error('VALIDATION_ERROR');
    return store.toggle(idOf(request), v.enabled);
  }));
  handleIpc('skills:delete', trusted, request => result(() => store.remove(idOf(request))));
  handleIpc('skills:draft-save', trusted, request => result(() => learner.saveDraft(request)));
  handleIpc('skills:draft-discard', trusted, () => result(() => learner.discardDraft()));
  handleIpc('skills:create', trusted, request => result(() => store.create(request)));
  handleIpc('skills:learn', trusted, request => result(() => learner.start(request, language(), async () => {
    const win = window(); if (!win) return null;
    const picked = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'wmv'] }] });
    return picked.canceled ? null : picked.filePaths[0] ?? null;
  })));
  handleIpc('skills:export', trusted, request => result(async () => {
    const pack = store.packageOf(idOf(request));
    const win = window(); if (!win) return null;
    const saved = await dialog.showSaveDialog(win, { defaultPath: path.join(documents(), pack.fileName), filters: [{ name: 'Claude skill', extensions: ['skill'] }] });
    if (saved.canceled || !saved.filePath) return null;
    await writeFile(saved.filePath, pack.data);
    return saved.filePath;
  }));
}
