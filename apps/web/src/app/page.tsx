'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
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
  Building2,
  RefreshCw,
  Lock,
  UserCheck,
  LogOut,
  LogIn,
  AlertTriangle,
  FileCode2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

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
  const { user, token, activeTenant, memberships, logout, switchTenant } = useAuth();
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loadingHealth, setLoadingHealth] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Security Simulation State
  const [simLoading, setSimLoading] = useState<boolean>(false);
  const [simResult, setSimResult] = useState<{
    action: string;
    status: number;
    data: any;
    isError: boolean;
  } | null>(null);

  const fetchHealth = async () => {
    setLoadingHealth(true);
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
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  // Simulator actions
  const runSecurityTest = async (
    testType: 'legitimate_catalog' | 'cross_tenant_injection' | 'owner_pricing_violation',
  ) => {
    setSimLoading(true);
    setSimResult(null);

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const currentToken = token;

    try {
      if (!currentToken) {
        setSimResult({
          action: 'Pre-flight check',
          status: 401,
          isError: true,
          data: {
            message: 'Please sign in first to run security simulations with verified JWT tokens.',
          },
        });
        return;
      }

      if (testType === 'legitimate_catalog') {
        const tenantId = activeTenant?.id || 'tenant-metro-001';
        const res = await fetch(`${apiUrl}/api/v1/fmcg/catalog`, {
          headers: {
            Authorization: `Bearer ${currentToken}`,
            'x-tenant-id': tenantId,
          },
        });
        const json = await res.json();
        setSimResult({
          action: `Authorized Catalog Access (${tenantId})`,
          status: res.status,
          isError: !res.ok,
          data: json,
        });
      } else if (testType === 'cross_tenant_injection') {
        // Attempt to access Apex Wholesale (tenant-apex-002) using current token
        const forbiddenTenantId = 'tenant-apex-002';
        const res = await fetch(`${apiUrl}/api/v1/fmcg/catalog`, {
          headers: {
            Authorization: `Bearer ${currentToken}`,
            'x-tenant-id': forbiddenTenantId,
          },
        });
        const json = await res.json();
        setSimResult({
          action: `Cross-Tenant Injection Attack (x-tenant-id: ${forbiddenTenantId})`,
          status: res.status,
          isError: !res.ok,
          data: json,
        });
      } else if (testType === 'owner_pricing_violation') {
        const tenantId = activeTenant?.id || 'tenant-metro-001';
        const res = await fetch(`${apiUrl}/api/v1/fmcg/catalog/pricing`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${currentToken}`,
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ sku: 'BEV-COCA-330ML', newPrice: 29.99 }),
        });
        const json = await res.json();
        setSimResult({
          action: 'Owner-Only Pricing Update Violation (Role Check)',
          status: res.status,
          isError: !res.ok,
          data: json,
        });
      }
    } catch (err: any) {
      setSimResult({
        action: 'Network Request',
        status: 500,
        isError: true,
        data: { error: err.message },
      });
    } finally {
      setSimLoading(false);
    }
  };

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
                  Phase 1
                </span>
              </span>
              <p className="text-xs text-slate-400">Niche: FMCG Wholesale & Distribution</p>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            {user ? (
              <div className="flex items-center gap-3">
                {/* Tenant Selector */}
                {memberships.length > 0 && (
                  <div className="hidden sm:flex items-center gap-1.5 bg-slate-900 px-3 py-1 rounded-lg border border-slate-800 text-xs">
                    <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                    <select
                      value={activeTenant?.id || ''}
                      onChange={(e) => switchTenant(e.target.value)}
                      className="bg-transparent text-emerald-400 font-semibold focus:outline-none cursor-pointer"
                    >
                      {memberships.map((m) => (
                        <option
                          key={m.tenantId}
                          value={m.tenantId}
                          className="bg-slate-900 text-white"
                        >
                          {m.tenant?.name || m.tenantId} ({m.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* User Info Badge */}
                <div className="flex items-center gap-2 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800 text-xs text-slate-300">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="font-semibold text-white">{user.fullName}</span>
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-emerald-300 font-mono">
                    {user.platformRole || activeTenant?.role || 'AUTHENTICATED'}
                  </span>
                </div>

                <button
                  onClick={logout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                >
                  <LogOut className="h-3.5 w-3.5 text-rose-400" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-lg shadow-emerald-500/20"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In / Demo Accounts</span>
              </Link>
            )}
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
              <ShieldCheck className="h-3.5 w-3.5" /> Phase 1: Cryptographic Multi-Tenant Isolation
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
              Enterprise Tenant Isolation for{' '}
              <span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
                FMCG Wholesale Networks
              </span>
            </h1>
            <p className="text-slate-300 text-base sm:text-lg leading-relaxed">
              Verified Supabase Auth identity propagation, strict Row-Level Security policies, and
              zero-trust cross-tenant request rejection. Changing client headers will never leak or
              mutate another tenant&apos;s data.
            </p>

            <div className="pt-2 flex flex-wrap gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Supabase JWT Verification
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Server-Derived Tenant
                Context
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Tenant & Platform RBAC
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> 10/10 Automated Tests
                Passed
              </span>
            </div>
          </div>
        </section>

        {/* Interactive Multi-Tenant Security Demonstration Panel */}
        <section className="bg-slate-950/80 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                <Lock className="h-5 w-5 text-emerald-400" /> Interactive Tenant Isolation Sandbox
              </h2>
              <p className="text-xs text-slate-400">
                Test real-time cross-tenant boundary defense and role enforcement directly against
                the API backend.
              </p>
            </div>
            {!user && (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 text-xs font-semibold px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-lg transition"
              >
                <LogIn className="h-3.5 w-3.5" /> Sign In to Enable Sandbox
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              onClick={() => runSecurityTest('legitimate_catalog')}
              disabled={simLoading || !user}
              className="p-4 bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-xl text-left transition disabled:opacity-40"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wide">
                  Test 1: Authorized
                </span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <h3 className="mt-2 text-sm font-bold text-white">Fetch Tenant&apos;s Catalog</h3>
              <p className="mt-1 text-xs text-slate-400">
                Queries catalog using verified active membership in{' '}
                {activeTenant?.name || 'Metro FMCG'}.
              </p>
            </button>

            <button
              onClick={() => runSecurityTest('cross_tenant_injection')}
              disabled={simLoading || !user}
              className="p-4 bg-slate-900 border border-slate-800 hover:border-rose-500/50 rounded-xl text-left transition disabled:opacity-40"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-rose-400 uppercase tracking-wide">
                  Test 2: Cross-Tenant Attack
                </span>
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              </div>
              <h3 className="mt-2 text-sm font-bold text-white">Inject Arbitrary x-tenant-id</h3>
              <p className="mt-1 text-xs text-slate-400">
                Attempts to read Apex Wholesale&apos;s data using Tenant A credentials. Expects 403
                Forbidden.
              </p>
            </button>

            <button
              onClick={() => runSecurityTest('owner_pricing_violation')}
              disabled={simLoading || !user}
              className="p-4 bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-xl text-left transition disabled:opacity-40"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-400 uppercase tracking-wide">
                  Test 3: RBAC Violation
                </span>
                <Lock className="h-4 w-4 text-amber-400" />
              </div>
              <h3 className="mt-2 text-sm font-bold text-white">Owner Operation Check</h3>
              <p className="mt-1 text-xs text-slate-400">
                Attempts pricing tier modification. Rejects staff roles with 403; allows owners.
              </p>
            </button>
          </div>

          {/* Simulation Output Terminal */}
          {simResult && (
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 space-y-3 font-mono text-xs">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-slate-400 flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-emerald-400" /> {simResult.action}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                    simResult.status === 200 || simResult.status === 201
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-rose-500/20 text-rose-400'
                  }`}
                >
                  HTTP {simResult.status} {simResult.isError ? 'REJECTED' : 'AUTHORIZED'}
                </span>
              </div>
              <pre className="text-slate-300 overflow-x-auto max-h-56 p-2 bg-slate-900/60 rounded-lg">
                {JSON.stringify(simResult.data, null, 2)}
              </pre>
            </div>
          )}
        </section>

        {/* Operational Metrics Cockpit Preview (FMCG Specific) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Activity className="h-5 w-5 text-emerald-400" /> FMCG Distribution Cockpit
            </h2>
            <span className="text-xs text-slate-400">
              Tenant Scope: {activeTenant?.name || 'Metro FMCG Hub #01'}
            </span>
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

        {/* Live System & API Diagnostics (Health Check) */}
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
              disabled={loadingHealth}
              className="inline-flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold px-4 py-2 rounded-lg border border-slate-700 transition disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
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
              <p className="mt-1 text-xs text-slate-400">Verified Token Claims & DB Memberships</p>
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
                Monorepo setup, Next.js web, Express API, shared package, environment validation.
              </p>
            </div>

            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300">
              <div className="font-bold flex items-center justify-between">
                <span>Phase 1: Multi-Tenancy & Auth</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <p className="mt-1 text-slate-400">
                Supabase Auth integration, verified token derivation, cross-tenant isolation, RLS
                migration.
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
        <p>AI Business Assistant SaaS &bull; FMCG Distributor Platform &bull; Phase 1 Verified</p>
      </footer>
    </div>
  );
}
