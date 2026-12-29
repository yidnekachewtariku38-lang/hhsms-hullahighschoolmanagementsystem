import { useEffect, useRef, useState } from 'react';
import { getIdToken } from '../lib/firebase.ts';

export interface RealtimeMessage {
  type: string;
  module?: string;
  action?: string;
  actor?: string;
  summary?: string;
  payload?: unknown;
  timestamp: string;
}

export function useRealtime(enabled: boolean, onEvent: (msg: RealtimeMessage) => void) {
  const [connected, setConnected] = useState(false);
  const [presenceCount, setPresenceCount] = useState(1);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | null = null;
    let disposed = false;
    let reconnectTimer: number | null = null;

    async function connect() {
      if (disposed || !navigator.onLine) return;
      try {
        const token = await getIdToken();
        if (!token || disposed) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/ws`);
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: 'auth', token }));
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as RealtimeMessage;
            if (msg.type === 'auth_ok') {
              setConnected(true);
            } else if (msg.type === 'presence') {
              const p = msg.payload as { count?: number };
              if (typeof p?.count === 'number') setPresenceCount(p.count);
            }
            onEventRef.current(msg);
          } catch {
            // ignore malformed frame
          }
        };
        ws.onclose = () => {
          setConnected(false);
          if (!disposed) {
            reconnectTimer = window.setTimeout(connect, 5000);
          }
        };
        ws.onerror = () => {
          setConnected(false);
        };
      } catch {
        setConnected(false);
      }
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [enabled]);

  return { connected, presenceCount };
}
