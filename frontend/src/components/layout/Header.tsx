"use client";

import { Badge } from "@/components/ui/badge";
import { Circle } from "lucide-react";
import { useLiveState } from "@/lib/ws-provider";
import type { ConnectionStatus } from "@/lib/ws-provider";

const STATUS_CONFIG: Record<ConnectionStatus, { variant: "default" | "secondary" | "outline"; color: string; label: string }> = {
  connected: { variant: "default", color: "text-green-400", label: "Live" },
  reconnecting: { variant: "outline", color: "text-yellow-400", label: "Reconnecting..." },
  disconnected: { variant: "secondary", color: "text-muted-foreground", label: "Disconnected" },
};

export default function Header() {
  const { status } = useLiveState();
  const cfg = STATUS_CONFIG[status];

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-background/80 px-6 backdrop-blur">
      <h1 className="text-lg font-semibold">Load Balancer Dashboard</h1>
      <Badge variant={cfg.variant} className="gap-1.5">
        <Circle className={`h-2 w-2 fill-current ${cfg.color}`} />
        {cfg.label}
      </Badge>
    </header>
  );
}
