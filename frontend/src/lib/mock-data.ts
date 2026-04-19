import type { Backend, RoutingDecision, LatencyDataPoint, ModelWeights } from "./types";

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function predictLatency(
  cpu: number,
  queueDepth: number,
  memory: number,
  storage: number,
  weights: ModelWeights = MOCK_WEIGHTS,
) {
  return (
    weights.base +
    cpu * weights.cpuFactor +
    queueDepth * weights.queueFactor +
    memory * weights.memoryFactor +
    storage * weights.storageFactor
  );
}

export const MOCK_WEIGHTS: ModelWeights = {
  base: 20,
  cpuFactor: 200,
  queueFactor: 10,
  memoryFactor: 50,
  storageFactor: 30,
};

const BACKEND_SEEDS: { name: string; url: string; cpu: number; memory: number; queue: number }[] = [
  { name: "a", url: "http://localhost:9001", cpu: 0.25, memory: 0.30, queue: 2 },
  { name: "b", url: "http://localhost:9002", cpu: 0.55, memory: 0.50, queue: 5 },
  { name: "c", url: "http://localhost:9003", cpu: 0.75, memory: 0.65, queue: 8 },
];

export function generateBackends(): Backend[] {
  return BACKEND_SEEDS.map((seed) => {
    const cpu = clamp(seed.cpu + (Math.random() - 0.5) * 0.1, 0.05, 0.95);
    const memory = clamp(seed.memory + (Math.random() - 0.5) * 0.08, 0.1, 0.9);
    const queueDepth = Math.max(0, Math.round(seed.queue + (Math.random() - 0.5) * 4));
    const storage = 0.4;
    const predictedLatency = predictLatency(cpu, queueDepth, memory, storage);

    return {
      name: seed.name,
      url: seed.url,
      metrics: {
        cpu,
        queueDepth,
        memory,
        storage,
        predictedLatency,
        lastUpdated: new Date().toISOString(),
      },
    };
  });
}

export function generateLatencyHistory(points: number = 30): LatencyDataPoint[] {
  const data: LatencyDataPoint[] = [];
  const now = Date.now();

  let cpuA = 0.25, cpuB = 0.55, cpuC = 0.75;
  let memA = 0.30, memB = 0.50, memC = 0.65;
  let qA = 2, qB = 5, qC = 8;

  for (let i = 0; i < points; i++) {
    cpuA = clamp(cpuA + (Math.random() - 0.5) * 0.08, 0.1, 0.9);
    cpuB = clamp(cpuB + (Math.random() - 0.5) * 0.08, 0.1, 0.9);
    cpuC = clamp(cpuC + (Math.random() - 0.5) * 0.08, 0.1, 0.9);
    memA = clamp(memA + (Math.random() - 0.5) * 0.05, 0.1, 0.8);
    memB = clamp(memB + (Math.random() - 0.5) * 0.05, 0.1, 0.8);
    memC = clamp(memC + (Math.random() - 0.5) * 0.05, 0.1, 0.8);
    qA = Math.max(0, Math.round(qA + (Math.random() - 0.5) * 3));
    qB = Math.max(0, Math.round(qB + (Math.random() - 0.5) * 3));
    qC = Math.max(0, Math.round(qC + (Math.random() - 0.5) * 3));

    const ts = new Date(now - (points - i) * 2000);
    data.push({
      time: ts.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      a: Math.round(predictLatency(cpuA, qA, memA, 0.4) * 100) / 100,
      b: Math.round(predictLatency(cpuB, qB, memB, 0.4) * 100) / 100,
      c: Math.round(predictLatency(cpuC, qC, memC, 0.4) * 100) / 100,
    });
  }
  return data;
}

export function generateDecisions(count: number = 20): RoutingDecision[] {
  const decisions: RoutingDecision[] = [];
  const names = ["a", "b", "c"];
  const now = Date.now();

  for (let i = 0; i < count; i++) {
    const cpu = clamp(Math.random() * 0.8 + 0.1, 0.1, 0.9);
    const queueDepth = Math.round(Math.random() * 10);
    const memory = clamp(Math.random() * 0.6 + 0.2, 0.1, 0.9);
    const storage = 0.4;

    decisions.push({
      timestamp: Math.floor((now - (count - i) * 3000) / 1000),
      backend: names[Math.floor(Math.random() * names.length)],
      cpu,
      queueDepth,
      memory,
      storage,
      predictedLatency: Math.round(predictLatency(cpu, queueDepth, memory, storage) * 100) / 100,
      actualLatencyMs: Math.round((predictLatency(cpu, queueDepth, memory, storage) + (Math.random() - 0.3) * 20) * 100) / 100,
      mode: "ai",
    });
  }
  return decisions;
}
