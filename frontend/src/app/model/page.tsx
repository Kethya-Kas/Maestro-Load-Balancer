"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Header from "@/components/layout/Header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ScatterChart,
  Scatter,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { useLiveState } from "@/lib/ws-provider";
import { api } from "@/lib/api";
import type { RoutingDecision } from "@/lib/types";

const PALETTE = [
  "hsl(221, 83%, 53%)",
  "hsl(142, 71%, 45%)",
  "hsl(38, 92%, 50%)",
  "hsl(340, 82%, 52%)",
  "hsl(262, 83%, 58%)",
];

export default function ModelPage() {
  const { data } = useLiveState();
  const [decisions, setDecisions] = useState<RoutingDecision[]>([]);
  const loadedRef = useRef(false);

  useEffect(() => {
    api
      .listDecisions(500)
      .then((d) => {
        setDecisions(d);
        loadedRef.current = true;
      })
      .catch(() => { loadedRef.current = true; });
  }, []);

  // Merge live decisions
  useEffect(() => {
    if (!data?.recentDecisions.length || !loadedRef.current) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing external WS data
    setDecisions((prev) => {
      const existing = new Set(prev.map((d) => `${d.timestamp}-${d.backend}`));
      const fresh = data.recentDecisions.filter(
        (d) => !existing.has(`${d.timestamp}-${d.backend}`),
      );
      if (!fresh.length) return prev;
      return [...fresh, ...prev].slice(0, 500);
    });
  }, [data?.recentDecisions]);

  // Only use decisions where actual latency is available
  const withActual = useMemo(
    () => decisions.filter((d) => d.actualLatencyMs > 0),
    [decisions],
  );

  // Scatter plot data: predicted vs actual
  const scatterData = useMemo(
    () =>
      withActual.map((d) => ({
        predicted: Math.round(d.predictedLatency * 10) / 10,
        actual: Math.round(d.actualLatencyMs * 10) / 10,
        backend: d.backend,
      })),
    [withActual],
  );

  // Error over time (sorted by timestamp ascending)
  const errorOverTime = useMemo(() => {
    const sorted = [...withActual].sort((a, b) => a.timestamp - b.timestamp);
    return sorted.map((d) => ({
      time: new Date(d.timestamp * 1000).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
      error: Math.round((d.actualLatencyMs - d.predictedLatency) * 10) / 10,
      absError: Math.round(Math.abs(d.actualLatencyMs - d.predictedLatency) * 10) / 10,
    }));
  }, [withActual]);

  // Per-backend accuracy
  const perBackend = useMemo(() => {
    const groups: Record<string, { totalAbsError: number; count: number }> = {};
    for (const d of withActual) {
      if (!groups[d.backend]) groups[d.backend] = { totalAbsError: 0, count: 0 };
      groups[d.backend].totalAbsError += Math.abs(d.actualLatencyMs - d.predictedLatency);
      groups[d.backend].count++;
    }
    return Object.entries(groups)
      .map(([name, { totalAbsError, count }]) => ({
        name: name.toUpperCase(),
        avgError: Math.round((totalAbsError / count) * 10) / 10,
        count,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [withActual]);

  const tooltipStyle = {
    backgroundColor: "hsl(var(--card))",
    border: "1px solid hsl(var(--border))",
    borderRadius: "0.5rem",
    fontSize: 12,
  };

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Model Performance</h2>
          <p className="text-sm text-muted-foreground">
            Comparing predicted vs actual latency to evaluate model accuracy.
            {withActual.length > 0
              ? ` ${withActual.length} decisions with measured latency.`
              : " Waiting for decisions with actual latency data..."}
          </p>
        </div>

        {withActual.length === 0 ? (
          <Card>
            <CardContent className="flex h-64 items-center justify-center">
              <p className="text-muted-foreground">
                No decisions with actual latency yet. Send requests through the load balancer to generate data.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Predicted vs Actual Scatter */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Predicted vs Actual Latency</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[360px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis
                        dataKey="predicted"
                        name="Predicted"
                        unit=" ms"
                        tick={{ fontSize: 11 }}
                        label={{ value: "Predicted (ms)", position: "insideBottom", offset: -2, fontSize: 11 }}
                      />
                      <YAxis
                        dataKey="actual"
                        name="Actual"
                        unit=" ms"
                        tick={{ fontSize: 11 }}
                        label={{ value: "Actual (ms)", angle: -90, position: "insideLeft", offset: 10, fontSize: 11 }}
                      />
                      <Tooltip cursor={{ strokeDasharray: "3 3" }} contentStyle={tooltipStyle} />
                      <ReferenceLine
                        segment={[
                          { x: 0, y: 0 },
                          {
                            x: Math.max(...scatterData.map((d) => Math.max(d.predicted, d.actual)), 100),
                            y: Math.max(...scatterData.map((d) => Math.max(d.predicted, d.actual)), 100),
                          },
                        ]}
                        stroke="hsl(var(--muted-foreground))"
                        strokeDasharray="4 4"
                        label={{ value: "Perfect", position: "end", fontSize: 10 }}
                      />
                      <Scatter
                        data={scatterData}
                        fill={PALETTE[0]}
                        fillOpacity={0.7}
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Prediction Error Over Time */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Prediction Error Over Time</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={errorOverTime} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        label={{ value: "Error (ms)", angle: -90, position: "insideLeft", offset: 10, fontSize: 11 }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
                      <Line
                        type="monotone"
                        dataKey="error"
                        name="Error (actual - predicted)"
                        stroke={PALETTE[0]}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="absError"
                        name="Absolute Error"
                        stroke={PALETTE[2]}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        activeDot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>

            {/* Per-Backend Accuracy */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Avg Prediction Error by Backend</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={perBackend} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        label={{ value: "Avg |Error| (ms)", angle: -90, position: "insideLeft", offset: 10, fontSize: 11 }}
                      />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar
                        dataKey="avgError"
                        name="Avg |Error|"
                        fill={PALETTE[0]}
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </>
  );
}
