# DrawTool

DrawTool is a self-hosted Excalidraw workspace: persistent server-side storage, collections,
built-in real-time collaboration, version history, local accounts and optional OIDC SSO.

It is deployed on a k3s cluster (production: <https://draw.madmachinemax.cloud>).

## Layout

- `backend/`: Express + Socket.IO API, Prisma (SQLite or PostgreSQL), file storage
- `frontend/`: React + Vite app wrapping the Excalidraw editor, served by nginx
- `e2e/`: Playwright end-to-end tests
- `k8s/`: Kustomize manifests (`base`, `overlays/{integration,prod}`)
- `scripts/`: repository checks (version, env boundary) and migration helpers

## Development

Requires Node.js 24 (see `.nvmrc`).

```sh
npm run install:all
npm --prefix backend run dev    # API on :8000 (applies migrations first)
npm --prefix frontend run dev   # http://localhost:6767
```

Checks and tests:

```sh
npm run check                   # prettier, eslint, version and env checks
npm --prefix backend test       # backend integration tests (vitest)
npm --prefix frontend run test:unit
npm test                        # backend + e2e suites
```

Backend configuration is documented in `backend/.env.example`, generated from
`backend/src/config/registry/*` with `npm --prefix backend run gen:env`.

The frontend can be served under a sub-path with `VITE_BASE_PATH` (e.g. `/dev/drawtool/`).

## Deployment

Pushing to `main` runs `.github/workflows/ci-cd.yml`:
`test` → `build` (images `ghcr.io/<owner>/drawtool-backend` and `drawtool-frontend`, tagged with
the commit SHA) → `deploy-integration` → `deploy-prod`, through `k8s/deploy.sh` over SSH.

There is no default account: on first start the backend logs a one-time setup code
(`kubectl -n prod logs deploy/backend | grep "BOOTSTRAP SETUP"`).

## Origin and license

DrawTool is a fork of [ExcaliDash](https://github.com/ZimengXiong/ExcaliDash) by Zimeng Xiong
(remote `upstream`), renamed and trimmed down for this deployment. It is not affiliated with Excalidraw.

Licensed under the GNU Lesser General Public License v3.0 (see [`LICENSE`](LICENSE)).
