"use client";

import { useEffect, useState } from "react";
import Header from "@/components/layout/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Save, RotateCcw } from "lucide-react";
import { useLiveState } from "@/lib/ws-provider";
import { api } from "@/lib/api";
import type { ModelWeights } from "@/lib/types";

const DEFAULTS: ModelWeights = {
  base: 20,
  cpuFactor: 200,
  queueFactor: 10,
  memoryFactor: 50,
  storageFactor: 30,
};

const SAMPLE_BACKENDS = [
  { name: "a", cpu: 0.25, queue: 2, memory: 0.3, storage: 0.4 },
  { name: "b", cpu: 0.55, queue: 5, memory: 0.5, storage: 0.4 },
  { name: "c", cpu: 0.75, queue: 8, memory: 0.65, storage: 0.4 },
];

function predict(w: ModelWeights, cpu: number, queue: number, memory: number, storage: number) {
  return w.base + cpu * w.cpuFactor + queue * w.queueFactor + memory * w.memoryFactor + storage * w.storageFactor;
}

const SLIDERS: { key: keyof ModelWeights; label: string; min: number; max: number; step: number; desc: string }[] = [
  { key: "base", label: "Base Latency (ms)", min: 0, max: 100, step: 1, desc: "Minimum predicted latency regardless of metrics" },
  { key: "cpuFactor", label: "CPU Factor", min: 0, max: 500, step: 5, desc: "How much CPU utilization affects prediction" },
  { key: "queueFactor", label: "Queue Factor", min: 0, max: 50, step: 1, desc: "How much queue depth affects prediction" },
  { key: "memoryFactor", label: "Memory Factor", min: 0, max: 200, step: 5, desc: "How much memory utilization affects prediction" },
  { key: "storageFactor", label: "Storage Factor", min: 0, max: 100, step: 1, desc: "How much storage utilization affects prediction" },
];

export default function SettingsPage() {
  const { data, connected } = useLiveState();
  const [weights, setWeights] = useState<ModelWeights>({ ...DEFAULTS });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Sync with live weights when they first arrive.
  useEffect(() => {
    if (data?.weights) {
      setWeights(data.weights);
    }
  }, [data?.weights]);

  const update = (key: keyof ModelWeights, value: number) => {
    setWeights((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const reset = () => {
    setWeights({ ...DEFAULTS });
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    try {
      const result = await api.updateWeights(weights);
      setWeights(result);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      console.error("failed to save weights:", err);
    } finally {
      setSaving(false);
    }
  };

  const liveWeights = data?.weights ?? DEFAULTS;

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Model Settings</h2>
          <p className="text-sm text-muted-foreground">
            Adjust the prediction model weights. Changes are previewed locally then pushed to the load balancer.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Model Weights</CardTitle>
              <Badge variant="outline" className="font-mono text-xs">
                latency = base + cpu*F1 + queue*F2 + mem*F3 + stor*F4
              </Badge>
            </CardHeader>
            <CardContent className="space-y-6">
              {SLIDERS.map((s) => (
                <div key={s.key} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>{s.label}</Label>
                    <span className="font-mono text-sm font-semibold">{weights[s.key]}</span>
                  </div>
                  <Slider
                    value={[weights[s.key]]}
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    onValueChange={([v]) => update(s.key, v)}
                  />
                  <p className="text-xs text-muted-foreground">{s.desc}</p>
                </div>
              ))}

              <Separator />

              <div className="flex items-center gap-3">
                <Button onClick={save} disabled={!connected || saving} className="gap-1.5">
                  <Save className="h-4 w-4" />
                  {saved ? "Saved!" : saving ? "Saving..." : "Apply Weights"}
                </Button>
                <Button variant="outline" onClick={reset} className="gap-1.5">
                  <RotateCcw className="h-4 w-4" />
                  Reset Defaults
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Prediction Preview</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Comparing your local adjustments against the weights currently running on the load balancer.
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Backend</TableHead>
                    <TableHead className="text-right">CPU</TableHead>
                    <TableHead className="text-right">Queue</TableHead>
                    <TableHead className="text-right">Memory</TableHead>
                    <TableHead className="text-right">Current</TableHead>
                    <TableHead className="text-right">Preview</TableHead>
                    <TableHead className="text-right">Diff</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {SAMPLE_BACKENDS.map((b) => {
                    const current = predict(liveWeights, b.cpu, b.queue, b.memory, b.storage);
                    const preview = predict(weights, b.cpu, b.queue, b.memory, b.storage);
                    const diff = preview - current;
                    return (
                      <TableRow key={b.name}>
                        <TableCell className="font-semibold">{b.name.toUpperCase()}</TableCell>
                        <TableCell className="text-right font-mono text-sm">{(b.cpu * 100).toFixed(0)}%</TableCell>
                        <TableCell className="text-right font-mono text-sm">{b.queue}</TableCell>
                        <TableCell className="text-right font-mono text-sm">{(b.memory * 100).toFixed(0)}%</TableCell>
                        <TableCell className="text-right font-mono text-sm text-muted-foreground">
                          {current.toFixed(1)} ms
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold">
                          {preview.toFixed(1)} ms
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          <span className={diff > 0 ? "text-red-500" : diff < 0 ? "text-green-500" : "text-muted-foreground"}>
                            {diff > 0 ? "+" : ""}{diff.toFixed(1)} ms
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Separator />

              <div className="space-y-2">
                <h4 className="text-sm font-semibold">Routing Outcome</h4>
                <p className="text-sm text-muted-foreground">
                  With these weights, the model would route to{" "}
                  <Badge variant="default">
                    {SAMPLE_BACKENDS.reduce((best, b) =>
                      predict(weights, b.cpu, b.queue, b.memory, b.storage) <
                      predict(weights, best.cpu, best.queue, best.memory, best.storage)
                        ? b
                        : best,
                    ).name.toUpperCase()}
                  </Badge>{" "}
                  as the lowest-latency backend.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
