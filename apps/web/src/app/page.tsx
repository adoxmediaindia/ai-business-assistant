'use client';

import React, { useState, useEffect } from 'react';
import {
  Boxes,
  ShieldCheck,
  TrendingUp,
  Store,
  Bot,
  Activity,
  CheckCircle2,
  Server,
  Layers,
  ArrowRight,
  Database,
  Building2,
  RefreshCw,
} from 'lucide-react';

interface HealthData {
  status: string;
  uptimeSeconds: number;
  version: string;
  environment: string;
  system?: {
    memoryUsageMB: number;
    nodeVersion: string;
  };
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const fetchHealth = async () => {
    setLoading(true);
    setApiError(null);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/health`);
      if (!res.ok) {
        throw new Error(`API returned HTTP ${res.status}`);
      }
      const json = await res.json();
      setHealth(json.data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reach API';
      setApiError(msg);
      setHealth(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col selection:bg-emerald-500 selection:text-white">
      {/* Top Navigation */}
      <header className="border-b border-slate-800 bg-slate-950/70 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Bot className="h-6 w-6 text-slate-950 font-bold" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white flex items-center gap-2">
                AI Business Assistant
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                  v0.1.0
                </span>
              </span>
              <p className="text-xs text-slate-400">Niche: FMCG Wholesale & Distribution</p>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <div className="hidden md:flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-300">
              <Building2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Tenant Scope:</span>
              <span className="font-semibold text-emerald-400">Metro FMCG Hub #01</span>
            </div>
            <div className="flex items-center space-x-1.5 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-xs text-emerald-400 font-medium">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span>Phase 0 Ready</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        {/* Hero Section */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-slate-800 p-8 sm:p-12 shadow-2xl">
          <div className="absolute top-0 right-0 -mt-10 -mr-10 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
          <div className="max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="h-3.5 w-3.5" /> Commercial-Grade Multi-Tenant Architecture
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
              Next-Gen Autonomous Operations for{' '}
              <span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
                FMCG Distributors
              </span>
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed">
              Consolidate retailer order intake, enforce real-time credit limits, automate stock
              reordering, and orchestrate field sales beats with multi-tenant row-level isolation.
            </p>

            <div className="pt-2 flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Next.js 14 App Router
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Express + TypeScript API
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Supabase PostgreSQL &
                Prisma
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Zero-Trust Tenant Scoping
              </span>
            </div>
          </div>
        </section>

        {/* Operational Metrics Cockpit Preview (FMCG Specific) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Activity className="h-5 w-5 text-emerald-400" /> FMCG Distribution Cockpit Preview
            </h2>
            <span className="text-xs text-slate-400">Mock Data / Phase 0 Placeholder</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 hover:border-slate-700 transition">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs uppercase font-semibold">Active Retailers</span>
                <Store className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-3 text-2xl font-bold text-white">1,420</div>
              <p className="mt-1 text-xs text-slate-400">Covering 14 delivery zones</p>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 hover:border-slate-700 transition">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs uppercase font-semibold">Today&apos;s Order Pipeline</span>
                <TrendingUp className="h-4 w-4 text-teal-400" />
              </div>
              <div className="mt-3 text-2xl font-bold text-white">385 Orders</div>
              <p className="mt-1 text-xs text-slate-400">82% automated via WhatsApp & Web</p>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 hover:border-slate-700 transition">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs uppercase font-semibold">FMCG Catalog SKUs</span>
                <Boxes className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-3 text-2xl font-bold text-white">2,850 SKUs</div>
              <p className="mt-1 text-xs text-amber-400/90 font-medium">
                12 SKUs near safety threshold
              </p>
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 hover:border-slate-700 transition">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs uppercase font-semibold">Credit Risk Guard</span>
                <ShieldCheck className="h-4 w-4 text-indigo-400" />
              </div>
              <div className="mt-3 text-2xl font-bold text-white">$48.2k</div>
              <p className="mt-1 text-xs text-slate-400">96.4% receivables within terms</p>
            </div>
          </div>
        </section>

        {/* Live System & API Diagnostics (Phase 0 Health Check) */}
        <section className="bg-slate-950/80 border border-slate-800 rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Server className="h-5 w-5 text-emerald-400" /> Live Backend Health Diagnostics
              </h3>
              <p className="text-xs text-slate-400">
                Direct health check probe verifying API availability, memory, and runtime metadata.
              </p>
            </div>
            <button
              onClick={fetchHealth}
              disabled={loading}
              className="inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded-lg border border-slate-700 transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Re-probe Health Endpoint
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">API Endpoint Status</span>
              <div className="mt-2 flex items-center gap-2">
                {health?.status === 'healthy' ? (
                  <>
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
                    <span className="text-sm font-semibold text-emerald-400">HEALTHY (200 OK)</span>
                  </>
                ) : apiError ? (
                  <>
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500"></span>
                    <span className="text-sm font-semibold text-rose-400">
                      OFFLINE / UNREACHABLE
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-slate-400">Probing...</span>
                )}
              </div>
              {apiError && (
                <p className="mt-1 text-xs text-rose-400/80 font-mono">
                  {apiError} (Ensure `pnpm dev:api` is running on port 4000)
                </p>
              )}
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">
                Process Uptime & Environment
              </span>
              <div className="mt-2">
                <span className="text-sm font-semibold text-white">
                  {health ? `${health.uptimeSeconds}s uptime` : '--'}
                </span>
                <span className="ml-2 text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                  {health?.environment || 'dev'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Node {health?.system?.nodeVersion || process.version}
              </p>
            </div>

            <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4">
              <span className="text-xs text-slate-400 font-medium">Architecture Isolation</span>
              <div className="mt-2 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-semibold text-slate-200">
                  Tenant Scoping Enforced
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">Row-Level Security & x-tenant-id Guard</p>
            </div>
          </div>
        </section>

        {/* Phase Roadmap Overview */}
        <section className="border border-slate-800 rounded-2xl p-6 bg-slate-950/40 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-400" /> Roadmap & Implementation Milestones
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
              <div className="font-bold flex items-center justify-between">
                <span>Phase 0: Foundation</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <p className="mt-1 text-slate-400">
                Monorepo setup, Next.js web, Express API, shared package, Prisma schema, strict
                isolation.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">
              <div className="font-semibold text-slate-300">Phase 1: Multi-Tenancy & Auth</div>
              <p className="mt-1">
                Supabase Auth integration, RBAC claims, organization onboarding, tenant invitation
                flow.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">
              <div className="font-semibold text-slate-300">Phase 2: FMCG Core Catalog</div>
              <p className="mt-1">
                Product SKU management, retailer registry, beat routing, credit limits, order
                lifecycle.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">
              <div className="font-semibold text-slate-300">Phase 3: AI Assistant Engine</div>
              <p className="mt-1">
                Conversational order parser, WhatsApp bot pipeline, stock reorder intelligence.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-slate-950 py-6 text-center text-xs text-slate-500">
        <p>
          AI Business Assistant SaaS &bull; FMCG Distributor Platform &bull; Phase 0 Initialized
        </p>
      </footer>
    </div>
  );
}
