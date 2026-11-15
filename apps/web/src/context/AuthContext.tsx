'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, TenantMembership } from '@ai-assistant/shared';

interface ActiveTenant {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  activeTenant: ActiveTenant | null;
  memberships: TenantMembership[];
  loading: boolean;
  login: (email: string, password?: string, tenantId?: string) => Promise<void>;
  logout: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeTenant, setActiveTenant] = useState<ActiveTenant | null>(null);
  const [memberships, setMemberships] = useState<TenantMembership[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Initialize from sessionStorage on mount
  useEffect(() => {
    try {
      const storedToken = sessionStorage.getItem('auth_token');
      const storedUser = sessionStorage.getItem('auth_user');
      const storedTenant = sessionStorage.getItem('auth_tenant');
      const storedMemberships = sessionStorage.getItem('auth_memberships');

      if (storedToken && storedUser) {
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
        if (storedTenant) setActiveTenant(JSON.parse(storedTenant));
        if (storedMemberships) setMemberships(JSON.parse(storedMemberships));
      }
    } catch {
      // Storage unavailable or corrupted
    } finally {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password?: string, tenantId?: string) => {
    setLoading(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
      const res = await fetch(`${apiUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: password || 'SecurePassword123!', tenantId }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error?.message || 'Login failed');
      }

      const json = await res.json();
      const data = json.data;

      setUser(data.user);
      setToken(data.token);
      setActiveTenant(data.activeTenant);
      setMemberships(data.memberships);

      // Session storage (safe, transient tab storage)
      sessionStorage.setItem('auth_token', data.token);
      sessionStorage.setItem('auth_user', JSON.stringify(data.user));
      if (data.activeTenant) {
        sessionStorage.setItem('auth_tenant', JSON.stringify(data.activeTenant));
      }
      sessionStorage.setItem('auth_memberships', JSON.stringify(data.memberships));
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      if (token) {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
        await fetch(`${apiUrl}/api/v1/auth/logout`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
      }
    } catch {
      // Ignore network errors during logout
    } finally {
      setUser(null);
      setToken(null);
      setActiveTenant(null);
      setMemberships([]);
      sessionStorage.clear();
    }
  };

  const switchTenant = async (tenantId: string) => {
    const mem = memberships.find((m) => m.tenantId === tenantId);
    if (mem && mem.tenant) {
      const newActive: ActiveTenant = {
        id: mem.tenant.id,
        name: mem.tenant.name,
        slug: mem.tenant.slug,
        role: mem.role,
      };
      setActiveTenant(newActive);
      sessionStorage.setItem('auth_tenant', JSON.stringify(newActive));
    }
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
        logout,
        switchTenant,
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
