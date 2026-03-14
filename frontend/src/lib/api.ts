import type { Backend, RoutingDecision, ModelWeights, SidecarStatus, DriftResult, RetrainHistory } from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_LB_URL ?? "http://localhost:8080";
// Proxy through Next.js rewrites (/api/sidecar/*) to avoid CORS
const SIDECAR_URL = "/api/sidecar";

async function request<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status}: ${body || res.statusText}`);
  }
  return res.json();
}

const lb = <T>(path: string, init?: RequestInit) => request<T>(BASE_URL, path, init);
const sc = <T>(path: string, init?: RequestInit) => request<T>(SIDECAR_URL, path, init);

export const api = {
  // ── Balancer ──────────────────────────────────────────────────────────────
  listBackends: () =>
    lb<Backend[]>("/api/backends"),

  addBackend: (name: string, url: string) =>
    lb<{ status: string; name: string }>("/api/backends", {
      method: "POST",
      body: JSON.stringify({ name, url }),
    }),

  removeBackend: (name: string) =>
    lb<{ status: string; name: string }>(`/api/backends/${name}`, {
      method: "DELETE",
    }),

  listDecisions: (limit = 200) =>
    lb<RoutingDecision[]>(`/api/decisions?limit=${limit}`),

  getStats: () =>
    lb<{ totalRequests: number; backendCount: number; avgLatency: number; wsClients: number }>(
      "/api/stats",
    ),

  getWeights: () =>
    lb<ModelWeights>("/api/model/weights"),

  updateWeights: (weights: ModelWeights) =>
    lb<ModelWeights>("/api/model/weights", {
      method: "PUT",
      body: JSON.stringify(weights),
    }),

  getMode: () =>
    lb<{ mode: string }>("/api/mode"),

  setMode: (mode: "round-robin" | "ai") =>
    lb<{ mode: string }>("/api/mode", {
      method: "PUT",
      body: JSON.stringify({ mode }),
    }),

  // ── ML Sidecar ────────────────────────────────────────────────────────────
  getSidecarStatus: () =>
    sc<SidecarStatus>("/status"),

  getDrift: () =>
    sc<DriftResult>("/drift"),

  trainModel: () =>
    sc<{ status: string; rmse: number; rows: number; test_size: number; error?: string }>(
      "/train", { method: "POST", body: "{}" },
    ),

  compareModels: () =>
    sc<{ candidate_rmse: number; champion_rmse: number | null; promoted: boolean; error?: string }>(
      "/compare", { method: "POST", body: "{}" },
    ),

  getRetrainHistory: (limit = 20) =>
    sc<RetrainHistory>(`/retrain-history?limit=${limit}`),
};
