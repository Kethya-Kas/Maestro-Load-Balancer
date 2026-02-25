"use client";

import { useState } from "react";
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
import { MOCK_WEIGHTS } from "@/lib/mock-data";
import type { ModelWeights } from "@/lib/types";

const DEFAULTS: ModelWeights = { ...MOCK_WEIGHTS };

const SAMPLE_BACKENDS = [
  { name: "a", cpu: 0.25, queue: 2, memory: 0.3, storage: 0.4 },
  { name: "b", cpu: 0.55, queue: 5, memory: 0.5, storage: 0.4 },
  { name: "c", cpu: 0.75, queue: 8, memory: 0.65, storage: 0.4 },
];

function predictWith(w: ModelWeights, cpu: number, queue: number, memory: number, storage: number) {
  return w.base + cpu * w.cpuFactor + queue * w.queueFactor + memory * w.memoryFactor + storage * w.storageFactor;
}

export default function SettingsPage() {
  const [weights, setWeights] = useState<ModelWeights>({ ...DEFAULTS });
  const [saved, setSaved] = useState(false);

  const update = (key: keyof ModelWeights, value: number) => {
    setWeights((prev) => ({ ...prev, [key]: value }));
    setSaved(false);
  };

  const reset = () => {
    setWeights({ ...DEFAULTS });
    setSaved(false);
  };

  const save = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const sliders: { key: keyof ModelWeights; label: string; min: number; max: number; step: number; description: string }[] = [
    { key: "base", label: "Base Latency (ms)", min: 0, max: 100, step: 1, description: "Minimum predicted latency regardless of metrics" },
    { key: "cpuFactor", label: "CPU Factor", min: 0, max: 500, step: 5, description: "Weight of CPU utilization in latency prediction" },
    { key: "queueFactor", label: "Queue Factor", min: 0, max: 50, step: 1, description: "Weight of queue depth in latency prediction" },
    { key: "memoryFactor", label: "Memory Factor", min: 0, max: 200, step: 5, description: "Weight of memory utilization in latency prediction" },
    { key: "storageFactor", label: "Storage Factor", min: 0, max: 100, step: 1, description: "Weight of storage utilization in latency prediction" },
  ];

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Model Settings</h2>
          <p className="text-sm text-muted-foreground">
            Adjust the prediction model weights. Changes are previewed instantly below.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Weight Sliders */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="text-base">Model Weights</CardTitle>
              <Badge variant="outline" className="font-mono text-xs">
                latency = base + cpu*F1 + queue*F2 + mem*F3 + stor*F4
              </Badge>
            </CardHeader>
            <CardContent className="space-y-6">
              {sliders.map((s) => (
                <div key={s.key} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>{s.label}</Label>
                    <span className="font-mono text-sm font-semibold">
                      {weights[s.key]}
                    </span>
                  </div>
                  <Slider
                    value={[weights[s.key]]}
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    onValueChange={([v]) => update(s.key, v)}
                  />
                  <p className="text-xs text-muted-foreground">{s.description}</p>
                </div>
              ))}

              <Separator />

              <div className="flex items-center gap-3">
                <Button onClick={save} className="gap-1.5">
                  <Save className="h-4 w-4" />
                  {saved ? "Saved!" : "Apply Weights"}
                </Button>
                <Button variant="outline" onClick={reset} className="gap-1.5">
                  <RotateCcw className="h-4 w-4" />
                  Reset Defaults
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Live Preview */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Prediction Preview</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Using sample backend metrics to preview how your weight changes affect predicted latency.
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Backend</TableHead>
                    <TableHead className="text-right">CPU</TableHead>
                    <TableHead className="text-right">Queue</TableHead>
                    <TableHead className="text-right">Memory</TableHead>
                    <TableHead className="text-right">Default</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="text-right">Diff</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {SAMPLE_BACKENDS.map((b) => {
                    const defaultLatency = predictWith(DEFAULTS, b.cpu, b.queue, b.memory, b.storage);
                    const newLatency = predictWith(weights, b.cpu, b.queue, b.memory, b.storage);
                    const diff = newLatency - defaultLatency;
                    return (
                      <TableRow key={b.name}>
                        <TableCell className="font-semibold">{b.name.toUpperCase()}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {(b.cpu * 100).toFixed(0)}%
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">{b.queue}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {(b.memory * 100).toFixed(0)}%
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-muted-foreground">
                          {defaultLatency.toFixed(1)} ms
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm font-semibold">
                          {newLatency.toFixed(1)} ms
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          <span
                            className={
                              diff > 0
                                ? "text-red-500"
                                : diff < 0
                                  ? "text-green-500"
                                  : "text-muted-foreground"
                            }
                          >
                            {diff > 0 ? "+" : ""}
                            {diff.toFixed(1)} ms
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
                    {(() => {
                      let best = SAMPLE_BACKENDS[0];
                      let bestLatency = predictWith(weights, best.cpu, best.queue, best.memory, best.storage);
                      for (const b of SAMPLE_BACKENDS) {
                        const l = predictWith(weights, b.cpu, b.queue, b.memory, b.storage);
                        if (l < bestLatency) {
                          best = b;
                          bestLatency = l;
                        }
                      }
                      return best.name.toUpperCase();
                    })()}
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
