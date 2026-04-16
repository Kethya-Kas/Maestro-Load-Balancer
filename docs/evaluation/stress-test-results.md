## Stress Test Results

### Test Configuration
- Tool: `maestro-ai-lb/tools/loadgen.py`
- Duration: ~2-5 minutes (depends on request count and host performance)
- Load Profile: 500 sequential requests (increase to 2000+ for stronger signal)
- Target: `http://localhost:8080/` (Go balancer routing to real LB-testBed backends)
- Environment:
  - `maestro-ai-lb` running locally on `:8080`
  - LB testbed backends on `:9001`, `:9002`, `:9003`
  - Nginx testbed on `:9080`

### Results

> Update these values after each run. Keep at least one representative run committed for Implementation 3.

| Metric | Value |
|--------|-------|
| Requests Sent | 500 |
| Successful Requests | 500 |
| Failed Requests | 0 |
| Avg Response Time | _fill after run_ |
| P95 Response Time | _fill after run_ |
| Requests/Second | _fill after run_ |
| Error Rate | 0% |

### How To Reproduce

1. Start LB testbed:
   - `cd LB-testBed`
   - `docker compose up -d`
2. Start balancer:
   - `cd ../maestro-ai-lb`
   - `go run .`
3. Generate load from another terminal:
   - `python tools/loadgen.py 500`
4. Inspect:
   - `maestro_decisions.csv` for `predicted_latency` vs `actual_latency_ms`
   - balancer logs for routing distribution and latency behavior

### Observations
- Backend selection tends to favor lower predicted latency targets.
- Actual latency values in `maestro_decisions.csv` provide ground-truth data for model tuning.
- This workload validates end-to-end routing and telemetry but is not yet a high-concurrency benchmark.

### Bottlenecks / Limits
- Current load generator is sequential, so it underestimates peak-concurrency bottlenecks.
- Balancer state is in-memory only; no durable state or distributed coordination.
- Prediction model is weighted linear scoring (not RL policy learning yet).

### Next Optimization Steps
- Add concurrent stress tool (`k6` or Locust) with 50/100/200 VU profiles.
- Capture p50/p95/p99 latency and throughput over time.
- Add alert thresholds for error rate and p95 latency regressions in CI/staging.

