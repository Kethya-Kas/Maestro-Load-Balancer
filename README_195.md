# Maestro AI Load Balancer

> An AI/ML-powered load balancer that uses predictive latency modeling to route HTTP requests to the optimal backend server in real time.

[![CI](https://github.com/SJSU-CMPE195B-S2026/group-project-team-24/actions/workflows/ci.yml/badge.svg)](https://github.com/SJSU-CMPE195B-S2026/group-project-team-24/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/SJSU-CMPE195B-S2026/group-project-team-24/branch/main/graph/badge.svg)](https://codecov.io/gh/SJSU-CMPE195B-S2026/group-project-team-24)

## Team

| Name | GitHub | Email |
|------|--------|-------|
| Minston Nguyen | [@minstonnguyen](https://github.com/minstonnguyen) | minston.nguyen@sjsu.edu |
| Jason Huynh | [@Jaysuun01](https://github.com/Jaysuun01) | hieu.c.huynh@sjsu.edu |
| Kethya Kas | [@Kethya-Kas](https://github.com/Kethya-Kas) | kethya.kas@sjsu.edu |
| Zain Khan | [@Giles12](https://github.com/Giles12) | zain.khan@sjsu.edu |

**Advisor:** Younghee Park

---

## Problem Statement

Traditional load balancers use static algorithms (round-robin, least-connections) that don't adapt to real-time server conditions. When backend servers experience varying CPU load, memory pressure, or queue depth, these approaches lead to suboptimal routing and increased tail latency.

## Solution

Maestro AI collects live telemetry (CPU, memory, queue depth, storage) from each backend and feeds it into a lightweight ML model that predicts per-backend response latency. Every incoming request is routed to the backend with the lowest predicted latency, and the actual latency is recorded to continuously evaluate the model's accuracy.

### Key Features

- Real-time metric collection from Docker-containerized backend servers
- ML-based latency prediction for intelligent request routing
- Live WebSocket dashboard showing backend health, routing decisions, and model performance
- CSV data pipeline for offline model training and analysis

---

## Demo

- **Live Dashboard:** https://frontend-three-omega-95.vercel.app
- **Live Backend Server:** http://163.192.57.198:8080/
- **YouTube:** https://youtu.be/Ny37hs9TMic

---

## Tech Stack

| Category | Technology |
|----------|------------|
| Frontend | Next.js 16, React 19, shadcn/ui, Recharts, Tailwind CSS |
| Backend / Load Balancer | Go (net/http, gorilla/websocket) |
| ML Pipeline | Python, scikit-learn (training); Go (inference) |
| Backend Servers | Docker containers (configurable) |
| Deployment | Frontend: Vercel · Backend: Docker Compose (Oracle) |

---

## Getting Started

### Prerequisites

- Go 1.22+
- Node.js 20+
- Docker & Docker Compose
- Python 3.10+ (for ML training scripts only)

### Installation

```bash
# Clone the repository
git clone https://github.com/SJSU-CMPE195B-S2026/group-project-team-24.git
cd group-project-team-24

# Start backend servers (Docker)
docker compose up -d

# Start the Go load balancer
cd maestro-ai-lb
go run .

# In a new terminal — start the frontend
cd frontend
npm install
npm run dev
```

### Running Locally

```bash
# The dashboard will be available at http://localhost:3000
# The load balancer API and WebSocket run on http://localhost:8080

# Send test traffic through the load balancer
curl http://localhost:8080/
```

---

## Architecture

```
┌─────────────┐       ┌────────────────────┐       ┌──────────────┐
│   Frontend   │◄─ws──►│   Go Load Balancer  │──────►│  Backend A   │
│  (Next.js)   │       │  (Maestro AI LB)    │──────►│  Backend B   │
│  :3000       │       │  :8080              │──────►│  Backend C   │
└─────────────┘       └────────────────────┘       └──────────────┘
                              │
                        ┌─────┴─────┐
                        │ ML Model  │
                        │ (weights) │
                        └───────────┘
```

**Data flow:**
1. Backend containers expose `/metrics` endpoints with CPU, memory, queue depth, storage
2. The Go balancer polls metrics and runs the ML prediction model
3. Incoming requests are routed to the backend with the lowest predicted latency
4. Actual latency is measured and logged to CSV for model retraining
5. The frontend connects via WebSocket for real-time dashboard updates

---

## API Reference

<details>
<summary>Click to expand API endpoints</summary>

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/backends` | List all registered backends |
| POST | `/api/backends` | Add a new backend |
| DELETE | `/api/backends/:name` | Remove a backend |
| GET | `/api/decisions?limit=N` | Get recent routing decisions |
| GET | `/api/stats` | Get aggregate statistics |
| GET | `/api/model/weights` | Get current model weights |
| PUT | `/api/model/weights` | Update model weights |
| WS | `/ws` | WebSocket live state feed |

</details>

---

## Project Structure

```
.
├── maestro-ai-lb/       # Go load balancer + ML inference
│   ├── balancer.go      # Core balancing logic & decision struct
│   ├── handlers.go      # REST API + WebSocket handlers
│   └── main.go          # Entry point
├── frontend/            # Next.js dashboard
│   └── src/
│       ├── app/         # Pages (dashboard, routing, backends, model, settings)
│       ├── components/  # UI components (layout, dashboard, shadcn/ui)
│       └── lib/         # Types, API client, WebSocket provider
├── maestro-ai-lb/tools/ # Python ML training scripts
├── docs/                # Design documents
├── README_195.md        # This file
└── SCHEDULE-195.md      # Meeting log & schedule
```

---

## Contributing

1. Create a feature branch (`git checkout -b feature/amazing-feature`)
2. Commit your changes (`git commit -m 'Add amazing feature'`)
3. Push to the branch (`git push origin feature/amazing-feature`)
4. Open a Pull Request

---

## Implementation 3 (Evaluation)

### CI/CD and Quality

- CI workflow: `.github/workflows/ci.yml`
  - Python backend tests + coverage artifact
  - Go balancer tests + coverage artifact
  - Frontend lint
- Go unit tests: `maestro-ai-lb/balancer_test.go`
- Python backend tests: `LB-testBed/backend/tests/`

### Evaluation Documentation

- Real-data pipeline runbook: `docs/real-data-pipeline.md`
- Stress-test results: `docs/evaluation/stress-test-results.md`
- Coverage guide: `docs/evaluation/coverage-report/README.md`

### Run Evaluation Locally

```bash
# Python backend tests + coverage
cd LB-testBed/backend
pip install -r requirements.txt
pytest --cov=. --cov-report=xml --cov-report=term-missing --cov-report=html

# Go balancer tests + coverage
cd ../../maestro-ai-lb
go test ./... -covermode=atomic -coverprofile=coverage.out
go tool cover -func=coverage.out

# Frontend lint
cd ../frontend
npm ci
npm run lint
```

---

## Acknowledgments

- San Jose State University — CMPE 195B Senior Design Project
- shadcn/ui for the component library
- Recharts for data visualization

---

*CMPE 195A/B - Senior Design Project | San Jose State University | Spring 2026*
