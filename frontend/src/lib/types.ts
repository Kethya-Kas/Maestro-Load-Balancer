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
}

export interface ModelWeights {
  base: number;
  cpuFactor: number;
  queueFactor: number;
  memoryFactor: number;
  storageFactor: number;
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
}
