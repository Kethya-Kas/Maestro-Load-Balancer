#!/usr/bin/env python3
"""
Benchmark: Compare AI mode vs Round-Robin mode on the Maestro load balancer.
Sends traffic in both modes and compares latency metrics.
"""
import json
import time
import statistics
import urllib.request

LB = "http://localhost:8080"
REQUESTS_PER_MODE = 100
CONCURRENCY_DELAY = 0.005  # seconds between requests


def api_get(path):
    req = urllib.request.Request(f"{LB}{path}", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def api_put(path, data):
    body = json.dumps(data).encode()
    req = urllib.request.Request(f"{LB}{path}", data=body, method="PUT",
                                headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def send_request():
    """Send a single request through the LB and return actual latency ms."""
    start = time.time()
    req = urllib.request.Request(f"{LB}/")
    with urllib.request.urlopen(req, timeout=10) as r:
        r.read()
    return (time.time() - start) * 1000


def run_test(mode, n):
    """Switch to mode, send n requests, return latency list."""
    api_put("/api/mode", {"mode": mode})
    current = api_get("/api/mode")
    print(f"\nMode set to: {current['mode']}")
    print(f"Sending {n} requests...")

    # Warm-up
    for _ in range(10):
        try:
            send_request()
        except Exception:
            pass
    time.sleep(0.5)

    latencies = []
    errors = 0
    for i in range(n):
        try:
            lat = send_request()
            latencies.append(lat)
        except Exception as e:
            errors += 1
        if i % 50 == 0 and i > 0:
            print(f"  ... {i}/{n} sent")
        time.sleep(CONCURRENCY_DELAY)

    print(f"  Done: {len(latencies)} ok, {errors} errors")
    return latencies


def print_stats(label, latencies):
    if not latencies:
        print(f"\n{label}: No data")
        return
    s = sorted(latencies)
    print(f"\n{'='*50}")
    print(f" {label}")
    print(f"{'='*50}")
    print(f"  Count   : {len(s)}")
    print(f"  Mean    : {statistics.mean(s):.2f} ms")
    print(f"  Median  : {statistics.median(s):.2f} ms")
    print(f"  Stdev   : {statistics.stdev(s):.2f} ms" if len(s) > 1 else "  Stdev   : N/A")
    print(f"  P50     : {s[int(len(s)*0.50)]:.2f} ms")
    print(f"  P90     : {s[int(len(s)*0.90)]:.2f} ms")
    print(f"  P95     : {s[int(len(s)*0.95)]:.2f} ms")
    print(f"  P99     : {s[int(len(s)*0.99)]:.2f} ms")
    print(f"  Min/Max : {min(s):.2f} / {max(s):.2f} ms")


def analyze_decisions():
    """Pull recent decisions from the API and analyze by mode."""
    print(f"\n{'='*50}")
    print(f" Server-side Decision Analysis (last 500)")
    print(f"{'='*50}")
    decisions = api_get("/api/decisions?limit=500")
    if not decisions:
        print("  No decision data available")
        return

    modes = {}
    for d in decisions:
        m = d.get("mode", "unknown")
        modes.setdefault(m, []).append(d["actualLatencyMs"])

    for m, lats in sorted(modes.items()):
        s = sorted(lats)
        print(f"\n  Mode: {m}")
        print(f"    Count  : {len(s)}")
        print(f"    Mean   : {statistics.mean(s):.2f} ms")
        print(f"    Median : {statistics.median(s):.2f} ms")
        print(f"    P95    : {s[int(len(s)*0.95)]:.2f} ms")
        print(f"    Min/Max: {min(s):.2f} / {max(s):.2f} ms")

    # Backend distribution per mode
    print(f"\n  Backend distribution:")
    for m in sorted(modes):
        relevant = [d for d in decisions if d.get("mode") == m]
        backends = {}
        for d in relevant:
            backends.setdefault(d["backend"], []).append(d["actualLatencyMs"])
        print(f"    Mode: {m}")
        for b, bl in sorted(backends.items()):
            print(f"      {b}: count={len(bl)}, mean={statistics.mean(bl):.2f}ms")


def main():
    print("Maestro LB Benchmark: AI vs Round-Robin")
    print("=" * 50)

    # Check LB is up
    try:
        stats = api_get("/api/stats")
        print(f"LB is up — {stats['totalRequests']} total requests so far")
    except Exception as e:
        print(f"ERROR: Cannot reach LB at {LB}: {e}")
        return

    # Test 1: Round-Robin
    rr_latencies = run_test("round-robin", REQUESTS_PER_MODE)

    time.sleep(1)

    # Test 2: AI mode
    ai_latencies = run_test("ai", REQUESTS_PER_MODE)

    # Results
    print_stats("ROUND-ROBIN", rr_latencies)
    print_stats("AI MODE", ai_latencies)

    # Comparison
    if rr_latencies and ai_latencies:
        rr_mean = statistics.mean(rr_latencies)
        ai_mean = statistics.mean(ai_latencies)
        rr_p95 = sorted(rr_latencies)[int(len(rr_latencies) * 0.95)]
        ai_p95 = sorted(ai_latencies)[int(len(ai_latencies) * 0.95)]

        print(f"\n{'='*50}")
        print(f" COMPARISON SUMMARY")
        print(f"{'='*50}")
        print(f"  Mean latency  — RR: {rr_mean:.2f}ms  vs  AI: {ai_mean:.2f}ms")
        diff_mean = ((ai_mean - rr_mean) / rr_mean) * 100
        print(f"  AI is {abs(diff_mean):.1f}% {'faster' if diff_mean < 0 else 'slower'} (mean)")

        print(f"  P95 latency   — RR: {rr_p95:.2f}ms  vs  AI: {ai_p95:.2f}ms")
        diff_p95 = ((ai_p95 - rr_p95) / rr_p95) * 100
        print(f"  AI is {abs(diff_p95):.1f}% {'faster' if diff_p95 < 0 else 'slower'} (P95)")

    # Also check server-side recorded decisions
    analyze_decisions()

    # Restore AI mode
    api_put("/api/mode", {"mode": "ai"})
    print(f"\nMode restored to AI. Benchmark complete.")


if __name__ == "__main__":
    main()
