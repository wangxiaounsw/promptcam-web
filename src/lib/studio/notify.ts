/**
 * 「通知客户」：哪些口播稿该发邮件提醒客户去录。
 * 只算定稿、有正文的视频稿；发过的记下标题+正文的指纹，改过再提醒一次，没改就不重复提醒。
 * 只在服务端和测试里用（用了 node:crypto）。
 */
import { createHash } from 'node:crypto';
import type { PostKind, Stage } from './posts';

export interface NotifyRow {
  id: string;
  title: string;
  body: string;
  kind: PostKind;
  stage: Stage;
  status: string;
  record_by: string | null;
  publish_on: string | null;
  notified_hash: string | null;
  notified_at: string | null;
}

export interface NotifyItem {
  id: string;
  title: string;
  recordBy: string | null;
  publishOn: string | null;
  /** true：第一次提醒；false：提醒过，之后改了标题或正文 */
  isNew: boolean;
}

export const NOTIFY_COLUMNS = 'id, title, body, kind, stage, status, record_by, publish_on, notified_hash, notified_at';

/** 标题和正文的指纹。中间用 \u0000 隔开，免得「ab」+「c」和「a」+「bc」撞成同一个 */
export function contentHash(title: string, body: string): string {
  return createHash('sha256').update(`${title}\u0000${body}`).digest('hex');
}

function notifiable(r: NotifyRow): boolean {
  return r.kind === 'video' && r.stage === 'final' && r.status !== 'archived' && r.body.trim() !== '';
}

/** 截止日早的在前，没截止日的放最后，同一天按标题 */
function byDeadline(a: NotifyItem, b: NotifyItem): number {
  if (a.recordBy !== b.recordBy) {
    if (!a.recordBy) return 1;
    if (!b.recordBy) return -1;
    return a.recordBy < b.recordBy ? -1 : 1;
  }
  return a.title.localeCompare(b.title, 'zh');
}

export function pendingNotify(rows: readonly NotifyRow[]): NotifyItem[] {
  return rows
    .filter((r) => notifiable(r) && r.notified_hash !== contentHash(r.title, r.body))
    .map((r) => ({
      id: r.id,
      title: r.title,
      recordBy: r.record_by,
      publishOn: r.publish_on,
      isNew: r.notified_hash === null,
    }))
    .sort(byDeadline);
}
