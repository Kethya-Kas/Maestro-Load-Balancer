"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Circle, Play, Square, Loader2 } from "lucide-react";
import { useLiveState } from "@/lib/ws-provider";
import type { ConnectionStatus } from "@/lib/ws-provider";

const STATUS_CONFIG: Record<ConnectionStatus, { variant: "default" | "secondary" | "outline"; color: string; label: string }> = {
  connected: { variant: "default", color: "text-green-400", label: "Live" },
  reconnecting: { variant: "outline", color: "text-yellow-400", label: "Reconnecting..." },
  disconnected: { variant: "secondary", color: "text-muted-foreground", label: "Disconnected" },
};

export default function Header() {
  const { status, connected } = useLiveState();
  const cfg = STATUS_CONFIG[status];
  const [busy, setBusy] = useState<"starting" | "stopping" | null>(null);
  const [lastMsg, setLastMsg] = useState<string | null>(null);

  async function handleStart() {
    setBusy("starting");
    setLastMsg(null);
    try {
      const res = await fetch("/api/lb", { method: "POST" });
      const json = await res.json();
      setLastMsg(json.ok ? "Stack started ✓" : `Error: ${json.error}`);
    } catch {
      setLastMsg("Failed to reach server");
    } finally {
      setBusy(null);
    }
  }

  async function handleStop() {
    setBusy("stopping");
    setLastMsg(null);
    try {
      const res = await fetch("/api/lb", { method: "DELETE" });
      const json = await res.json();
      setLastMsg(json.ok ? "Stack stopped ✓" : `Error: ${json.error}`);
    } catch {
      setLastMsg("Failed to reach server");
    } finally {
      setBusy(null);
    }
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/80 px-6 backdrop-blur">
      <h1 className="text-lg font-semibold">Load Balancer Dashboard</h1>

      <div className="flex items-center gap-3">
        {lastMsg && (
          <span className="text-xs text-muted-foreground">{lastMsg}</span>
        )}

        {!connected ? (
          <Button
            size="sm"
            variant="default"
            disabled={busy !== null}
            onClick={handleStart}
            className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
          >
            {busy === "starting" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            {busy === "starting" ? "Starting…" : "Start Stack"}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null}
            onClick={handleStop}
            className="gap-1.5 border-red-500 text-red-500 hover:bg-red-50 dark:hover:bg-red-950"
          >
            {busy === "stopping" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Square className="h-3.5 w-3.5 fill-current" />
            )}
            {busy === "stopping" ? "Stopping…" : "Stop Stack"}
          </Button>
        )}

        <Badge variant={cfg.variant} className="gap-1.5">
          <Circle className={`h-2 w-2 fill-current ${cfg.color}`} />
          {cfg.label}
        </Badge>
      </div>
    </header>
  );
}
