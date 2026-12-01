#!/usr/bin/env bash
set -euo pipefail
OVERLAY="$1"; NS="$2"
DIR="$(cd "$(dirname "$0")" && pwd)"

echo "== 1/4 volume"
kubectl -n "$NS" apply -f "$DIR/base/pvc.yaml"

echo "== 2/4 arrêt du backend (SQLite : un seul écrivain à la fois)"
kubectl -n "$NS" scale deploy/backend --replicas=0 2>/dev/null || true
kubectl -n "$NS" wait --for=delete pod -l app=backend --timeout=120s 2>/dev/null || true

echo "== 3/4 migrations"
kubectl -n "$NS" delete job/migrate --ignore-not-found --wait=true
kubectl -n "$NS" apply -f "$DIR/migrate/job.yaml"
ok=""
for _ in $(seq 1 100); do
  s=$(kubectl -n "$NS" get job/migrate -o jsonpath='{.status.succeeded}')
  f=$(kubectl -n "$NS" get job/migrate -o jsonpath='{.status.failed}')
  if [ "$s" = "1" ]; then ok=1; break; fi
  if [ -n "$f" ]; then break; fi
  sleep 3
done
echo "-- logs de la migration"
kubectl -n "$NS" logs job/migrate --tail=40 || true
if [ -z "$ok" ]; then
  echo "!! Migration échouée ou trop longue : application non déployée."
  kubectl -n "$NS" get pods -l job-name=migrate -o wide || true
  kubectl -n "$NS" describe pod -l job-name=migrate 2>/dev/null | tail -25 || true
  echo "-- remise en marche de la version précédente"
  kubectl -n "$NS" scale deploy/backend --replicas=1 || true
  exit 1
fi

echo "== 4/4 application"
kubectl apply -k "$DIR/overlays/$OVERLAY"
# Ancien nom de l'Ingress (avant le renommage ExcaliDash -> DrawTool).
kubectl -n "$NS" delete ingress excalidash --ignore-not-found
kubectl -n "$NS" delete secret excalidash-tls --ignore-not-found
kubectl -n "$NS" scale deploy/backend --replicas=1
kubectl -n "$NS" rollout status deploy/backend --timeout=180s
kubectl -n "$NS" rollout status deploy/frontend --timeout=180s
