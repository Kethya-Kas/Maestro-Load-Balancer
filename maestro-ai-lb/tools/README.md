# Tools for maestro-ai-lb

## Getting real data for training

1. **Start backends** (Flask testbed on 9001–9003):
   ```bash
   cd LB-testBed && docker compose up -d
   ```

2. **Start the balancer** (from repo root or maestro-ai-lb):
   ```bash
   cd maestro-ai-lb && go run .
   ```

3. **Generate traffic** so the balancer logs decisions with actual latencies:
   ```bash
   python tools/loadgen.py 500
   ```
   Or: `python tools/loadgen.py 500 http://localhost:8080`

4. **Use the CSV**: `maestro_decisions.csv` in the directory where you ran `go run .` will have columns including `actual_latency_ms`. Use it for training or analysis.
