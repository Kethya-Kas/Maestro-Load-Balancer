"use client";

import { useEffect, useMemo, useState } from "react";
import Header from "@/components/layout/Header";
import MetricsOverview from "@/components/dashboard/MetricsOverview";
import BackendMetrics from "@/components/dashboard/BackendMetrics";
import BackendStatusCards from "@/components/dashboard/BackendStatusCards";
import LiveFeed from "@/components/dashboard/LiveFeed";
import { useLiveState } from "@/lib/ws-provider";
import type { LatencyDataPoint } from "@/lib/types";

export default function DashboardPage() {
  const { data, connected } = useLiveState();
  const [history, setHistory] = useState<LatencyDataPoint[]>([]);

  const backendNames = useMemo(
    () => (data?.backends ?? []).map((b) => b.name).sort(),
    [data?.backends],
  );

  useEffect(() => {
    if (!data?.backends.length) return;

    const point: LatencyDataPoint = {
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    };
    for (const b of data.backends) {
      point[b.name] = Math.round(b.metrics.predictedLatency * 100) / 100;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing external WS data
    setHistory((prev) => [...prev, point].slice(-40));
  }, [data]);

  if (!data) {
    return (
      <>
        <Header />
        <main className="flex h-[calc(100vh-4rem)] items-center justify-center">
          <div className="text-center space-y-2">
            <p className="text-muted-foreground">
              {connected ? "Loading..." : "Waiting for load balancer on :8080..."}
            </p>
            <p className="text-xs text-muted-foreground">
              Run <code className="rounded bg-muted px-1.5 py-0.5">cd maestro-ai-lb && go run .</code> to start
            </p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="space-y-6 p-6">
        <MetricsOverview backends={data.backends} totalRequests={data.totalRequests} />
        <BackendStatusCards backends={data.backends} />
        <BackendMetrics data={history} backendNames={backendNames} />
        <LiveFeed decisions={data.recentDecisions} />
      </main>
    </>
  );
}
