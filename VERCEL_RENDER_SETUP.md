# Private Simulator Demo Deployment Guide (Vercel + Render)

This document provides step-by-step instructions for deploying a **private, simulator-only client presentation demo** of the AI Business Assistant:
- **Web Frontend**: Next.js 14 App Router deployed on **Vercel** (Hobby Free tier)
- **API Backend**: Express TypeScript API deployed on **Render** (Free tier or Starter tier)

---

## ⚡ Hosting Options & Storage Modes

You can run the API backend in one of two modes depending on your hosting budget:

### Option 1: Render Free Tier ($0/mo — Zero Cost Demo)
- **Plan**: `Free` ($0/mo)
- **Disk**: No disk required (runs in container temporary `/tmp` filesystem)
- **Storage Mode**: `FMCG_STORAGE_MODE=demo_ephemeral_sqlite`
- **Confirmation Flag**: `ALLOW_HOSTED_DEMO_EPHEMERAL=true`
- **Database Path**: `/tmp/fmcg_store.db`
- **Behavior**: Free tier containers spin down after 15 minutes of inactivity. When the service sleeps or restarts, SQLite resets to its initial pre-seeded state (Metro FMCG, Apex Wholesale, and Shree Krishna Provisions with Parle-G at ₹1,000 / 155 stock). The UI displays a clear notice informing viewers that temporary storage is active.

### Option 2: Render Starter Tier (~$7.25/mo — Persistent Demo)
- **Plan**: `Starter` ($7.00/mo) + 1 GB Persistent Disk ($0.25/mo)
- **Disk**: Mount Path `/var/data` (Name `fmcg-data`, 1 GB)
- **Storage Mode**: `FMCG_STORAGE_MODE=demo_persistent_sqlite`
- **Confirmation Flag**: `ALLOW_HOSTED_DEMO_PERSISTENCE=true`
- **Database Path**: `/var/data/fmcg_store.db`
- **Behavior**: Custom orders, chats, and catalog edits survive restarts and redeploys indefinitely. Requires `numInstances: 1` for SQLite locking safety.

---

## Phase 1: Deploy API Backend on Render

### Method A: Blueprint Deployment (Render Free Tier — Recommended)
1. Log in to the [Render Dashboard](https://dashboard.render.com).
2. Click **New +** → **Blueprint**.
3. Connect your repository.
4. Render reads `render.yaml` (configured for Free tier with `demo_ephemeral_sqlite`).
5. Provide the two required environment variables when prompted:
   - `CORS_ORIGIN`: Your anticipated Vercel URL (e.g. `https://your-fmcg-app.vercel.app`) or `*` temporarily during setup.
   - `DEMO_ACCESS_PIN`: (Optional) A 4-6 digit numeric PIN to restrict demo access to authorized clients (e.g. `2026`).
6. Click **Apply**.

---

### Method B: Manual Web Service Setup (Render Free Tier)
1. In the Render Dashboard, click **New +** → **Web Service**.
2. Connect your repository.
3. Configure the service settings:
   - **Name**: `ai-business-assistant-api`
   - **Region**: `Singapore` (or region closest to you)
   - **Branch**: `master`
   - **Root Directory**: *(leave blank — repository root)*
   - **Runtime**: `Node`
   - **Build Command**:
     ```bash
     pnpm install --frozen-lockfile && pnpm --filter @ai-assistant/shared build && pnpm --filter @ai-assistant/api build
     ```
   - **Start Command**:
     ```bash
     node apps/api/dist/index.js
     ```
   - **Instance Type**: Select **Free**
4. In **Environment Variables**, add the following exact key-value pairs:

| Environment Variable | Recommended Value | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enforces production security headers and logging |
| `PORT` | `10000` | Port Render routes traffic to |
| `API_HOST` | `0.0.0.0` | Listens on all interfaces |
| `FMCG_STORAGE_MODE` | `demo_ephemeral_sqlite` | Enables temporary SQLite mode for Render Free tier |
| `ALLOW_HOSTED_DEMO_EPHEMERAL`| `true` | Explicit safety confirmation required for ephemeral mode |
| `FMCG_DB_PATH` | `/tmp/fmcg_store.db` | Writable temporary path on Render Free container |
| `DEMO_MODE` | `true` | Enables direct demo login routes |
| `DEMO_ACCESS_PIN` | `2026` *(or your PIN)* | Secures demo persona login from unauthorized public access |
| `JWT_SECRET` | *(Random 32+ char string)* | Signs session and bearer authentication tokens |
| `CORS_ORIGIN` | `https://<domain-1>.vercel.app,https://<domain-2>.vercel.app` | Comma-separated exact Vercel frontend origins (no wildcards `*`) |

5. Click **Create Web Service**.
6. Once deployed, note your service URL (e.g. `https://ai-business-assistant-api-xxxx.onrender.com`).
7. Verify health: `https://ai-business-assistant-api-xxxx.onrender.com/health` (returns 200 `{ status: "healthy" }`).

---

## Phase 2: Deploy Web Frontend on Vercel

1. Log in to the [Vercel Dashboard](https://vercel.com).
2. Click **Add New...** → **Project**.
3. Select and import the same repository.
4. In the **Configure Project** screen:
   - **Framework Preset**: `Next.js`
   - **Root Directory**: Click **Edit** and select `apps/web`.
5. Expand **Build and Output Settings**:
   - Toggle **Build Command** override to `ON` and set:
     ```bash
     cd ../.. && pnpm --filter @ai-assistant/shared build && cd apps/web && next build
     ```
   - Toggle **Install Command** override to `ON` and set:
     ```bash
     pnpm install
     ```
6. In **Environment Variables**, add the following exact key-value pairs:

| Environment Variable | Value | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_APP_URL` | `https://<your-vercel-domain>.vercel.app` | Canonical app URL for browser client |
| `NEXT_PUBLIC_API_URL` | `https://ai-business-assistant-api-xxxx.onrender.com` | Public Render API URL used by frontend browser |
| `INTERNAL_API_URL` | `https://ai-business-assistant-api-xxxx.onrender.com` | Backend URL used by Next.js Server Components & BFF routes |
| `NEXT_PUBLIC_DEMO_MODE`| `true` | Displays demo persona tabs on the sign-in page |

7. Click **Deploy**.
8. Once deployment finishes, copy the assigned Vercel URL (e.g. `https://ai-business-assistant-xxxx.vercel.app`).

---

## Phase 3: Final Cross-Origin Linkage

1. Return to the **Render Dashboard** → Your Web Service → **Environment**.
2. Update `CORS_ORIGIN` to match all exact Vercel production origins (comma-separated, no trailing slash or wildcard):
   ```env
   CORS_ORIGIN=https://ai-business-assistant-5kz7-adoxmediaindias-projects.vercel.app,https://ai-business-assistant-5kz7.vercel.app
   ```
3. Render will automatically apply the changes and restart the service.
