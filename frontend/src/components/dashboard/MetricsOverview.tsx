"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Server, Activity, Clock, Layers } from "lucide-react";
import type { Backend } from "@/lib/types";

interface MetricsOverviewProps {
  backends: Backend[];
  totalRequests: number;
  configuredBackends?: number;
  mode?: string;
}

export default function MetricsOverview({ backends, totalRequests, configuredBackends, mode }: MetricsOverviewProps) {
  const avgLatency =
    backends.length > 0
      ? backends.reduce((sum, b) => sum + b.metrics.predictedLatency, 0) / backends.length
      : 0;

  const avgCpu =
    backends.length > 0
      ? backends.reduce((sum, b) => sum + b.metrics.cpu, 0) / backends.length
      : 0;

  const totalQueue = backends.reduce((sum, b) => sum + b.metrics.queueDepth, 0);

  const cards = [
    {
      title: "Active Backends",
      value: backends.length,
      subtitle: `of ${configuredBackends ?? backends.length} configured`,
      icon: Server,
    },
    {
      title: "Total Requests",
      value: totalRequests.toLocaleString(),
      subtitle: "since startup",
      icon: Activity,
    },
    {
      title: "Avg Predicted Latency",
      value: `${avgLatency.toFixed(1)} ms`,
      subtitle: "across all backends",
      icon: Clock,
    },
    {
      title: "Avg CPU / Queue",
      value: `${(avgCpu * 100).toFixed(0)}%`,
      subtitle: `${totalQueue} total queued`,
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-3">
      {mode && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Routing mode:</span>
          <Badge
            variant={mode === "ai" ? "default" : "outline"}
            className={mode === "ai" ? "bg-violet-600 text-white" : ""}
          >
            {mode === "ai" ? "🤖 AI (XGBoost)" : "⚖️ Round-Robin"}
          </Badge>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {card.title}
              </CardTitle>
              <card.icon className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{card.value}</div>
            <p className="text-xs text-muted-foreground">{card.subtitle}</p>
          </CardContent>
        </Card>
      ))}
      </div>
    </div>
  );
}
