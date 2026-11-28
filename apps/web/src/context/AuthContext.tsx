'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, TenantMembership } from '@ai-assistant/shared';

export interface ActiveTenant {
  id: string;
  name: string;
  slug: string;
  role: string;
  city?: string;
}

export interface AuthContextType {
  user: User | null;
  token: string | null;
  activeTenant: ActiveTenant | null;
  memberships: TenantMembership[];
  loading: boolean;
  login: (email: string, password?: string, tenantId?: string) => Promise<void>;
  demoLogin: (email: string, tenantId?: string, pin?: string) => Promise<void>;
  logout: () => Promise<void>;
  switchTenant: (tenantId: string, directTenant?: Partial<ActiveTenant>) => Promise<void>;
  setWorkspaceActive: (newActive: ActiveTenant, updatedMemberships?: TenantMembership[]) => void;
  refreshSession: (targetTenantId?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function setTenantCookie(tenantId: string) {
  if (typeof document !== 'undefined') {
    document.cookie = `ai_active_tenant_id=${encodeURIComponent(tenantId)}; path=/; max-age=31536000; SameSite=Lax`;
  }
}

function removeTenantCookie() {
  if (typeof document !== 'undefined') {
    document.cookie = 'ai_active_tenant_id=; path=/; max-age=0; SameSite=Lax';
  }
}

function getSavedTenantId(): string | null {
  if (typeof window === 'undefined') return null;
  const fromLocal = localStorage.getItem('ai_active_tenant_id');
  if (fromLocal) return fromLocal;
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|; )ai_active_tenant_id=([^;]*)/);
    if (match) return decodeURIComponent(match[1]);
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeTenant, setActiveTenant] = useState<ActiveTenant | null>(null);
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshSession = async (targetTenantId?: string) => {
    try {
      const activeId =
        targetTenantId ||
        activeTenant?.id ||
        getSavedTenantId();

      const headers: Record<string, string> = {};
      if (activeId) {
        headers['x-tenant-id'] = activeId;
      }

      const res = await fetch('/api/auth/session', {
        method: 'GET',
        cache: 'no-store',
        headers,
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          setUser(json.data.user);
          if (json.data.activeTenant) {
            setActiveTenant(json.data.activeTenant);
            if (typeof window !== 'undefined') {
              localStorage.setItem('ai_active_tenant_id', json.data.activeTenant.id);
              setTenantCookie(json.data.activeTenant.id);
            }
          }
          if (json.data.memberships) {
            setMemberships(json.data.memberships);
          }
        }
      }
    } catch {
      // Non-blocking
    }
  };

  // Initialize session via secure BFF Route Handler on mount
  useEffect(() => {
    async function loadSession() {
      try {
        const savedTenantId = getSavedTenantId();
        const headers: Record<string, string> = {};
        if (savedTenantId) {
          headers['x-tenant-id'] = savedTenantId;
        }

        const res = await fetch('/api/auth/session', {
          method: 'GET',
          cache: 'no-store',
          headers,
        });
        if (res.ok) {
          const json = await res.json();
          if (json.success && json.data) {
            setUser(json.data.user);
            setActiveTenant(json.data.activeTenant);
            setMemberships(json.data.memberships || []);
            const savedToken = typeof window !== 'undefined' ? sessionStorage.getItem('ai_auth_token') : null;
            const effectiveToken = json.data.token || savedToken || 'cookie-backed-session';
            setToken(effectiveToken);
            if (json.data.token && typeof window !== 'undefined') {
              sessionStorage.setItem('ai_auth_token', json.data.token);
            }
            if (json.data.activeTenant?.id && typeof window !== 'undefined') {
              localStorage.setItem('ai_active_tenant_id', json.data.activeTenant.id);
              setTenantCookie(json.data.activeTenant.id);
            }
          }
        }
      } catch {
        // Session lookup failed or unauthenticated
      } finally {
        setLoading(false);
      }
    }

    loadSession();
  }, []);

  const login = async (email: string, password?: string, tenantId?: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, tenantId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Login failed');
      }

      const data = json.data;
      setUser(data.user);
      setActiveTenant(data.activeTenant);
      setMemberships(data.memberships || []);
      setToken('cookie-backed-session');
      if (data.activeTenant?.id && typeof window !== 'undefined') {
        localStorage.setItem('ai_active_tenant_id', data.activeTenant.id);
        setTenantCookie(data.activeTenant.id);
      }
    } finally {
      setLoading(false);
    }
  };

  const demoLogin = async (email: string, tenantId?: string, pin?: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, tenantId, pin }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Demo login failed');
      }

      const data = json.data;
      setUser(data.user);
      setActiveTenant(data.activeTenant);
      setMemberships(data.memberships || []);
      const effectiveToken = data.token || 'cookie-backed-session';
      setToken(effectiveToken);
      if (typeof window !== 'undefined') {
        if (data.token) {
          sessionStorage.setItem('ai_auth_token', data.token);
        }
        if (data.activeTenant?.id) {
          localStorage.setItem('ai_active_tenant_id', data.activeTenant.id);
          setTenantCookie(data.activeTenant.id);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
      });
    } catch {
      // Ignore network errors during logout
    } finally {
      setUser(null);
      setToken(null);
      setActiveTenant(null);
      setMemberships([]);
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('ai_auth_token');
        localStorage.removeItem('ai_active_tenant_id');
        removeTenantCookie();
      }
    }
  };

  const setWorkspaceActive = (newActive: ActiveTenant, updatedMemberships?: TenantMembership[]) => {
    setActiveTenant(newActive);
    if (typeof window !== 'undefined') {
      localStorage.setItem('ai_active_tenant_id', newActive.id);
      setTenantCookie(newActive.id);
    }
    if (updatedMemberships && updatedMemberships.length > 0) {
      setMemberships(updatedMemberships);
    } else {
      setMemberships((prev) => {
        if (prev.some((m) => m.tenantId === newActive.id)) return prev;
        const newMem: TenantMembership = {
          id: `mem-${newActive.id}`,
          tenantId: newActive.id,
          userId: user?.id || 'usr-demo-owner-001',
          role: (newActive.role as any) || 'BUSINESS_OWNER',
          status: 'ACTIVE',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tenant: {
            id: newActive.id,
            name: newActive.name,
            slug: newActive.slug,
            city: newActive.city || '',
            status: 'ACTIVE',
            plan: 'TRIAL',
          } as any,
        };
        return [newMem, ...prev];
      });
    }
  };

  const switchTenant = async (tenantId: string, directTenant?: Partial<ActiveTenant>) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('ai_active_tenant_id', tenantId);
      setTenantCookie(tenantId);
    }
    const mem = memberships.find((m) => m.tenantId === tenantId);
    if (mem && mem.tenant) {
      setActiveTenant({
        id: mem.tenant.id,
        name: mem.tenant.name,
        slug: mem.tenant.slug,
        role: mem.role,
        city: (mem.tenant as any).city,
      });
    } else if (directTenant && directTenant.name) {
      setActiveTenant({
        id: tenantId,
        name: directTenant.name,
        slug: directTenant.slug || tenantId,
        role: directTenant.role || 'BUSINESS_OWNER',
        city: directTenant.city,
      });
    }

    await refreshSession(tenantId);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        activeTenant,
        memberships,
        loading,
        login,
        demoLogin,
        logout,
        switchTenant,
        setWorkspaceActive,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
