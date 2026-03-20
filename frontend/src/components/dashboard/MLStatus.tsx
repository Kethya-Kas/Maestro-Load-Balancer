"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Brain, RefreshCw, TrendingUp, AlertTriangle, CheckCircle2, Clock, Zap } from "lucide-react";
import { api } from "@/lib/api";
import type { SidecarStatus, DriftResult, RetrainHistory } from "@/lib/types";

interface MLStatusProps {
  currentMode: string;
  onModeChange: (mode: "round-robin" | "ai") => void;
}

export default function MLStatus({ currentMode, onModeChange }: MLStatusProps) {
  const [status, setStatus] = useState<SidecarStatus | null>(null);
  const [drift, setDrift] = useState<DriftResult | null>(null);
  const [training, setTraining] = useState(false);
  const [trainMsg, setTrainMsg] = useState<string | null>(null);
  const [sidecarOnline, setSidecarOnline] = useState(false);
  const [history, setHistory] = useState<RetrainHistory | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, d, h] = await Promise.all([
        api.getSidecarStatus(),
        api.getDrift(),
        api.getRetrainHistory(),
      ]);
      setStatus(s);
      setDrift(d);
      setHistory(h);
      setSidecarOnline(true);
    } catch {
      setSidecarOnline(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 10_000);
    return () => clearInterval(t);
  }, [refresh]);

  const handleTrain = async () => {
    setTraining(true);
    setTrainMsg(null);
    try {
      const r = await api.trainModel();
      if (r.error) {
        setTrainMsg(`Error: ${r.error}`);
      } else {
        const c = await api.compareModels();
        if (c.error) {
          setTrainMsg(`Trained (RMSE ${r.rmse.toFixed(2)}ms) — compare error: ${c.error}`);
        } else {
          setTrainMsg(
            c.promoted
              ? `✅ Champion promoted! RMSE ${c.candidate_rmse.toFixed(2)} ms (was ${c.champion_rmse?.toFixed(2) ?? "—"} ms)`
              : `Candidate discarded — RMSE ${c.candidate_rmse.toFixed(2)} ms ≥ champion ${c.champion_rmse?.toFixed(2) ?? "—"} ms`,
          );
        }
      }
    } catch (e: unknown) {
      setTrainMsg(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setTraining(false);
      refresh();
    }
  };

  const handleModeToggle = async () => {
    const next = currentMode === "ai" ? "round-robin" : "ai";
    try {
      await onModeChange(next);
    } catch {
      // handled by parent
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Brain className="h-4 w-4" />
          ML Sidecar
        </CardTitle>
        <div className="flex items-center gap-2">
          {sidecarOnline ? (
            <Badge variant="default" className="bg-green-600 text-white text-xs">Online :8090</Badge>
          ) : (
            <Badge variant="destructive" className="text-xs">Offline</Badge>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={refresh}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Mode toggle */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Routing Mode</span>
          <div className="flex items-center gap-2">
            <Badge
              variant={currentMode === "ai" ? "default" : "outline"}
              className={currentMode === "ai" ? "bg-violet-600 text-white" : ""}
            >
              {currentMode === "ai" ? "🤖 AI" : "⚖️ Round-Robin"}
            </Badge>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handleModeToggle}>
              Switch to {currentMode === "ai" ? "Round-Robin" : "AI"}
            </Button>
          </div>
        </div>

        <Separator />

        {/* Champion model stats */}
        <div className="grid grid-cols-2 gap-3">
          <Stat
            label="Champion RMSE"
            value={status?.champion_rmse != null ? `${status.champion_rmse.toFixed(2)} ms` : "—"}
            icon={<TrendingUp className="h-3.5 w-3.5" />}
          />
          <Stat
            label="Champion Model"
            value={status?.champion_exists ? "Loaded" : "None"}
            icon={status?.champion_exists
              ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
              : <AlertTriangle className="h-3.5 w-3.5 text-yellow-500" />}
          />
          <Stat
            label="Last PSI"
            value={status?.last_psi != null ? status.last_psi.toFixed(3) : "—"}
            highlight={status?.last_psi != null && status.last_psi > (status?.psi_threshold ?? 0.5)}
          />
          <Stat
            label="PSI Threshold"
            value={status?.psi_threshold != null ? status.psi_threshold.toFixed(2) : "—"}
          />
          <Stat
            label="Training Rows"
            value={`min ${status?.min_rows ?? 500}`}
          />
          <Stat
            label="Drift Window"
            value={`${status?.drift_window ?? 200} rows`}
          />
        </div>

        {/* Drift indicator */}
        {drift && (
          <>
            <Separator />
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Current Drift (PSI)</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold">{drift.psi != null ? drift.psi.toFixed(3) : "—"}</span>
                {drift.drifting ? (
                  <Badge variant="destructive" className="text-xs">Drifting ↑</Badge>
                ) : (
                  <Badge variant="outline" className="text-xs text-green-600 border-green-600">Stable</Badge>
                )}
              </div>
            </div>
            {drift.mae_diagnostic != null && (
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">MAE (diagnostic)</span>
                <span className="font-mono text-sm">{drift.mae_diagnostic.toFixed(2)} ms</span>
              </div>
            )}
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Reference: {drift.reference_rows?.toLocaleString() ?? "—"} rows</span>
              <span>Recent window: {drift.recent_rows ?? "—"} rows</span>
            </div>
          </>
        )}

        <Separator />

        {/* Manual retrain */}
        <div className="space-y-2">
          <Button
            className="w-full"
            size="sm"
            onClick={handleTrain}
            disabled={training}
          >
            {training ? (
              <><RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" />Training…</>
            ) : (
              <><Brain className="mr-2 h-3.5 w-3.5" />Retrain + Compare Now</>
            )}
          </Button>
          {trainMsg && (
            <p className="text-xs text-muted-foreground leading-relaxed">{trainMsg}</p>
          )}
        </div>

        {/* Retrain Activity Log */}
        {history && history.events.length > 0 && (
          <>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Auto-Retrain Log
                </span>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="text-green-600 font-medium">{history.total_promotions} promoted</span>
                  <span>/</span>
                  <span className="text-muted-foreground">{history.total_discards} discarded</span>
                </div>
              </div>
              <ScrollArea className="h-[160px] rounded-md border p-2">
                <div className="space-y-1.5">
                  {history.events.map((evt, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs">
                      <span className="mt-0.5">
                        {evt.promoted ? (
                          <CheckCircle2 className="h-3 w-3 text-green-500" />
                        ) : (
                          <AlertTriangle className="h-3 w-3 text-yellow-500" />
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className={evt.promoted ? "text-green-600 font-medium" : "text-muted-foreground"}>
                          {evt.promoted ? "Promoted" : "Discarded"}
                        </span>
                        <span className="text-muted-foreground">
                          {" — "}
                          RMSE {evt.candidate_rmse}ms
                          {evt.champion_rmse != null && (
                            <> (was {evt.champion_rmse}ms)</>  
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {evt.trigger === "auto" ? (
                          <Badge variant="outline" className="text-[10px] px-1 py-0 h-4 border-blue-400 text-blue-600">
                            <Zap className="h-2 w-2 mr-0.5" />auto
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] px-1 py-0 h-4">
                            manual
                          </Badge>
                        )}
                        <span className="text-muted-foreground text-[10px]">
                          {new Date(evt.timestamp * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          </>
        )}

        {status?.last_train && (
          <p className="text-xs text-muted-foreground">
            Last trained: {new Date(status.last_train * 1000).toLocaleTimeString()}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({
  label,
  value,
  icon,
  highlight,
}: {
  label: string;
  value: string;
  icon?: React.ReactNode;
  highlight?: boolean;
}) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-sm font-semibold flex items-center gap-1 ${highlight ? "text-orange-500" : ""}`}>
        {icon}
        {value}
      </p>
    </div>
  );
}
