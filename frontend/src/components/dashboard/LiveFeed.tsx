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
  a: "default",
  b: "secondary",
  c: "outline",
};

interface LiveFeedProps {
  decisions: RoutingDecision[];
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
                <TableHead className="w-[140px]">Time</TableHead>
                <TableHead>Backend</TableHead>
                <TableHead className="text-right">CPU</TableHead>
                <TableHead className="text-right">Queue</TableHead>
                <TableHead className="text-right">Memory</TableHead>
                <TableHead className="text-right">Predicted Latency</TableHead>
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
                    <TableCell className="text-right font-mono text-sm">
                      {(d.cpu * 100).toFixed(0)}%
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {d.queueDepth}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {(d.memory * 100).toFixed(0)}%
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold">
                      {d.predictedLatency.toFixed(1)} ms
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
