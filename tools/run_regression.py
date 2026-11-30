#!/usr/bin/env python3
"""Run every native Node suite and retain each result; no fail-fast."""
import argparse
import json
import pathlib
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", default="dist/regression")
    parser.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args()
    output = (ROOT / args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    suites = sorted((ROOT / "tests").glob("*.test.js"))
    node = subprocess.check_output(["node", "--version"], text=True).strip()
    rows = []
    for suite in suites:
        start = time.monotonic()
        try:
            result = subprocess.run(["node", str(suite)], cwd=ROOT,
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    timeout=args.timeout)
            body = result.stdout
            status = "passed" if result.returncode == 0 else "failed"
            rc = result.returncode
        except subprocess.TimeoutExpired as exc:
            body = (exc.stdout or b"") + b"\nTIMEOUT\n"
            status, rc = "timeout", None
        (output / (suite.name + ".log")).write_bytes(body)
        row = dict(suite=suite.name, status=status, returncode=rc,
                   seconds=round(time.monotonic()-start, 3))
        rows.append(row)
        print(f"{status:7} {suite.name}", flush=True)
        if status != "passed":
            lines = body.decode("utf-8", errors="replace").splitlines()
            print("\n".join(lines[:20]), flush=True)
            if len(lines) > 20:
                print(f"... {len(lines)-20} more lines in suite log", flush=True)
    counts = {status: sum(r["status"] == status for r in rows)
              for status in ("passed", "failed", "timeout")}
    report = dict(node=node, total=len(rows), counts=counts, suites=rows)
    (output / "summary.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf-8")
    print(json.dumps(counts), flush=True)
    return 0 if suites and not counts["failed"] and not counts["timeout"] else 1

if __name__ == "__main__":
    sys.exit(main())
