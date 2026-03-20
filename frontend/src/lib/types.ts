export interface Metrics {
  cpu: number;
  queueDepth: number;
  memory: number;
  storage: number;
  predictedLatency: number;
  lastUpdated: string;
}

export interface Backend {
  name: string;
  url: string;
  metrics: Metrics;
}

export interface RoutingDecision {
  timestamp: number;
  backend: string;
  cpu: number;
  queueDepth: number;
  memory: number;
  storage: number;
  predictedLatency: number;
  actualLatencyMs: number;
  mode: string;
}

export interface ModelWeights {
  base: number;
  cpuFactor: number;
  queueFactor: number;
  memoryFactor: number;
  storageFactor: number;
}

export interface ModeStats {
  requests: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  avgPredErrorMs: number;
}

export interface LatencyDataPoint {
  time: string;
  [key: string]: string | number;
}

export interface LiveState {
  backends: Backend[];
  recentDecisions: RoutingDecision[];
  totalRequests: number;
  weights: ModelWeights;
  mode: string;
  modeComparison: Record<string, ModeStats>;
}

export interface SidecarStatus {
  champion_exists: boolean;
  champion_rmse: number | null;
  last_train: number | null;
  last_drift_check: number | null;
  last_psi: number | null;
  onnx_champion_exists: boolean;
  psi_threshold: number;
  drift_window: number;
  min_rows: number;
}

export interface DriftResult {
  psi: number | null;
  mae_diagnostic: number | null;
  threshold: number;
  drifting: boolean;
  window: number;
  reference_rows: number | null;
  recent_rows: number | null;
}

export interface RetrainEvent {
  timestamp: number;
  kind: string;
  trigger: "auto" | "manual";
  promoted: boolean;
  candidate_rmse: number;
  champion_rmse: number | null;
}

export interface RetrainHistory {
  events: RetrainEvent[];
  total_retrains: number;
  total_promotions: number;
  total_discards: number;
}
