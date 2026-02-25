"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import type { Backend } from "@/lib/types";

interface BackendStatusCardsProps {
  backends: Backend[];
}

function MetricBar({ label, value, max = 1 }: { label: string; value: number; max?: number }) {
  const pct = Math.min((value / max) * 100, 100);
  const color =
    pct > 75 ? "bg-red-500" : pct > 50 ? "bg-yellow-500" : "bg-green-500";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium">{(value * 100).toFixed(0)}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function BackendStatusCards({ backends }: BackendStatusCardsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {backends.map((b) => {
        const healthy = b.metrics.cpu < 0.85 && b.metrics.memory < 0.85;
        return (
          <Card key={b.name}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-semibold">
                Backend {b.name.toUpperCase()}
              </CardTitle>
              <Badge variant={healthy ? "default" : "destructive"}>
                {healthy ? "Healthy" : "Stressed"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">{b.url}</p>
              <Separator />
              <MetricBar label="CPU" value={b.metrics.cpu} />
              <MetricBar label="Memory" value={b.metrics.memory} />
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Queue Depth</span>
                <span className="font-mono font-medium">{b.metrics.queueDepth}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Predicted Latency</span>
                <span className="font-mono font-semibold">
                  {b.metrics.predictedLatency.toFixed(1)} ms
                </span>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
