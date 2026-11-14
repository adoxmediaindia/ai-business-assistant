# AI Business Assistant SaaS

> **Enterprise-grade, Multi-tenant AI Operational Platform tailored for FMCG Wholesale Distributors.**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14.2-black.svg)](https://nextjs.org/)
[![Express](https://img.shields.io/badge/Express-4.21-lightgrey.svg)](https://expressjs.com/)
[![Prisma](https://img.shields.io/badge/Prisma-5.22-informational.svg)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC.svg)](https://tailwindcss.com/)
[![pnpm](https://img.shields.io/badge/pnpm-12.x-orange.svg)](https://pnpm.io/)

---

## 📌 Project Overview

**AI Business Assistant** provides autonomous operational assistance for wholesale distributors in the Fast-Moving Consumer Goods (FMCG) sector. It streamlines high-frequency retailer interactions, digitizes asynchronous WhatsApp and web orders, guarantees strict multi-tenant data boundaries, and maintains real-time credit and inventory guardrails.

### Initial Business Niche

- **Vertical**: FMCG Wholesale & Distribution
- **Target Users**: Distributorship Owners, Operations & Warehouse Managers, Field Sales Representatives, Retail Store Owners (Kiranas & Convenience Stores).

---

## 🏗️ Repository Architecture

This repository is maintained as a `pnpm` monorepo:

```
ai-business-assistant/
├── apps/
│   ├── web/               # Next.js 14 (App Router) Frontend + Tailwind CSS
│   └── api/               # Express + TypeScript API Backend + Prisma
├── packages/
│   └── shared/            # Shared TypeScript types, Zod schemas, & constants
├── infrastructure/        # Local Docker Compose manifests (Postgres/Redis)
├── docs/                  # Architecture & Domain specifications
├── pnpm-workspace.yaml    # Workspace definition
└── package.json           # Monorepo root scripts
```

---

## 🛠️ Technology Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide Icons
- **Backend**: Node.js 22, Express, TypeScript, Helmet, CORS, Morgan
- **Database & Storage**: Supabase PostgreSQL, Prisma ORM
- **Validation**: Zod (Runtime schemas for API payloads & Environment variables)
- **Package Manager**: `pnpm`
- **Version Control**: Git

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: `v20.0.0` or higher (`v22.x` recommended)
- **pnpm**: `v9.0.0` or higher (`v12.x` bundled)
- **Git**

### 1. Installation

Install all workspace dependencies from the root directory:

```bash
pnpm install
```

### 2. Environment Configuration

Copy the example environment configuration templates:

```bash
# Root template reference
cp .env.example .env

# Web Frontend configuration
cp apps/web/.env.example apps/web/.env.local

# API Backend configuration
cp apps/api/.env.example apps/api/.env
```

> ⚠️ **SECURITY MANDATE**: Never commit `.env` or `.env.local` files containing real production secrets. The frontend client code must **NEVER** have access to `SUPABASE_SERVICE_ROLE_KEY` or direct database connection strings.

### 3. Build Packages

Build the shared package and applications:

```bash
pnpm build
```

### 4. Running the Development Environment

Start both the frontend and backend concurrently:

```bash
pnpm dev
```

Or run services individually:

- **Web Frontend**: `pnpm dev:web` (Starts on `http://localhost:3000`)
- **API Backend**: `pnpm dev:api` (Starts on `http://localhost:4000`)

### 5. Verifying Health Endpoint

Test the API health status:

```bash
curl http://localhost:4000/health
```

Expected response:

```json
{
  "success": true,
  "data": {
    "status": "healthy",
    "timestamp": "2026-11-14T14:30:00.000Z",
    "uptimeSeconds": 12,
    "version": "0.1.0",
    "environment": "development",
    "service": "ai-business-assistant-api",
    "checks": {
      "database": "mocked_unconfigured",
      "tenantContext": "ready"
    }
  }
}
```

---

## 📜 Monorepo Scripts Reference

| Command             | Description                                                |
| :------------------ | :--------------------------------------------------------- |
| `pnpm dev`          | Runs all applications in parallel development mode         |
| `pnpm dev:web`      | Runs the Next.js web application (`http://localhost:3000`) |
| `pnpm dev:api`      | Runs the Express API backend (`http://localhost:4000`)     |
| `pnpm build`        | Sequentially builds shared packages, API, and Web frontend |
| `pnpm check-types`  | Runs `tsc --noEmit` across all packages and apps           |
| `pnpm lint`         | Runs ESLint across all projects                            |
| `pnpm format`       | Formats all code using Prettier                            |
| `pnpm format:check` | Validates formatting against Prettier rules                |

---

## 🔒 Security & Multi-Tenancy Invariants

1. **Zero Secret Exposure**: Frontend client bundles are strictly isolated from backend credentials.
2. **Tenant Scoping**: All business entities in Prisma require a `tenantId`.
3. **Defense in Depth**: Express uses Helmet security headers, CORS origin whitelisting, and strict payload caps.
4. **Environment Validation**: Zod verifies all required runtime configurations at launch.

---

## 📚 Documentation

- [System Architecture Specification](docs/architecture.md)
- [FMCG Distributor Domain Analysis](docs/niche-fmcg-distributor.md)
- [Local Infrastructure Setup](infrastructure/README.md)
