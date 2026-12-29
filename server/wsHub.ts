import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyFirebaseToken } from '../src/lib/firebase-admin.ts';
import { syncAuthenticatedUser } from '../src/db/users.ts';

interface ConnectedClient {
  ws: WebSocket;
  uid: string;
  displayName: string;
  email: string;
  role: string;
  isAlive: boolean;
}

export interface RealtimeEvent {
  type: string;
  module?: string;
  action?: string;
  actor?: string;
  summary?: string;
  payload?: unknown;
  timestamp: string;
}

const clients = new Set<ConnectedClient>();

export function attachWebSocketHub(httpServer: HttpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    let registered: ConnectedClient | null = null;
    const authTimeout = setTimeout(() => {
      if (!registered && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10000);

    ws.on('pong', () => {
      if (registered) registered.isAlive = true;
    });

    ws.on('message', async (raw) => {
      if (registered) return; // Ignore further client frames after auth
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; token?: string };
        if (msg.type !== 'auth' || !msg.token) {
          ws.close(4002, 'Invalid auth message');
          return;
        }
        const decoded = await verifyFirebaseToken(msg.token);
        const email = decoded.email || `${decoded.uid}@users.invalid`;
        const user = await syncAuthenticatedUser({
          uid: decoded.uid,
          email,
          displayName: (decoded.name as string | undefined) || email.split('@')[0] || 'User',
          photoUrl: (decoded.picture as string | undefined) || '',
        });
        if (!user.active) {
          ws.close(4003, 'Account inactive');
          return;
        }
        clearTimeout(authTimeout);
        registered = {
          ws,
          uid: user.uid,
          displayName: user.displayName,
          email: user.email,
          role: user.role,
          isAlive: true,
        };
        clients.add(registered);
        ws.send(JSON.stringify({ type: 'auth_ok', user: { uid: user.uid, role: user.role } }));
        broadcastPresence();
      } catch {
        clearTimeout(authTimeout);
        ws.close(4001, 'Unauthorized');
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (registered) {
        clients.delete(registered);
        broadcastPresence();
      }
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      if (registered) {
        clients.delete(registered);
      }
    });
  });

  const interval = setInterval(() => {
    for (const c of clients) {
      if (!c.isAlive) {
        clients.delete(c);
        c.ws.terminate();
        continue;
      }
      c.isAlive = false;
      c.ws.ping();
    }
  }, 30000);

  wss.on('close', () => clearInterval(interval));
  return wss;
}

export function getActivePresence() {
  const unique = new Map<string, { uid: string; displayName: string; role: string }>();
  for (const c of clients) {
    unique.set(c.uid, { uid: c.uid, displayName: c.displayName, role: c.role });
  }
  return Array.from(unique.values());
}

export function broadcastPresence() {
  const users = getActivePresence();
  broadcastEvent({
    type: 'presence',
    payload: { count: users.length, users },
    timestamp: new Date().toISOString(),
  });
}

export function broadcastEvent(event: Omit<RealtimeEvent, 'timestamp'> & { timestamp?: string }) {
  const frame = JSON.stringify({
    ...event,
    timestamp: event.timestamp ?? new Date().toISOString(),
  });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(frame);
    }
  }
}
