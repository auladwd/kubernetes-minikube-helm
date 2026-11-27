# Project 03: Microservices Deployment on Kubernetes (Minikube) & Helm

[![Kubernetes](https://img.shields.io/badge/Kubernetes-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white)](https://kubernetes.io/)
[![Helm](https://img.shields.io/badge/Helm_v3-0F1689?style=for-the-badge&logo=helm&logoColor=white)](https://helm.sh/)
[![Minikube](https://img.shields.io/badge/Minikube-326CE5?style=for-the-badge&logo=kubernetes&logoColor=white)](https://minikube.sigs.k8s.io/)
[![Node.js](https://img.shields.io/badge/Node.js_20-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Redis](https://img.shields.io/badge/Redis_7-DC382D?style=for-the-badge&logo=redis&logoColor=white)](https://redis.io/)

A production-style **Kubernetes & Helm Microservices** deployment running locally on **Minikube** (WSL Ubuntu). It demonstrates multi-service orchestration (`api-gateway`, `task-service`, `redis`), **NGINX Ingress** routing, **ConfigMaps & Secrets**, **Liveness & Readiness Probes**, **Zero-Downtime Rolling Updates**, **Horizontal Pod Autoscaling (HPA)**, and **Helm Chart** packaging with environment overrides.

---

## Architecture

```mermaid
flowchart LR
    Client([Client / curl\ndevops.local]) --> Ingress[NGINX Ingress\nHost: devops.local]
    Ingress --> GW_SVC[Service: api-gateway\nClusterIP :80]

    subgraph NS [Namespace: devops-microservices]
        GW_SVC --> GW[Deployment: api-gateway\n2-6 Replicas • HPA 50% CPU]
        GW --> TS_SVC[Service: task-service\nClusterIP :4000]
        TS_SVC --> TS[Deployment: task-service\n2 Replicas]
        GW --> RD_SVC[Service: redis\nClusterIP :6379]
        TS --> RD_SVC
        RD_SVC --> RD[Deployment: redis\n1 Replica]
        CM[(ConfigMap\napp-config)] -.-> GW & TS
        SEC[(Secret\napp-secrets)] -.-> TS
    end
```

---

## Project Structure

```text
03-kubernetes-minikube-helm/
├── apps/
│   ├── api-gateway/          # Express API Gateway + /healthz, /readyz, /api/tasks, /api/stress
│   └── task-service/         # Internal Task microservice backed by Redis
├── k8s/                      # Raw Kubernetes manifests (Namespace, ConfigMap, Secret, Deployments, Services, Ingress, HPA)
├── helm/
│   └── microservices-chart/  # Reusable Helm v3 chart + values-prod.yaml override
├── scripts/
│   ├── setup-minikube.sh     # Starts Minikube, enables addons, builds images in Minikube Docker
│   └── test-hpa.sh           # Generates CPU load to trigger HPA autoscaling
└── README.md
```

---

## Key Kubernetes & Helm Highlights

* **Microservices & Internal DNS:** `api-gateway` communicates with `task-service` and `redis` using Kubernetes internal DNS (`http://task-service:4000`, `redis:6379`).
* **Zero-Downtime Rolling Updates:** Deployments configure `RollingUpdate` with `maxSurge: 1` and `maxUnavailable: 0`, paired with `SIGTERM` graceful shutdown and `/healthz` + `/readyz` probes.
* **Security Best Practices:** Multi-stage Alpine Dockerfiles running as non-root (`appuser`), with Pod `runAsNonRoot: true` and `allowPrivilegeEscalation: false`.
* **Horizontal Pod Autoscaler (HPA):** Automatically scales `api-gateway` between `2` and `6` replicas when average CPU utilization exceeds `50%`.
* **Helm v3 Packaging:** Parameterized templates (`_helpers.tpl`, conditional `Ingress` and `HPA`, `values.yaml` + `values-prod.yaml`) supporting one-command upgrades and rollbacks.

---

## Quick Start (WSL Ubuntu + Minikube)

### 1. Prerequisites

Ensure `docker`, `kubectl`, `minikube`, and `helm` are installed in WSL Ubuntu:

```bash
docker --version && kubectl version --client && minikube version && helm version
```

### 2. Start Minikube & Build Images

```bash
cd /mnt/e/DevOps/DevOps_Practice/devops-portfolio-projects/03-kubernetes-minikube-helm
chmod +x scripts/setup-minikube.sh scripts/test-hpa.sh
./scripts/setup-minikube.sh
```

---

## Option A: Deploy with Raw Kubernetes Manifests

```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/
kubectl get all,ingress,hpa -n devops-microservices
```

Wait until all pods show `READY 1/1` (`kubectl get pods -n devops-microservices -w`).

---

## Option B: Deploy with Helm Chart (Recommended)

```bash
# Lint and validate rendered templates
helm lint ./helm/microservices-chart
helm template microservices ./helm/microservices-chart

# Install into a dedicated namespace
helm upgrade --install microservices ./helm/microservices-chart \
  --namespace devops-helm \
  --create-namespace
```

To deploy with production-style overrides:

```bash
helm upgrade --install microservices ./helm/microservices-chart \
  --namespace devops-prod \
  --create-namespace \
  -f ./helm/microservices-chart/values-prod.yaml
```

---

## Testing & Verification

### 1. Access via Ingress (or Port-Forward)

Add Minikube IP to `/etc/hosts` in WSL:

```bash
echo "$(minikube ip) devops.local" | sudo tee -a /etc/hosts
```

*(If using Docker Desktop driver on WSL2 where `minikube ip` isn't directly routable from localhost, run `minikube tunnel` in a separate terminal or use `kubectl port-forward svc/api-gateway 8080:80 -n devops-microservices`.)*

Test the endpoints:

```bash
curl http://devops.local/api/info
curl -X POST http://devops.local/api/tasks \
  -H "Content-Type: application/json" \
  -d '{"title": "Deploy microservices with Helm"}'
curl http://devops.local/api/tasks
```

### 2. Test Horizontal Pod Autoscaler (HPA)

In Terminal 1, watch HPA and pods:

```bash
kubectl get hpa,pods -n devops-microservices -w
```

In Terminal 2, run the load generator:

```bash
./scripts/test-hpa.sh
```

### 3. Zero-Downtime Rolling Update & Rollback (Helm)

```bash
# Upgrade config version and observe rolling update
helm upgrade microservices ./helm/microservices-chart \
  -n devops-helm \
  --set config.appVersion="1.1.0"

kubectl rollout status deployment/microservices-api-gateway -n devops-helm

# Rollback to revision 1
helm rollback microservices 1 -n devops-helm
```

---

## Cleanup

```bash
# If deployed via raw manifests:
kubectl delete -f k8s/

# If deployed via Helm:
helm uninstall microservices -n devops-helm
```

---

## CV / Resume Summary

* *Deployed and managed containerized microservices (`api-gateway`, `task-service`, `redis`) on Kubernetes (Minikube) using Helm v3 charts, NGINX Ingress routing, ConfigMaps/Secrets, and Horizontal Pod Autoscaling (HPA).*
* *Configured zero-downtime rolling updates (`maxUnavailable: 0`), liveness/readiness probes, graceful `SIGTERM` connection draining, and non-root multi-stage Alpine containers.*
