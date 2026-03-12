"use client";

import { useEffect, useMemo, useState } from "react";
import Header from "@/components/layout/Header";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ArrowUpDown, Search } from "lucide-react";
import { useLiveState } from "@/lib/ws-provider";
import { api } from "@/lib/api";
import type { RoutingDecision } from "@/lib/types";

type SortField = "timestamp" | "backend" | "cpu" | "queueDepth" | "memory" | "predictedLatency";
type SortDir = "asc" | "desc";

const BACKEND_BADGE: Record<string, "default" | "secondary" | "outline"> = {
  a: "default",
  b: "secondary",
  c: "outline",
};

export default function RoutingPage() {
  const { data } = useLiveState();
  const [decisions, setDecisions] = useState<RoutingDecision[]>([]);
  const [search, setSearch] = useState("");
  const [backendFilter, setBackendFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("timestamp");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [loaded, setLoaded] = useState(false);

  // Load full history from REST on mount.
  useEffect(() => {
    api.listDecisions(500).then((d) => {
      setDecisions(d);
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  // Merge new decisions from WebSocket.
  useEffect(() => {
    if (!data?.recentDecisions.length || !loaded) return;

    setDecisions((prev) => {
      const existing = new Set(prev.map((d) => `${d.timestamp}-${d.backend}`));
      const fresh = data.recentDecisions.filter(
        (d) => !existing.has(`${d.timestamp}-${d.backend}`),
      );
      if (!fresh.length) return prev;
      return [...fresh, ...prev].slice(0, 500);
    });
  }, [data?.recentDecisions, loaded]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const filtered = useMemo(() => {
    let result = decisions;

    if (backendFilter !== "all") {
      result = result.filter((d) => d.backend === backendFilter);
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (d) =>
          d.backend.toLowerCase().includes(q) ||
          d.predictedLatency.toFixed(1).includes(q) ||
          new Date(d.timestamp * 1000).toLocaleTimeString().includes(q),
      );
    }

    result = [...result].sort((a, b) => {
      const va = a[sortField];
      const vb = b[sortField];
      if (typeof va === "string" && typeof vb === "string") {
        return sortDir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      return sortDir === "asc" ? (va as number) - (vb as number) : (vb as number) - (va as number);
    });

    return result;
  }, [decisions, backendFilter, search, sortField, sortDir]);

  const SortableHead = ({ field, children }: { field: SortField; children: React.ReactNode }) => (
    <TableHead>
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3 h-8 gap-1 text-xs font-medium"
        onClick={() => toggleSort(field)}
      >
        {children}
        <ArrowUpDown className="h-3 w-3" />
      </Button>
    </TableHead>
  );

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Routing Log</h2>
          <p className="text-sm text-muted-foreground">
            Full history of AI routing decisions. New entries stream in via WebSocket.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by backend, time, latency..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={backendFilter} onValueChange={setBackendFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="All backends" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Backends</SelectItem>
              <SelectItem value="a">Backend A</SelectItem>
              <SelectItem value="b">Backend B</SelectItem>
              <SelectItem value="c">Backend C</SelectItem>
            </SelectContent>
          </Select>
          <span className="ml-auto text-sm text-muted-foreground">
            {filtered.length} decisions
          </span>
        </div>

        <Card>
          <CardHeader className="pb-0">
            <CardTitle className="text-base">Decision History</CardTitle>
          </CardHeader>
          <CardContent className="p-0 pt-2">
            <ScrollArea className="h-[calc(100vh-320px)]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortableHead field="timestamp">Timestamp</SortableHead>
                    <SortableHead field="backend">Backend</SortableHead>
                    <SortableHead field="cpu">CPU</SortableHead>
                    <SortableHead field="queueDepth">Queue</SortableHead>
                    <SortableHead field="memory">Memory</SortableHead>
                    <TableHead className="text-right">Storage</TableHead>
                    <SortableHead field="predictedLatency">Predicted Latency</SortableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((d, i) => {
                    const time = new Date(d.timestamp * 1000);
                    return (
                      <TableRow key={`${d.timestamp}-${d.backend}-${i}`}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {time.toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant={BACKEND_BADGE[d.backend] ?? "secondary"}>
                            {d.backend.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {(d.cpu * 100).toFixed(0)}%
                        </TableCell>
                        <TableCell className="font-mono text-sm">{d.queueDepth}</TableCell>
                        <TableCell className="font-mono text-sm">
                          {(d.memory * 100).toFixed(0)}%
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {(d.storage * 100).toFixed(0)}%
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
      </main>
    </>
  );
}
