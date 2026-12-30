import { randomUUID } from 'node:crypto';
import { copyFile, rm, stat } from 'node:fs/promises';
import { existsSync, lstatSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { WorkspaceError, WorkspaceResult } from '../../shared/workspace.js';
import { deleteJournalShot, deleteStrategyCard, listDayNotes, listJournalShots, listStrategyCards, saveDayNote, saveJournalShot, saveStrategyCard, videoFile, listMistakeNotes, saveMistakeNote, deleteMistakeNote } from '../workspace.js';
import { handleIpc } from './handle.js';

const expected: WorkspaceError[] = ['VALIDATION_ERROR', 'NOT_FOUND', 'ATTACHMENT_INVALID', 'VIDEO_INVALID'];
async function result<T>(operation: () => T | Promise<T>): Promise<WorkspaceResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false, error: expected.includes(code as WorkspaceError) ? code as WorkspaceError : code === 'SCREENSHOT_INVALID' ? 'ATTACHMENT_INVALID' : 'WORKSPACE_FAILED' };
  }
}
const maxVideoBytes = 2 * 1024 * 1024 * 1024;
const videoExtensions = ['mp4', 'webm', 'm4v', 'mov'];

/** Strategy videos live only inside userData/strategy-videos and are referenced by opaque names. */
export class VideoStore {
  readonly directory: string;
  constructor(userData: string) {
    this.directory = path.join(userData, 'strategy-videos');
    mkdirSync(this.directory, { recursive: true });
    if (lstatSync(this.directory).isSymbolicLink()) throw new Error('VIDEO_INVALID');
  }
  file(name: unknown): string { return path.join(this.directory, videoFile(name)); }
  exists = (name: string): boolean => { try { const s = lstatSync(this.file(name)); return s.isFile() && !s.isSymbolicLink(); } catch { return false; } };
  async importFrom(source: string): Promise<string> {
    const extension = path.extname(source).slice(1).toLowerCase();
    if (!videoExtensions.includes(extension)) throw new Error('VIDEO_INVALID');
    const info = await stat(source);
    if (!info.isFile() || info.size < 1 || info.size > maxVideoBytes) throw new Error('VIDEO_INVALID');
    const name = `${randomUUID()}.${extension}`;
    await copyFile(source, path.join(this.directory, name));
    return name;
  }
  async remove(name: string | null): Promise<void> {
    if (!name) return;
    try { const file = this.file(name); if (existsSync(file)) await rm(file, { force: true }); } catch { /* A leftover file is harmless. */ }
  }
}

export function registerWorkspaceIpc(db: Database.Database, trusted: (event: IpcMainInvokeEvent) => boolean, deps: {
  videos: VideoStore; imageValid: (id: string) => boolean; pickVideo: () => Promise<string | null>;
}): void {
  handleIpc('workspace:notes', trusted, request => result(() => listDayNotes(db, request)));
  handleIpc('workspace:note-save', trusted, request => result(() => saveDayNote(db, request)));
  handleIpc('workspace:cards', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return listStrategyCards(db); }));
  handleIpc('workspace:card-save', trusted, request => result(async () => {
    const saved = saveStrategyCard(db, request, deps.videos.exists);
    await deps.videos.remove(saved.replacedVideo);
    return saved.card;
  }));
  handleIpc('workspace:card-delete', trusted, request => result(async () => {
    const removed = deleteStrategyCard(db, request);
    await deps.videos.remove(removed.video);
    return { id: removed.id };
  }));
  handleIpc('workspace:pick-video', trusted, request => result(async () => {
    if (request !== undefined) throw new Error('VALIDATION_ERROR');
    const source = await deps.pickVideo();
    return source === null ? null : deps.videos.importFrom(source);
  }));
  handleIpc('workspace:shots', trusted, request => result(() => listJournalShots(db, request)));
  handleIpc('workspace:shot-save', trusted, request => result(() => saveJournalShot(db, request, deps.imageValid)));
  handleIpc('workspace:shot-delete', trusted, request => result(() => deleteJournalShot(db, request)));
  handleIpc('workspace:mistakes', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return listMistakeNotes(db); }));
  handleIpc('workspace:mistake-save', trusted, request => result(() => saveMistakeNote(db, request)));
  handleIpc('workspace:mistake-delete', trusted, request => result(() => deleteMistakeNote(db, request)));
}
