'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Bot,
  ArrowRight,
  Lock,
  Mail,
  AlertCircle,
  Building2,
  UserCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

const DEMO_ACCOUNTS = [
  {
    label: '⭐ Client Presentation Demo (Shree Krishna Provisions)',
    email: 'owner@metrofmcg.com',
    tenantId: 'tenant-shree-krishna-provisions-6838',
    role: 'BUSINESS_OWNER (Jaipur #6838)',
    description: 'Pre-seeded presentation workspace: Parle-G rate ₹1,000, 155 stock, Kirana catalogue',
  },
  {
    label: 'Metro Distributor Owner',
    email: 'owner@metrofmcg.com',
    tenantId: 'tenant-metro-001',
    role: 'BUSINESS_OWNER (Tenant A)',
    description: 'Full administrative control of Metro FMCG Distributorship (Delhi NCR)',
  },
  {
    label: 'Metro Warehouse Staff',
    email: 'staff@metrofmcg.com',
    tenantId: 'tenant-metro-001',
    role: 'BUSINESS_STAFF (Tenant A)',
    description: 'Operational catalog and order bookings (no owner permissions)',
  },
  {
    label: 'Apex Distributor Owner',
    email: 'owner@apexwholesale.com',
    tenantId: 'tenant-apex-002',
    role: 'BUSINESS_OWNER (Tenant B)',
    description: 'Independent tenant: Apex Wholesale Goods (Mumbai)',
  },
  {
    label: 'Platform Super Administrator',
    email: 'superadmin@platform.ai',
    tenantId: undefined,
    role: 'SUPER_ADMIN (Platform)',
    description: 'Platform management and tenant provisioning rights',
  },
  {
    label: 'Unassigned External User',
    email: 'unassigned@external.com',
    tenantId: undefined,
    role: 'NO_MEMBERSHIP',
    description: 'Authenticated account with 0 active tenant memberships',
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { login, demoLogin } = useAuth();
  const [activeTab, setActiveTab] = useState<'demo' | 'live'>('demo');
  const [email, setEmail] = useState('owner@metrofmcg.com');
  const [password, setPassword] = useState('SecurePassword123!');
  const [demoPin, setDemoPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [demoLoadingEmail, setDemoLoadingEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // In local development, DEMO_MODE defaults to true unless explicitly disabled
  const isDemoModeEnabled = process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';

  // Live Supabase Login (Regular Login)
  const handleLiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Please provide an email address.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await login(email, password);
      router.push('/');
    } catch (err: any) {
      setError(
        err.message ||
          'Live authentication failed. Please verify Supabase credentials and network connectivity.',
      );
    } finally {
      setLoading(false);
    }
  };

  // Direct Demo Login (Calls /api/v1/auth/demo-login directly)
  const handleDirectDemoLogin = async (demoEmail: string, targetTenantId?: string) => {
    setDemoLoadingEmail(`${demoEmail}:${targetTenantId || ''}`);
    setError(null);

    try {
      await demoLogin(demoEmail, targetTenantId, demoPin.trim() || undefined);
      router.push('/');
    } catch (err: any) {
      setError(err.message || 'Demo login failed. Verify API service is reachable.');
    } finally {
      setDemoLoadingEmail(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-3">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Bot className="h-7 w-7 text-slate-950 font-bold" />
        </div>
        <h2 className="text-2xl font-extrabold tracking-tight text-white">
          Sign In to AI Business Assistant
        </h2>
        <div className="flex items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <Zap className="h-3 w-3" /> DEMO MODE ACTIVE
          </span>
          <span className="text-xs text-slate-400">FMCG Wholesale Distributor</span>
        </div>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="bg-slate-950/90 border border-slate-800 py-6 px-6 shadow-2xl rounded-2xl sm:px-8 space-y-5">
          {/* Authentication Mode Tabs */}
          <div className="grid grid-cols-2 p-1 bg-slate-900 rounded-xl border border-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setActiveTab('demo');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg transition ${
                activeTab === 'demo'
                  ? 'bg-emerald-500 text-slate-950 shadow font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Instant Demo Login
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('live');
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg transition ${
                activeTab === 'live'
                  ? 'bg-slate-800 text-white shadow font-bold border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              Live Supabase Auth
            </button>
          </div>

          {error && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-start gap-2.5 text-xs text-rose-300">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-semibold">Authentication Notice:</span>
                <p className="text-[11px] leading-relaxed">{error}</p>
              </div>
            </div>
          )}

          {/* TAB 1: INSTANT DEMO LOGIN (Direct call to /api/auth/demo-login) */}
          {activeTab === 'demo' && (
            <div className="space-y-4">
              <div className="p-3 bg-emerald-950/30 border border-emerald-500/20 rounded-xl text-xs text-emerald-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-emerald-300">
                  <UserCheck className="h-4 w-4" /> Direct Demo Authentication
                </div>
                <p className="text-[11px] text-emerald-300/80 leading-relaxed">
                  Calls <code className="bg-emerald-950 px-1 py-0.5 rounded font-mono text-[10px]">POST /api/v1/auth/demo-login</code> directly.
                  Zero Supabase credentials required. Authenticates instantly with durable SQLite persistence.
                </p>
              </div>

              {/* Presentation Access PIN Input (Optional if DEMO_ACCESS_PIN is set on API) */}
              <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-xl space-y-1.5">
                <label className="flex items-center justify-between text-xs font-medium text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-emerald-400" />
                    Presentation Access PIN
                  </span>
                  <span className="text-[10px] text-slate-500 font-normal">Protected Demos Only</span>
                </label>
                <input
                  type="password"
                  value={demoPin}
                  onChange={(e) => setDemoPin(e.target.value)}
                  placeholder="Enter Access PIN (if configured on backend)"
                  className="bg-slate-950 border border-slate-700/80 text-white text-xs rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full p-2 placeholder-slate-500 font-mono tracking-wider"
                />
              </div>

              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  Select Demo Persona:
                </span>
                {DEMO_ACCOUNTS.map((acc) => {
                  const accountKey = `${acc.email}:${acc.tenantId || ''}`;
                  const isThisLoading = demoLoadingEmail === accountKey;
                  return (
                    <div
                      key={accountKey}
                      className="p-3 rounded-xl border border-slate-800/80 bg-slate-900/60 hover:bg-slate-900 hover:border-slate-700 transition flex items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white truncate">{acc.label}</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-emerald-400 border border-slate-700">
                            {acc.role.split(' ')[0]}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate">{acc.description}</p>
                        <p className="text-[10px] font-mono text-slate-500">{acc.email}</p>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(demoLoadingEmail)}
                        onClick={() => handleDirectDemoLogin(acc.email, acc.tenantId)}
                        className="shrink-0 flex items-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500 hover:text-slate-950 transition disabled:opacity-50"
                      >
                        {isThisLoading ? (
                          'Logging in...'
                        ) : (
                          <>
                            <span>Launch Demo</span>
                            <ArrowRight className="h-3 w-3" />
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2: LIVE SUPABASE AUTH (Direct call to /api/auth/login) */}
          {activeTab === 'live' && (
            <div className="space-y-4">
              <div className="p-3 bg-amber-950/30 border border-amber-500/20 rounded-xl text-xs text-amber-200 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-amber-300">
                  <Lock className="h-4 w-4" /> Live Supabase Production Mode
                </div>
                <p className="text-[11px] text-amber-300/80 leading-relaxed">
                  Calls <code className="bg-amber-950 px-1 py-0.5 rounded font-mono text-[10px]">POST /api/v1/auth/login</code> with password verification.
                  Requires live Supabase credentials (<code className="font-mono text-[10px]">SUPABASE_URL</code> and <code className="font-mono text-[10px]">SUPABASE_ANON_KEY</code>). Returns HTTP 503 if Supabase is offline.
                </p>
              </div>

              <form onSubmit={handleLiveSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300">Email Address</label>
                  <div className="mt-1 relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Mail className="h-4 w-4 text-slate-500" />
                    </div>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@business.com"
                      required
                      className="bg-slate-900 border border-slate-700 text-white text-sm rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full pl-10 p-2.5 placeholder-slate-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300">Password</label>
                  <div className="mt-1 relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Lock className="h-4 w-4 text-slate-500" />
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="bg-slate-900 border border-slate-700 text-white text-sm rounded-lg focus:ring-emerald-500 focus:border-emerald-500 block w-full pl-10 p-2.5"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-lg shadow-sm text-sm font-semibold text-white bg-slate-800 hover:bg-slate-700 border-slate-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-500 disabled:opacity-50 transition"
                >
                  {loading ? 'Authenticating with Supabase...' : 'Sign In with Live Supabase'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}

          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>Zero-trust multi-tenancy & RBAC</span>
            </div>
            <span className="font-mono text-[10px] text-slate-500">v1.0 Demo SaaS</span>
          </div>
        </div>
      </div>
    </div>
  );
}
