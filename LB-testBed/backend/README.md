# Backend (Flask)

## Run tests

From this directory (`LB-testBed/backend/`), or from the repo root:

```bash
pip install -r requirements.txt
pytest
```

Tests live in `tests/` and cover `/health`, `/`, and `/metrics` (request_id propagation, JSON shape, and Prometheus-style metrics).

## Observability

- **Logging**: Structured request start/end logs with `request_id`, `backend`, `method`, `path`, `status`, `duration_sec`. Set `LOG_LEVEL=DEBUG` to increase verbosity.
- **Metrics**: `GET /metrics` returns Prometheus-style counters for request count and latency per method+path.
- **Correlation**: Use `X-Request-Id` (set by Nginx) to correlate Nginx access logs with backend logs.
