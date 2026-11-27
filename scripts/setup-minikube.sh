#!/usr/bin/env bash
set -euo pipefail

MINIKUBE_MEMORY="${MINIKUBE_MEMORY:-2560}"
MINIKUBE_CPUS="${MINIKUBE_CPUS:-2}"

# Setup Minikube cluster, enable Ingress & Metrics Server, and build local images
echo "[1/4] Starting Minikube (cpus=$MINIKUBE_CPUS, memory=${MINIKUBE_MEMORY}mb)..."
minikube status >/dev/null 2>&1 || minikube start --driver=docker --cpus="$MINIKUBE_CPUS" --memory="$MINIKUBE_MEMORY"

echo "[2/4] Enabling Minikube addons (ingress, metrics-server)..."
minikube addons enable ingress
minikube addons enable metrics-server

echo "[3/4] Pointing Docker CLI to Minikube's internal Docker daemon..."
eval "$(minikube docker-env)"

echo "[4/4] Building microservice images inside Minikube..."
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

docker build -t api-gateway:1.0.0 "$PROJECT_ROOT/apps/api-gateway"
docker build -t task-service:1.0.0 "$PROJECT_ROOT/apps/task-service"

echo "Done! Verify images with: minikube image ls | grep -E 'api-gateway|task-service'"
