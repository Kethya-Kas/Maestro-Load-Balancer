"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { LiveState } from "./types";

export type ConnectionStatus = "connected" | "disconnected" | "reconnecting";

interface WSContextValue {
  data: LiveState | null;
  connected: boolean;
  status: ConnectionStatus;
}

const WSContext = createContext<WSContextValue>({
  data: null,
  connected: false,
  status: "disconnected",
});

export const useLiveState = () => useContext(WSContext);

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8080/ws";
const MAX_RETRY_MS = 10_000;

export function WSProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<LiveState | null>(null);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const wsRef = useRef<WebSocket | null>(null);
  const retries = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;

    function connect() {
      if (!alive.current) return;

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setStatus("connected");
        retries.current = 0;
      };

      ws.onmessage = (e) => {
        try {
          setData(JSON.parse(e.data));
        } catch {
          // discard malformed frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!alive.current) {
          setStatus("disconnected");
          return;
        }
        setStatus("reconnecting");
        const delay = Math.min(1000 * 2 ** retries.current, MAX_RETRY_MS);
        retries.current++;
        setTimeout(connect, delay);
      };

      ws.onerror = () => ws.close();
    }

    connect();

    return () => {
      alive.current = false;
      wsRef.current?.close();
    };
  }, []);

  return (
    <WSContext.Provider value={{ data, connected, status }}>
      {children}
    </WSContext.Provider>
  );
}
