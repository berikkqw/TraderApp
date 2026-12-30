/** TraderApp 2.0 workspace: day plans, strategy cards and journal screenshot cards. */
export interface DayNote { date: string; text: string; updatedAt: string }
export interface StrategyCard { id: string; title: string; body: string; video: string | null; createdAt: string; updatedAt: string }
export interface StrategyCardInput { id?: string; title: string; body: string; video: string | null }
export type ShotSide = 'buy' | 'sell' | null;
export interface JournalShot {
  id: string; date: string; imageId: string; symbol: string; side: ShotSide;
  entry: string; stop: string; target: string; result: string; reason: string; createdAt: string;
}
export interface JournalShotInput {
  id?: string; date: string; imageId: string; symbol: string; side: ShotSide;
  entry: string; stop: string; target: string; result: string; reason: string;
}
export interface MistakeNote { id: string; text: string; createdAt: string; updatedAt: string }
export type WorkspaceError = 'VALIDATION_ERROR' | 'NOT_FOUND' | 'ATTACHMENT_INVALID' | 'VIDEO_INVALID' | 'WORKSPACE_FAILED';
export type WorkspaceResult<T> = { ok: true; value: T } | { ok: false; error: WorkspaceError };
/** Videos are served to the renderer only through this read-only scheme. */
export const MEDIA_SCHEME = 'traderapp-media';
export const videoUrl = (file: string) => `${MEDIA_SCHEME}://video/${encodeURIComponent(file)}`;
