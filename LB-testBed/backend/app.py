import os
import threading
import time
import logging
import psutil
from flask import Flask, jsonify, request, g

app = Flask(__name__)

NAME = os.environ.get('NAME', 'backend')
BASE_SLEEP_MS = int(os.environ.get('BASE_SLEEP_MS', 0))

# ---------------------------------------------------------------------------
# Logging & observability
# ---------------------------------------------------------------------------
LOG_LEVEL = os.environ.get('LOG_LEVEL', 'INFO').upper()
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format='%(asctime)s | %(levelname)s | %(message)s',
    datefmt='%Y-%m-%dT%H:%M:%S%z',
)
logger = logging.getLogger(__name__)

# In-memory metrics for /metrics (optional: replace with Prometheus client later)
_metrics = {
    'requests_total': {},
    'request_duration_seconds_sum': {},
    'request_duration_seconds_count': {},
}

# Thread-safe in-flight request counter for real queue_depth
_in_flight: int = 0
_in_flight_lock = threading.Lock()


def _metric_key(path: str, method: str = 'GET') -> str:
    return f"{method} {path}"


@app.before_request
def before_request():
    global _in_flight
    with _in_flight_lock:
        _in_flight += 1
    g.start_time = time.perf_counter()
    g.request_id = request.headers.get('X-Request-Id', 'unknown')
    logger.info(
        "request_start | request_id=%s | backend=%s | method=%s | path=%s",
        g.request_id, NAME, request.method, request.path,
    )


@app.after_request
def after_request(response):
    global _in_flight
    with _in_flight_lock:
        _in_flight = max(0, _in_flight - 1)
    duration_s = time.perf_counter() - g.start_time
    request_id = getattr(g, 'request_id', 'unknown')
    key = _metric_key(request.path, request.method)
    _metrics['requests_total'][key] = _metrics['requests_total'].get(key, 0) + 1
    _metrics['request_duration_seconds_sum'][key] = _metrics['request_duration_seconds_sum'].get(key, 0) + duration_s
    _metrics['request_duration_seconds_count'][key] = _metrics['request_duration_seconds_count'].get(key, 0) + 1
    logger.info(
        "request_end | request_id=%s | backend=%s | method=%s | path=%s | status=%s | duration_sec=%.4f",
        request_id, NAME, request.method, request.path, response.status_code, duration_s,
    )
    return response


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
@app.route('/health')
def health():
    return jsonify({
        'status': 'healthy',
        'backend': NAME
    })


@app.route('/')
def index():
    if BASE_SLEEP_MS > 0:
        time.sleep(BASE_SLEEP_MS / 1000.0)

    request_id = request.headers.get('X-Request-Id', 'unknown')

    return jsonify({
        'message': f'Response from {NAME}',
        'backend': NAME,
        'request_id': request_id,
        'processing_time_ms': BASE_SLEEP_MS
    })


@app.route('/sys-metrics')
def sys_metrics():
    """Real system metrics polled by the Go balancer every 3 s."""
    with _in_flight_lock:
        queue = _in_flight
    return jsonify({
        'cpu': psutil.cpu_percent(interval=None) / 100.0,
        'memory': psutil.virtual_memory().percent / 100.0,
        'queue_depth': queue,
        'storage': psutil.disk_usage('/').percent / 100.0,
    })


@app.route('/metrics')
def metrics():
    """Prometheus-style metrics for request counts and latency (observability)."""
    lines = [
        '# HELP app_requests_total Total number of HTTP requests by method and path.',
        '# TYPE app_requests_total counter',
    ]
    for key, count in sorted(_metrics['requests_total'].items()):
        lines.append(f'app_requests_total{{method_path="{key}"}} {count}')
    lines.append('')
    lines.append('# HELP app_request_duration_seconds_sum Total request duration in seconds.')
    lines.append('# TYPE app_request_duration_seconds_sum counter')
    for key, total in sorted(_metrics['request_duration_seconds_sum'].items()):
        lines.append(f'app_request_duration_seconds_sum{{method_path="{key}"}} {total:.6f}')
    lines.append('')
    lines.append('# HELP app_request_duration_seconds_count Number of requests.')
    lines.append('# TYPE app_request_duration_seconds_count counter')
    for key, count in sorted(_metrics['request_duration_seconds_count'].items()):
        lines.append(f'app_request_duration_seconds_count{{method_path="{key}"}} {count}')
    return '\n'.join(lines), 200, {'Content-Type': 'text/plain; charset=utf-8'}

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=False)
