# Private Simulator Demo Deployment Guide (Vercel + Render)

This document provides step-by-step instructions for deploying a **private, simulator-only client presentation demo** of the AI Business Assistant:
- **Web Frontend**: Next.js 14 App Router deployed on **Vercel**
- **API Backend**: Express TypeScript API deployed on **Render**
- **Persistence**: Single-instance SQLite stored on a dedicated **Render Persistent Disk** (`/var/data/fmcg_store.db`)

---

## ⚠️ Critical Constraints & Cost Warning

1. **Free Tier Ephemeral Disk Blocker**:
   - Render's **Free Tier** uses an ephemeral container filesystem. Any SQLite database created on the free tier **will be permanently erased** whenever the container spins down (after 15 minutes of inactivity) or restarts.
   - To preserve user changes, Kirana catalog edits, orders, and presentation workspace data across restarts, a **Persistent Disk** is strictly required.
2. **Required Plan & Estimated Cost**:
   - Render Persistent Disks require at least the **Starter Web Service plan** ($7.00/month).
   - A 1 GB Persistent Disk costs **$0.25/month**.
   - **Total estimated hosting cost on Render: ~$7.25/month** (prorated by Render).
   - Vercel Web hosting is supported on the **Hobby (Free)** tier.
3. **Single Instance Invariant**:
   - `numInstances` **MUST be 1**. SQLite uses OS-level file locks and cannot be safely mounted across multiple horizontal instances simultaneously.
4. **Simulator Mode Only**:
   - All external telephony, Meta WhatsApp, and Razorpay integrations remain simulated (`live: false`). No real SMS, WhatsApp messages, phone calls, or bank debits will be made.

---

## Phase 1: Deploy API Backend on Render

You can deploy using either the Blueprint file (`render.yaml`) included in the repository or via manual setup in the Render Dashboard.

### Method A: Blueprint Deployment (Recommended)
1. Log in to the [Render Dashboard](https://dashboard.render.com).
2. Click **New +** → **Blueprint**.
3. Connect your GitHub/GitLab repository containing this project.
4. Render will read `render.yaml` automatically.
5. Provide the two required environment variables when prompted:
   - `CORS_ORIGIN`: Your anticipated Vercel URL (e.g. `https://your-fmcg-app.vercel.app`) or `*` temporarily during setup.
   - `DEMO_ACCESS_PIN`: (Optional) A 4-6 digit numeric PIN to restrict demo access to authorized clients (e.g. `2026`).
6. Click **Apply**. Render will provision the Starter service and the 1 GB Persistent Disk mounted at `/var/data`.

---

### Method B: Manual Dashboard Setup
1. In the Render Dashboard, click **New +** → **Web Service**.
2. Connect your repository.
3. Configure the service settings:
   - **Name**: `ai-business-assistant-api`
   - **Region**: `Singapore` (or region closest to your client)
   - **Branch**: `master` (or your active demo branch)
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
   - **Instance Type**: Select **Starter** ($7/mo)
4. Scroll down to **Advanced** → **Disks** and click **Add Disk**:
   - **Name**: `fmcg-data`
   - **Mount Path**: `/var/data`
   - **Size**: `1 GB`
5. In **Environment Variables**, add the following exact key-value pairs:

| Environment Variable | Recommended Value | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enforces production security headers and logging |
| `PORT` | `10000` | Port Render routes traffic to |
| `API_HOST` | `0.0.0.0` | Listens on all interfaces |
| `FMCG_STORAGE_MODE` | `demo_persistent_sqlite` | Enables durable SQLite mode guarded for hosted demos |
| `ALLOW_HOSTED_DEMO_PERSISTENCE`| `true` | Explicit safety confirmation required by the API |
| `FMCG_DB_PATH` | `/var/data/fmcg_store.db` | Points storage to the mounted persistent disk |
| `DEMO_MODE` | `true` | Enables direct demo login routes |
| `DEMO_ACCESS_PIN` | `2026` *(or your PIN)* | Secures demo persona login from unauthorized public access |
| `JWT_SECRET` | *(Random 32+ char string)* | Signs session and bearer authentication tokens |
| `CORS_ORIGIN` | `https://<your-web-app>.vercel.app` | Allows cross-domain requests from your Vercel frontend |

6. Click **Create Web Service**.
7. Once deployed, note your service URL (e.g. `https://ai-business-assistant-api-xxxx.onrender.com`).
8. Verify health in your browser: `https://ai-business-assistant-api-xxxx.onrender.com/health`.
   - Expected response: `{"success": true, "data": {"status": "healthy", ...}}`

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
2. Update `CORS_ORIGIN` to match your exact Vercel URL:
   ```env
   CORS_ORIGIN=https://ai-business-assistant-xxxx.vercel.app
   ```
   *(If you also want Vercel preview branch deployments to work, comma-separate them: `https://ai-business-assistant-xxxx.vercel.app,https://ai-business-assistant-git-main-xxxx.vercel.app`)*
3. Render will automatically apply the changes and restart the service without losing persistent disk data.

---

## Phase 4: Verification & Acceptance Test Checklist

Perform this smoke test on the live deployment to ensure client readiness:

- [ ] **1. Presentation PIN Protection**:
  - Open `https://<your-vercel-domain>.vercel.app/login`.
  - Try clicking **Launch Demo** without entering the PIN.
  - Verify that the app displays a clear notification requiring the PIN.
  - Enter the configured PIN and click **Launch Demo**. Login succeeds.
- [ ] **2. Clean Presentation Workspace**:
  - Select **⭐ Client Presentation Demo (Shree Krishna Provisions)**.
  - Verify header shows `Shree Krishna Provisions (Jaipur)`.
  - Navigate to **Inventory** tab:
    - Verify **Parle-G Biscuit 250g (Case of 48)** is present with **Wholesale Rate ₹1,000** and **Stock 155 cartons**.
- [ ] **3. Strict Non-Ordering Intent Check**:
  - Navigate to **WhatsApp Chat Simulator**.
  - Send: *"Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?"*
  - Verify bot responds with rate ₹1,000 and current stock 155 cartons.
  - Navigate to **Order Bookings**: Verify **0 new orders** were created.
- [ ] **4. Explicit Order Flow**:
  - In chat, send: *"10 carton Parle-G order book kar do"*.
  - Verify bot books a pending order for exactly 10 cartons.
  - Navigate to **Order Bookings**: Verify order is pending owner approval.
- [ ] **5. Persistence Across Container Restarts**:
  - In the Render Dashboard, trigger a **Manual Deploy** or restart the service.
  - Refresh the Vercel web app.
  - Verify that the booked order, chat history, and stock remain intact.
