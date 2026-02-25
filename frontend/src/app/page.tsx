"use client";

import { useEffect, useState } from "react";
import Header from "@/components/layout/Header";
import MetricsOverview from "@/components/dashboard/MetricsOverview";
import BackendMetrics from "@/components/dashboard/BackendMetrics";
import BackendStatusCards from "@/components/dashboard/BackendStatusCards";
import LiveFeed from "@/components/dashboard/LiveFeed";
import {
  generateBackends,
  generateLatencyHistory,
  generateDecisions,
} from "@/lib/mock-data";
import type { Backend, LatencyDataPoint, RoutingDecision } from "@/lib/types";

export default function DashboardPage() {
  const [backends, setBackends] = useState<Backend[]>([]);
  const [latencyHistory, setLatencyHistory] = useState<LatencyDataPoint[]>([]);
  const [decisions, setDecisions] = useState<RoutingDecision[]>([]);
  const [totalRequests, setTotalRequests] = useState(0);

  useEffect(() => {
    setBackends(generateBackends());
    setLatencyHistory(generateLatencyHistory(30));
    setDecisions(generateDecisions(20));
    setTotalRequests(847);
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      const newBackends = generateBackends();
      setBackends(newBackends);

      setLatencyHistory((prev) => {
        const now = new Date();
        const point: LatencyDataPoint = {
          time: now.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          }),
          a: newBackends.find((b) => b.name === "a")!.metrics.predictedLatency,
          b: newBackends.find((b) => b.name === "b")!.metrics.predictedLatency,
          c: newBackends.find((b) => b.name === "c")!.metrics.predictedLatency,
        };
        const next = [...prev, point];
        return next.length > 40 ? next.slice(next.length - 40) : next;
      });

      setDecisions((prev) => {
        const best = newBackends.reduce((a, b) =>
          a.metrics.predictedLatency < b.metrics.predictedLatency ? a : b,
        );
        const decision: RoutingDecision = {
          timestamp: Math.floor(Date.now() / 1000),
          backend: best.name,
          cpu: best.metrics.cpu,
          queueDepth: best.metrics.queueDepth,
          memory: best.metrics.memory,
          storage: best.metrics.storage,
          predictedLatency: best.metrics.predictedLatency,
        };
        const next = [decision, ...prev];
        return next.slice(0, 30);
      });

      setTotalRequests((prev) => prev + 1);
    }, 2000);

    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <Header connected={false} />
      <main className="space-y-6 p-6">
        <MetricsOverview backends={backends} totalRequests={totalRequests} />
        <BackendStatusCards backends={backends} />
        <BackendMetrics data={latencyHistory} />
        <LiveFeed decisions={decisions} />
      </main>
    </>
  );
}
