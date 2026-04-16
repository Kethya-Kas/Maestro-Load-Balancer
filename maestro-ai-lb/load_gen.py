#!/usr/bin/env python3
"""
Maestro Load Generator

Sends HTTP traffic to the Go balancer with configurable load profiles to
produce diverse (cpu, queue_depth, memory, storage) → actual_latency_ms
training data that covers the full feature space.

Profiles:
  uniform  — constant RPS throughout
  bursty   — cycles: 30s idle (3 RPS) → 20s sustained (25 RPS) → 10s burst (90 RPS)
  ramp     — linearly ramps from 2 RPS to 50 RPS over the full duration
  wave     — sinusoidal RPS oscillating between 5 and 50 RPS (60 s period)

Usage:
  python load_gen.py --profile bursty --duration 600 --target http://localhost:8080
  python load_gen.py --profile wave   --duration 900 --rps 30
"""

import argparse
import asyncio
import logging
import math
import time

try:
    import httpx
except ImportError:
    raise SystemExit("httpx is required: pip install httpx")

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%Y-%m-%dT%H:%M:%S",
)
logger = logging.getLogger(__name__)

# Endpoints to distribute requests across
ENDPOINTS = ["/", "/", "/health"]  # weight / heavier than /health


# ---------------------------------------------------------------------------
# RPS schedule functions
# ---------------------------------------------------------------------------

def get_rps(profile: str, elapsed: float, duration: float, base_rps: float) -> float:
    """Return the target RPS at time `elapsed` seconds for the given profile."""

    if profile == "uniform":
        return base_rps

    if profile == "bursty":
        # 60-second phase cycle to stress all metric dimensions
        phase_len = 60.0
        t = elapsed % phase_len
        if t < 30:
            return 3.0          # idle baseline   → low CPU/queue
        elif t < 50:
            return 25.0         # sustained load  → moderate CPU/queue
        else:
            return 90.0         # sharp burst     → high CPU/queue

    if profile == "ramp":
        min_rps, max_rps = 2.0, 50.0
        progress = min(elapsed / max(duration, 1.0), 1.0)
        return min_rps + (max_rps - min_rps) * progress

    if profile == "wave":
        period = 60.0
        lo, hi = 5.0, 50.0
        amplitude = (hi - lo) / 2.0
        offset = lo + amplitude
        return offset + amplitude * math.sin(2 * math.pi * elapsed / period)

    return base_rps


# ---------------------------------------------------------------------------
# Request sender
# ---------------------------------------------------------------------------

async def send_request(
    client: "httpx.AsyncClient",
    target: str,
    req_num: int,
    stats: dict,
) -> None:
    endpoint = ENDPOINTS[req_num % len(ENDPOINTS)]
    url = target.rstrip("/") + endpoint
    try:
        t0 = time.perf_counter()
        resp = await client.get(url, timeout=5.0)
        latency_ms = (time.perf_counter() - t0) * 1000.0
        stats["success"] += 1
        stats["total_latency_ms"] += latency_ms
        stats["total"] += 1
        _ = resp  # ensure response is fully consumed
    except Exception:
        stats["errors"] += 1
        stats["total"] += 1


# ---------------------------------------------------------------------------
# Main runner
# ---------------------------------------------------------------------------

async def run_profile(
    target: str,
    profile: str,
    duration: float,
    base_rps: float,
) -> dict:
    stats: dict = {"total": 0, "success": 0, "errors": 0, "total_latency_ms": 0.0}
    start = time.time()
    last_log = start
    req_num = 0

    logger.info(
        "Starting load gen — profile=%s, duration=%.0fs, base_rps=%.1f, target=%s",
        profile, duration, base_rps, target,
    )

    limits = httpx.Limits(max_connections=200, max_keepalive_connections=50)
    async with httpx.AsyncClient(limits=limits) as client:
        while True:
            elapsed = time.time() - start
            if elapsed >= duration:
                break

            current_rps = get_rps(profile, elapsed, duration, base_rps)
            interval = 1.0 / max(current_rps, 0.01)

            t_before = time.perf_counter()
            asyncio.create_task(send_request(client, target, req_num, stats))
            req_num += 1

            sleep_for = interval - (time.perf_counter() - t_before)
            if sleep_for > 0:
                await asyncio.sleep(sleep_for)

            # Progress log every 10 seconds
            now = time.time()
            if now - last_log >= 10:
                avg_lat = stats["total_latency_ms"] / max(stats["success"], 1)
                logger.info(
                    "t=%ds | profile=%-8s | rps=%5.1f | sent=%d | errors=%d | avg_lat=%5.1fms",
                    int(now - start), profile, current_rps,
                    stats["total"], stats["errors"], avg_lat,
                )
                last_log = now

        # Allow in-flight requests to settle
        await asyncio.sleep(1.0)

    avg_lat = stats["total_latency_ms"] / max(stats["success"], 1)
    logger.info(
        "Done — total=%d | success=%d | errors=%d | avg_latency=%.1fms",
        stats["total"], stats["success"], stats["errors"], avg_lat,
    )
    return stats


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Maestro load generator — produces labeled training data",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--target",
        default="http://localhost:8080",
        help="Go balancer URL",
    )
    parser.add_argument(
        "--profile",
        choices=["uniform", "bursty", "ramp", "wave"],
        default="bursty",
        help=(
            "Load profile: uniform=constant, bursty=idle/sustained/burst cycles, "
            "ramp=linear increase, wave=sinusoidal"
        ),
    )
    parser.add_argument(
        "--duration",
        type=float,
        default=600.0,
        help="Total run duration in seconds",
    )
    parser.add_argument(
        "--rps",
        type=float,
        default=20.0,
        help="Base RPS (used by 'uniform' profile; other profiles use it as a reference)",
    )
    args = parser.parse_args()
    asyncio.run(run_profile(args.target, args.profile, args.duration, args.rps))


if __name__ == "__main__":
    main()
