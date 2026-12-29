import { getDb } from '../src/db/index.ts';
import { auditLogs, notifications } from '../src/db/schema.ts';
import type { AppUser } from '../src/db/users.ts';
import { broadcastEvent } from './wsHub.ts';

export async function logAudit(params: {
  user?: AppUser;
  action: string;
  entity: string;
  entityId?: string | number;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const db = getDb();
    await db.insert(auditLogs).values({
      actorUid: params.user?.uid ?? 'system',
      actorEmail: params.user?.email ?? 'system',
      actorRole: params.user?.role ?? 'system',
      action: params.action,
      entity: params.entity,
      entityId: params.entityId != null ? String(params.entityId) : '',
      summary: params.summary,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function pushNotification(params: {
  title: string;
  message: string;
  module: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  targetRole?: string;
}) {
  try {
    const db = getDb();
    const [created] = await db
      .insert(notifications)
      .values({
        title: params.title,
        message: params.message,
        module: params.module,
        severity: params.severity ?? 'info',
        targetRole: params.targetRole ?? 'ALL',
        readByUids: [],
      })
      .returning();

    broadcastEvent({
      type: 'notification',
      module: params.module,
      summary: params.title,
      payload: created,
    });
    return created;
  } catch (err) {
    console.error('Notification write failed:', err);
    return null;
  }
}

export function notifyChange(module: string, action: string, actor: string, summary: string) {
  broadcastEvent({
    type: 'data_changed',
    module,
    action,
    actor,
    summary,
  });
}
