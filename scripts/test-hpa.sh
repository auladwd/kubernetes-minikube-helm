#!/usr/bin/env bash
set -euo pipefail

TARGET_URL="${1:-http://devops.local/api/stress?ms=250}"
DURATION_SECONDS="${2:-60}"

echo "Sending concurrent CPU load to $TARGET_URL for ${DURATION_SECONDS}s..."
echo "Watch HPA scale in another terminal: kubectl get hpa -n devops-microservices -w"

END_TIME=$((SECONDS + DURATION_SECONDS))
while [ $SECONDS -lt $END_TIME ]; do
  for _ in {1..10}; do
    curl -s -o /dev/null "$TARGET_URL" &
  done
  wait
done

echo "Load test finished. Check pod count: kubectl get pods -n devops-microservices"
