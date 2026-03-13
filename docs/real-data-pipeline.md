## Real-data pipeline for `maestro-ai-lb` - a repeatable way to generate **real request/latency data** for testing and (later) training the load balancer’s model.

- **Real latency captured per decision (Go)**: `maestro-ai-lb` now records **actual end-to-end latency** for each routed request as `actual_latency_ms` in `maestro_decisions.csv`.
- **Real upstream backends (Docker)**: the LB testbed backends are exposed on `localhost:9001–9003` so the Go balancer can route to them as real upstreams.
- **Load generator (Python)**: a small script sends \(N\) requests through the balancer to populate `maestro_decisions.csv`.

### Why this is “real data”

Each CSV row represents one real HTTP request routed by `maestro-ai-lb`, including:

- **Features**: CPU, queue depth, memory, storage (the balancer’s view of backend state)
- **Prediction**: `predicted_latency` (what the current model estimated)
- **Ground truth**: `actual_latency_ms` (what actually happened)

That gives you a training dataset for regression or policy tuning: _learn weights/model parameters that better predict actual latency_.

---

## Quickstart (Windows)

### Prereqs

- Docker Desktop running
- Go installed (and `go` available in the terminal)
- Python 3 installed

### 1) Start the LB testbed (3 Flask backends + Nginx)

From the repo root:

```powershell
cd LB-testBed
docker compose up -d
```

What should be up:

- Backends:
  - `http://localhost:9001/`
  - `http://localhost:9002/`
  - `http://localhost:9003/` (this one has extra baseline sleep)
- Nginx (optional for this pipeline): `http://localhost:9080/`

### 2) Start the Go balancer (port 8080)

In a new terminal:

```powershell
cd C:\Users\minston\projects\CMPE195B\group-project-team-24\maestro-ai-lb
go run .
```

Expected output includes:

- `maestro load balancer listening on :8080`

If you get “port 8080 already in use”, stop the process using 8080 and rerun `go run .`.

### 3) Generate traffic (writes the CSV dataset)

In another terminal:

```powershell
cd C:\Users\minston\projects\CMPE195B\group-project-team-24\maestro-ai-lb
python tools\loadgen.py 500
```

This sends 500 requests to `http://localhost:8080/`.

### 4) Find the dataset

The dataset is written to:

- `maestro-ai-lb/maestro_decisions.csv`

The header includes:

- `timestamp, backend, cpu, queue_depth, memory, storage, predicted_latency, actual_latency_ms`

---

## Troubleshooting

### Docker error: `dockerDesktopLinuxEngine` pipe not found

Docker Desktop is not running. Start Docker Desktop and retry:

```powershell
cd LB-testBed
docker compose up -d
```

### Go not found: `go is not recognized`

Your terminal PATH doesn’t include Go yet. Quick fix for the current terminal:

```powershell
$env:Path = "C:\Program Files\Go\bin;$env:Path"
go version
```

Then rerun:

```powershell
cd maestro-ai-lb
go run .
```

### Port conflict: `listen tcp :8080: bind...`

Find the PID using 8080 and kill it:

```powershell
netstat -ano | findstr ":8080"
taskkill /PID <PID> /F
```

Then rerun `go run .`.
