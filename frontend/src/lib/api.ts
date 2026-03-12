import type { Backend, RoutingDecision, ModelWeights } from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_LB_URL ?? "http://localhost:8080";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status}: ${body || res.statusText}`);
  }
  return res.json();
}

export const api = {
  listBackends: () =>
    request<Backend[]>("/api/backends"),

  addBackend: (name: string, url: string) =>
    request<{ status: string; name: string }>("/api/backends", {
      method: "POST",
      body: JSON.stringify({ name, url }),
    }),

  removeBackend: (name: string) =>
    request<{ status: string; name: string }>(`/api/backends/${name}`, {
      method: "DELETE",
    }),

  listDecisions: (limit = 200) =>
    request<RoutingDecision[]>(`/api/decisions?limit=${limit}`),

  getStats: () =>
    request<{ totalRequests: number; backendCount: number; avgLatency: number; wsClients: number }>(
      "/api/stats",
    ),

  getWeights: () =>
    request<ModelWeights>("/api/model/weights"),

  updateWeights: (weights: ModelWeights) =>
    request<ModelWeights>("/api/model/weights", {
      method: "PUT",
      body: JSON.stringify(weights),
    }),
};
