"use client";

import { useState } from "react";
import Header from "@/components/layout/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Trash2, RefreshCw } from "lucide-react";
import { useLiveState } from "@/lib/ws-provider";
import { api } from "@/lib/api";

function MetricBar({ label, value }: { label: string; value: number }) {
  const pct = Math.min(value * 100, 100);
  const color = pct > 75 ? "bg-red-500" : pct > 50 ? "bg-yellow-500" : "bg-green-500";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-mono font-medium">{pct.toFixed(0)}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function BackendsPage() {
  const { data, connected } = useLiveState();
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [pending, setPending] = useState(false);

  const backends = data?.backends ?? [];

  const addBackend = async () => {
    const name = newName.trim().toLowerCase();
    const url = newUrl.trim();
    if (!name || !url) return;

    setPending(true);
    try {
      await api.addBackend(name, url);
      setNewName("");
      setNewUrl("");
    } catch (err) {
      console.error("failed to add backend:", err);
    } finally {
      setPending(false);
    }
  };

  const removeBackend = async (name: string) => {
    try {
      await api.removeBackend(name);
    } catch (err) {
      console.error("failed to remove backend:", err);
    }
  };

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Backend Management</h2>
          <p className="text-sm text-muted-foreground">
            Add, remove, and monitor backend servers in the load balancer pool.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Add Backend</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  placeholder="e.g. d"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-32"
                  disabled={!connected}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="url">URL</Label>
                <Input
                  id="url"
                  placeholder="http://localhost:9004"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  className="w-72"
                  disabled={!connected}
                />
              </div>
              <Button onClick={addBackend} disabled={!connected || pending} className="gap-1.5">
                <Plus className="h-4 w-4" />
                {pending ? "Adding..." : "Add"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Active Backends ({backends.length})
            </CardTitle>
            {connected && (
              <Badge variant="outline" className="gap-1">
                <RefreshCw className="h-3 w-3 animate-spin" />
                Live
              </Badge>
            )}
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>URL</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">CPU</TableHead>
                  <TableHead className="text-right">Memory</TableHead>
                  <TableHead className="text-right">Queue</TableHead>
                  <TableHead className="text-right">Latency</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {backends.map((b) => {
                  const healthy = b.metrics.cpu < 0.85 && b.metrics.memory < 0.85;
                  return (
                    <TableRow key={b.name}>
                      <TableCell className="font-semibold">{b.name.toUpperCase()}</TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">{b.url}</TableCell>
                      <TableCell>
                        <Badge variant={healthy ? "default" : "destructive"}>
                          {healthy ? "Healthy" : "Stressed"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        {(b.metrics.cpu * 100).toFixed(0)}%
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        {(b.metrics.memory * 100).toFixed(0)}%
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">{b.metrics.queueDepth}</TableCell>
                      <TableCell className="text-right font-mono text-sm font-semibold">
                        {b.metrics.predictedLatency.toFixed(1)} ms
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => removeBackend(b.name)}
                          disabled={!connected}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <div>
          <h3 className="mb-4 text-lg font-semibold">Detailed Metrics</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {backends.map((b) => {
              const healthy = b.metrics.cpu < 0.85 && b.metrics.memory < 0.85;
              return (
                <Card key={`detail-${b.name}`}>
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
                      <span className="text-muted-foreground">Storage</span>
                      <span className="font-mono font-medium">{(b.metrics.storage * 100).toFixed(0)}%</span>
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium">Predicted Latency</span>
                      <span className="font-mono font-bold">{b.metrics.predictedLatency.toFixed(1)} ms</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </main>
    </>
  );
}
