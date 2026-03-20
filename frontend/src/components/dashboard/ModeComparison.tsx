"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowDown, ArrowUp, Minus, BarChart3 } from "lucide-react";
import type { ModeStats } from "@/lib/types";

interface ModeComparisonProps {
  comparison: Record<string, ModeStats>;
}

function fmt(v: number | undefined) {
  if (v == null || v === 0) return "—";
  return `${v.toFixed(1)} ms`;
}

function ImprovementBadge({ rr, ai, invert }: { rr: number; ai: number; invert?: boolean }) {
  if (!rr || !ai) return <span className="text-xs text-muted-foreground">—</span>;
  const diff = ((rr - ai) / rr) * 100;
  const improved = invert ? diff < 0 : diff > 0;
  const neutral = Math.abs(diff) < 1;

  if (neutral) {
    return (
      <Badge variant="outline" className="gap-1 text-xs font-mono">
        <Minus className="h-3 w-3" />
        ~0%
      </Badge>
    );
  }

  return (
    <Badge
      variant={improved ? "default" : "destructive"}
      className={`gap-1 text-xs font-mono ${improved ? "bg-green-600 text-white" : ""}`}
    >
      {improved ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />}
      {Math.abs(diff).toFixed(1)}%
    </Badge>
  );
}

const METRICS: { key: keyof ModeStats; label: string; desc: string }[] = [
  { key: "requests", label: "Requests", desc: "Total routed" },
  { key: "avgLatencyMs", label: "Avg Latency", desc: "Mean response time" },
  { key: "p50LatencyMs", label: "P50 Latency", desc: "Median response time" },
  { key: "p95LatencyMs", label: "P95 Latency", desc: "95th percentile" },
  { key: "p99LatencyMs", label: "P99 Latency", desc: "99th percentile" },
  { key: "minLatencyMs", label: "Min Latency", desc: "Best response time" },
  { key: "maxLatencyMs", label: "Max Latency", desc: "Worst response time" },
  { key: "avgPredErrorMs", label: "Avg Prediction Error", desc: "Predicted vs actual" },
];

export default function ModeComparison({ comparison }: ModeComparisonProps) {
  const rr = comparison?.["round-robin"];
  const ai = comparison?.["ai"];
  const hasData = (rr && rr.requests > 0) || (ai && ai.requests > 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4" />
          Round-Robin vs AI Comparison
        </CardTitle>
        {hasData && (
          <Badge variant="outline" className="text-xs">
            {(rr?.requests ?? 0) + (ai?.requests ?? 0)} total decisions
          </Badge>
        )}
      </CardHeader>

      <CardContent>
        {!hasData ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            No routing decisions yet. Start the stack and generate traffic to see a comparison.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="text-left py-2 pr-4 font-medium">Metric</th>
                  <th className="text-right py-2 px-3 font-medium">⚖️ Round-Robin</th>
                  <th className="text-right py-2 px-3 font-medium">🤖 AI</th>
                  <th className="text-right py-2 pl-3 font-medium">Improvement</th>
                </tr>
              </thead>
              <tbody>
                {METRICS.map(({ key, label, desc }) => {
                  const rrVal = rr ? (rr[key] as number) : 0;
                  const aiVal = ai ? (ai[key] as number) : 0;
                  const isCount = key === "requests";

                  return (
                    <tr key={key} className="border-b last:border-0 hover:bg-muted/50">
                      <td className="py-2.5 pr-4">
                        <div className="font-medium">{label}</div>
                        <div className="text-xs text-muted-foreground">{desc}</div>
                      </td>
                      <td className="text-right py-2.5 px-3 font-mono tabular-nums">
                        {isCount ? (rrVal || "—") : fmt(rrVal)}
                      </td>
                      <td className="text-right py-2.5 px-3 font-mono tabular-nums">
                        {isCount ? (aiVal || "—") : fmt(aiVal)}
                      </td>
                      <td className="text-right py-2.5 pl-3">
                        {isCount ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <ImprovementBadge rr={rrVal} ai={aiVal} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
