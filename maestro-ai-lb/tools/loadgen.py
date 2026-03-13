#!/usr/bin/env python3
"""Send N requests to the maestro load balancer to generate real decision data.
Usage: python loadgen.py [N] [base_url]
  N        number of requests (default 500)
  base_url e.g. http://localhost:8080 (default)
"""
import sys
import urllib.request

def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    base = (sys.argv[2].rstrip("/")) if len(sys.argv) > 2 else "http://localhost:8080"
    url = f"{base}/"
    ok = err = 0
    for i in range(n):
        try:
            with urllib.request.urlopen(url, timeout=10) as r:
                if 200 <= r.getcode() < 300:
                    ok += 1
                else:
                    err += 1
        except Exception as e:
            err += 1
            if i == 0:
                print(f"Error: {e}", file=sys.stderr)
        if (i + 1) % 100 == 0:
            print(f"{i + 1}/{n} ...")
    print(f"Done: {ok} ok, {err} errors. Check maestro_decisions.csv in the balancer working directory.")

if __name__ == "__main__":
    main()
