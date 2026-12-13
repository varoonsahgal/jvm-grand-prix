#!/usr/bin/env bash
# Build and test every project in the repo: the starter, each checkpoint, the dyno, the API and the Grand Prix.
# Usage: scripts/verify-all.sh        (needs JDK 25+ on PATH or JAVA_HOME)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
projects=(starter checkpoints/02-telemetry checkpoints/05-slow-puncture checkpoints/06-tyre-wear checkpoints/08-pit-crew
          grandprix checkpoints/99-grand-prix dyno pitwall-api)
fail=0
for p in "${projects[@]}"; do
  printf '%-32s' "$p"
  if out=$(cd "$ROOT/$p" && ./mvnw -q -B package 2>&1); then
    tests=0
    for r in "$ROOT/$p"/target/surefire-reports/*.txt; do
      [ -f "$r" ] && tests=$((tests + $(awk '/Tests run:/ {gsub(",","",$3); print $3; exit}' "$r")))
    done
    echo "✅ ${tests} tests"
  else
    echo "❌"; echo "$out" | tail -20; fail=1
  fi
done
exit $fail
