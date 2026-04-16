"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { RoutingDecision } from "@/lib/types";

const BACKEND_COLORS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  backend1: "default",
  backend2: "secondary",
  backend3: "outline",
  a: "default",
  b: "secondary",
  c: "outline",
};

interface LiveFeedProps {
  decisions: RoutingDecision[];
}

function LatencyCell({ predicted, actual }: { predicted: number; actual: number }) {
  if (!actual) return <span className="font-mono text-sm font-semibold">{predicted.toFixed(1)} ms</span>;
  const diff = actual - predicted;
  const color = Math.abs(diff) < 10 ? "text-green-500" : Math.abs(diff) < 25 ? "text-yellow-500" : "text-red-500";
  return (
    <span className="font-mono text-sm font-semibold">
      {actual.toFixed(0)} ms{" "}
      <span className={`text-xs font-normal ${color}`}>
        ({diff >= 0 ? "+" : ""}{diff.toFixed(0)})
      </span>
    </span>
  );
}

export default function LiveFeed({ decisions }: LiveFeedProps) {
  return (
    <Card className="col-span-full">
      <CardHeader>
        <CardTitle className="text-base">Recent Routing Decisions</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <ScrollArea className="h-[340px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[130px]">Time</TableHead>
                <TableHead>Backend</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead className="text-right">CPU</TableHead>
                <TableHead className="text-right">Queue</TableHead>
                <TableHead className="text-right">Memory</TableHead>
                <TableHead className="text-right">Predicted</TableHead>
                <TableHead className="text-right">Actual (Δ)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {decisions.map((d, i) => {
                const time = new Date(d.timestamp * 1000);
                return (
                  <TableRow key={`${d.timestamp}-${i}`}>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {time.toLocaleTimeString()}
                    </TableCell>
                    <TableCell>
                      <Badge variant={BACKEND_COLORS[d.backend] ?? "secondary"}>
                        {d.backend.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={d.mode === "ai" ? "default" : "outline"} className={d.mode === "ai" ? "bg-violet-600 text-white" : ""}>
                        {d.mode === "ai" ? "AI" : "RR"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {(d.cpu * 100).toFixed(0)}%
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {d.queueDepth}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {(d.memory * 100).toFixed(0)}%
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {d.predictedLatency.toFixed(1)} ms
                    </TableCell>
                    <TableCell className="text-right">
                      <LatencyCell predicted={d.predictedLatency} actual={d.actualLatencyMs} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

