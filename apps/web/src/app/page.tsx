'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import {
  Bot,
  LayoutDashboard,
  Sparkles,
  MessageSquareQuote,
  ShoppingCart,
  Boxes,
  Users,
  BookOpen,
  Clock,
  PhoneMissed,
  PhoneCall,
  HelpCircle,
  Sliders,
  Settings as SettingsIcon,
  ShieldCheck,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Send,
  Plus,
  RefreshCw,
  LogOut,
  LogIn,
  Search,
  Printer,
  ChevronRight,
  UserCheck,
  Zap,
  Lock,
  ArrowRight,
  FileText,
  CreditCard,
  QrCode,
  Menu,
  X,
  Phone,
  Check,
  Ban,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { InvoiceModal } from '@/components/InvoiceModal';
import {
  FMCGItem,
  FMCGCustomer,
  FMCGOrderDetail,
  FMCGReceivable,
  FMCGConversation,
  FMCGMessage,
  FMCGJob,
  FMCGMissedCall,
  FMCGCallLog,
  FMCGKnowledgeBaseEntry,
  FMCGRule,
  FMCGDistributorSettings,
} from '@ai-assistant/shared';

type TabType =
  | 'dashboard'
  | 'demo-setup'
  | 'live-chat'
  | 'orders'
  | 'inventory'
  | 'customers'
  | 'udhaar'
  | 'followups'
  | 'missed-calls'
  | 'call-logs'
  | 'kb'
  | 'rules'
  | 'settings'
  | 'audit-log'
  | 'security';

export default function MasterDashboardPage() {
  const { user, token, activeTenant, memberships, logout, switchTenant, setWorkspaceActive } = useAuth();
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Tenant Scope State
  const currentTenantId = activeTenant?.id || 'tenant-metro-001';

  // Domain Data States
  const [loading, setLoading] = useState(false);
  const [metrics, setMetrics] = useState<any>(null);
  const [items, setItems] = useState<FMCGItem[]>([]);
  const [customers, setCustomers] = useState<FMCGCustomer[]>([]);
  const [orders, setOrders] = useState<FMCGOrderDetail[]>([]);
  const [receivables, setReceivables] = useState<FMCGReceivable[]>([]);
  const [conversations, setConversations] = useState<FMCGConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<FMCGMessage[]>([]);
  const [jobs, setJobs] = useState<FMCGJob[]>([]);
  const [missedCalls, setMissedCalls] = useState<FMCGMissedCall[]>([]);
  const [callLogs, setCallLogs] = useState<FMCGCallLog[]>([]);
  const [kbEntries, setKbEntries] = useState<FMCGKnowledgeBaseEntry[]>([]);
  const [rules, setRules] = useState<FMCGRule[]>([]);
  const [settings, setSettings] = useState<FMCGDistributorSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Modals & Interactive Form States
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<FMCGOrderDetail | null>(null);
  const [editItem, setEditItem] = useState<FMCGItem | null>(null);
  const [paymentModalReceivable, setPaymentModalReceivable] = useState<FMCGReceivable | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [viewTranscriptCall, setViewTranscriptCall] = useState<FMCGCallLog | null>(null);
  const [addKbModalOpen, setAddKbModalOpen] = useState(false);
  const [newKbQuestion, setNewKbQuestion] = useState('');
  const [newKbAnswer, setNewKbAnswer] = useState('');
  const [newKbCategory, setNewKbCategory] = useState('Delivery');

  // Chat Input State
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);

  // Demo Setup Form State
  const [demoBizName, setDemoBizName] = useState('Aggarwal Provision Distributors');
  const [demoCity, setDemoCity] = useState('Jaipur');
  const [demoOwnerPhone, setDemoOwnerPhone] = useState('+919829012345');
  const [demoProspectName, setDemoProspectName] = useState('Manish Kumar');
  const [demoProspectPhone, setDemoProspectPhone] = useState('+919829099999');
  const [demoConsent, setDemoConsent] = useState(true);
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [demoFormError, setDemoFormError] = useState<string | null>(null);
  const [demoCreatedSuccess, setDemoCreatedSuccess] = useState<{
    name: string;
    city: string;
    tenantId: string;
  } | null>(null);

  // Inventory Search State
  const [invSearch, setInvSearch] = useState('');

  // Missed Call Simulation Phone
  const [simCallPhone, setSimCallPhone] = useState('+919829099999');

  // Security Simulation State (Preserved Phase 1)
  const [simResult, setSimResult] = useState<any>(null);

  // Database Persistence Status (Detects Render Free Ephemeral Mode)
  const [dbStatus, setDbStatus] = useState<{
    fmcgStorageMode?: string;
    isEphemeral?: boolean;
    databaseFilePath?: string;
    ephemeralNotice?: string | null;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const getApiUrl = () =>
    (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').trim().replace(/\/+$/, '');

  const authFetch = useCallback(
    async (path: string, options: RequestInit = {}) => {
      const apiUrl = getApiUrl();
      const explicitTenant = (options.headers as Record<string, string>)?.[`x-tenant-id`];
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-tenant-id': explicitTenant || currentTenantId,
        ...(options.headers as Record<string, string>),
      };

      const authToken =
        token && !token.startsWith('cookie-backed')
          ? token
          : typeof window !== 'undefined'
            ? sessionStorage.getItem('ai_auth_token')
            : null;

      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      return fetch(`${apiUrl}${path}`, {
        credentials: 'include',
        cache: 'no-store',
        ...options,
        headers,
      });
    },
    [currentTenantId, token],
  );

  // Load All Workspace Data
  const refreshAllData = useCallback(
    async (targetTenantId?: string) => {
      try {
        setLoading(true);
        const tenantToLoad = targetTenantId || currentTenantId;
        const headers = { 'x-tenant-id': tenantToLoad };
        const [
          dashRes,
          itemsRes,
          custRes,
          ordersRes,
          recRes,
          convRes,
          jobsRes,
          mcRes,
          callsRes,
          kbRes,
          rulesRes,
          settingsRes,
          auditRes,
          dbStatusRes,
        ] = await Promise.all([
          authFetch('/api/v1/fmcg/dashboard', { headers }),
          authFetch('/api/v1/fmcg/catalog', { headers }),
          authFetch('/api/v1/fmcg/customers', { headers }),
          authFetch('/api/v1/fmcg/orders', { headers }),
          authFetch('/api/v1/fmcg/receivables', { headers }),
          authFetch('/api/v1/fmcg/chat/conversations', { headers }),
          authFetch('/api/v1/fmcg/jobs', { headers }),
          authFetch('/api/v1/fmcg/missed-calls', { headers }),
          authFetch('/api/v1/fmcg/calls', { headers }),
          authFetch('/api/v1/fmcg/kb', { headers }),
          authFetch('/api/v1/fmcg/rules', { headers }),
          authFetch('/api/v1/fmcg/settings', { headers }),
          authFetch('/api/v1/fmcg/audit', { headers }),
          authFetch('/api/v1/fmcg/db-status', { headers }).catch(() => ({ ok: false }) as any),
        ]);

        if (dashRes.ok) setMetrics((await dashRes.json()).data);
        if (itemsRes.ok) setItems((await itemsRes.json()).data?.items || []);
        if (custRes.ok) setCustomers((await custRes.json()).data || []);
        if (ordersRes.ok) setOrders((await ordersRes.json()).data || []);
        if (recRes.ok) setReceivables((await recRes.json()).data || []);
        if (convRes.ok) {
          const convs = (await convRes.json()).data || [];
          setConversations(convs);
          if (convs.length > 0) {
            setActiveConvId((prev) => (convs.some((c: any) => c.id === prev) ? prev : convs[0].id));
          } else {
            setActiveConvId(null);
          }
        }
        if (jobsRes.ok) setJobs((await jobsRes.json()).data || []);
        if (mcRes.ok) setMissedCalls((await mcRes.json()).data || []);
        if (callsRes.ok) setCallLogs((await callsRes.json()).data || []);
        if (kbRes.ok) setKbEntries((await kbRes.json()).data || []);
        if (rulesRes.ok) setRules((await rulesRes.json()).data || []);
        if (settingsRes.ok) setSettings((await settingsRes.json()).data || null);
        if (auditRes.ok) setAuditLogs((await auditRes.json()).data || []);
        if (dbStatusRes?.ok) {
          try {
            const statusJson = await dbStatusRes.json();
            if (statusJson.data) setDbStatus(statusJson.data);
          } catch {}
        }
      } catch (err: any) {
        console.error('Failed to load dashboard data:', err);
      } finally {
        setLoading(false);
      }
    },
    [authFetch, currentTenantId, activeConvId],
  );

  useEffect(() => {
    refreshAllData();
  }, [refreshAllData]);

  // Load Messages for Active Conversation
  const loadMessages = useCallback(async () => {
    if (!activeConvId) return;
    try {
      const res = await authFetch(`/api/v1/fmcg/chat/conversations/${activeConvId}/messages`);
      if (res.ok) {
        const data = await res.json();
        setMessages(data.data || []);
      }
    } catch (err) {
      console.error('Failed to load chat messages:', err);
    }
  }, [activeConvId, authFetch]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  // Deduplicate memberships by tenantId and place Presentation Demo Workspace first
  const uniqueMemberships = useMemo(() => {
    const seen = new Set<string>();
    const filtered = memberships.filter((m) => {
      if (!m.tenantId || seen.has(m.tenantId)) return false;
      seen.add(m.tenantId);
      return true;
    });

    return filtered.sort((a, b) => {
      if (a.tenantId === 'tenant-shree-krishna-provisions-6838') return -1;
      if (b.tenantId === 'tenant-shree-krishna-provisions-6838') return 1;
      if (a.tenantId === 'tenant-metro-001') return -1;
      if (b.tenantId === 'tenant-metro-001') return 1;
      return 0;
    });
  }, [memberships]);

  const getWorkspaceOptionLabel = (m: any) => {
    const name = m.tenant?.name || m.tenantId;
    const city = (m.tenant as any)?.city;
    const shortId = m.tenantId.replace('tenant-', '').slice(-4);
    if (m.tenantId === 'tenant-shree-krishna-provisions-6838') {
      return `⭐ ${name} (${city || 'Jaipur'} #${shortId}) [Presentation Demo]`;
    }
    if (city) {
      return `${name} (${city} #${shortId})`;
    }
    return `${name} (#${shortId})`;
  };

  const handleSwitchWorkspace = async (newTenantId: string) => {
    if (newTenantId === currentTenantId) return;
    setLoading(true);
    // 1. Immediately wipe previous workspace data to prevent stale orders/items/chats from showing
    setOrders([]);
    setItems([]);
    setCustomers([]);
    setConversations([]);
    setActiveConvId(null);
    setMessages([]);
    setReceivables([]);
    setJobs([]);
    setMissedCalls([]);
    setCallLogs([]);
    setKbEntries([]);
    setRules([]);
    setMetrics(null);
    setSettings(null);

    // 2. Switch context
    await switchTenant(newTenantId);

    // 3. Refresh data for new tenant
    await refreshAllData(newTenantId);
  };

  // Auto-poll messages & jobs every 4 seconds in live demo
  useEffect(() => {
    const timer = setInterval(() => {
      loadMessages();
      authFetch('/api/v1/fmcg/jobs')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.data) setJobs(j.data);
        })
        .catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [loadMessages, authFetch]);

  // Handle Send Chat Message
  const handleSendMessage = async (customText?: string) => {
    const textToSend = customText || chatInput;
    if (!textToSend.trim() || !activeConvId) return;

    setChatSending(true);
    try {
      const res = await authFetch(
        `/api/v1/fmcg/chat/conversations/${activeConvId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: textToSend,
            direction: 'inbound',
          }),
        },
      );
      if (res.ok) {
        setChatInput('');
        await loadMessages();
        await refreshAllData();
      }
    } catch {
      showToast('Error sending message');
    } finally {
      setChatSending(false);
    }
  };

  // Handle Human Takeover Toggle
  const handleTakeoverToggle = async () => {
    if (!activeConvId) return;
    const currentConv = conversations.find((c) => c.id === activeConvId);
    const newStatus = currentConv?.status === 'bot' ? 'human' : 'bot';
    try {
      const res = await authFetch(
        `/api/v1/fmcg/chat/conversations/${activeConvId}/takeover`,
        {
          method: 'POST',
          body: JSON.stringify({ status: newStatus }),
        },
      );
      if (res.ok) {
        showToast(
          newStatus === 'human'
            ? 'Operator took over chat. Bot paused.'
            : 'Bot resumed automatic replies.',
        );
        refreshAllData();
      }
    } catch {
      showToast('Failed to update takeover status');
    }
  };

  // Handle Order Approve / Reject
  const handleApproveOrder = async (orderId: string) => {
    try {
      const res = await authFetch(`/api/v1/fmcg/orders/${orderId}/approve`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Order confirmed! Stock decremented and invoice ready.');
        refreshAllData();
      } else {
        showToast(data.error?.message || 'Approval failed');
      }
    } catch {
      showToast('Network error approving order');
    }
  };

  const handleRejectOrder = async (orderId: string) => {
    try {
      const res = await authFetch(`/api/v1/fmcg/orders/${orderId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Rejected by sales owner' }),
      });
      if (res.ok) {
        showToast('Order marked rejected. Stock untouched.');
        refreshAllData();
      }
    } catch {
      showToast('Network error rejecting order');
    }
  };

  // Handle Inventory Update
  const handleSaveItemEdit = async () => {
    if (!editItem) return;
    try {
      const res = await authFetch(`/api/v1/fmcg/catalog/${editItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          rate: Number(editItem.rate),
          stockQty: Number(editItem.stockQty),
          mrp: Number(editItem.mrp),
        }),
      });
      if (res.ok) {
        showToast(`Updated ${editItem.name}. Bot now reflects rate ₹${editItem.rate}!`);
        setEditItem(null);
        refreshAllData();
      }
    } catch {
      showToast('Failed to update product');
    }
  };

  // Handle Payment Recording
  const handleRecordPayment = async () => {
    if (!paymentModalReceivable) return;
    try {
      const res = await authFetch(
        `/api/v1/fmcg/receivables/${paymentModalReceivable.id}/pay`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: paymentAmount,
            method: 'UPI',
            reference: `UPI-${Date.now().toString().slice(-6)}`,
          }),
        },
      );
      if (res.ok) {
        showToast('Payment recorded! Pending reminder jobs auto-cancelled.');
        setPaymentModalReceivable(null);
        refreshAllData();
      }
    } catch {
      showToast('Payment recording failed');
    }
  };

  // Handle Job Cancel / Run Now
  const handleJobRunNow = async (jobId: string) => {
    try {
      const res = await authFetch(`/api/v1/fmcg/jobs/${jobId}/run-now`, {
        method: 'POST',
      });
      if (res.ok) {
        showToast('Job executed immediately!');
        refreshAllData();
      }
    } catch {
      showToast('Failed to trigger job');
    }
  };

  const handleJobCancel = async (jobId: string) => {
    try {
      const res = await authFetch(`/api/v1/fmcg/jobs/${jobId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by operator' }),
      });
      if (res.ok) {
        showToast('Job cancelled.');
        refreshAllData();
      }
    } catch {
      showToast('Failed to cancel job');
    }
  };

  // Handle Missed Call Simulation
  const handleSimulateMissedCall = async () => {
    try {
      const res = await authFetch('/api/v1/fmcg/missed-calls/simulate', {
        method: 'POST',
        body: JSON.stringify({ phone: simCallPhone }),
      });
      const json = await res.json();
      if (json.data?.isDuplicate) {
        showToast('Repeat call within 5-min deduplication window: no duplicate welcome sent.');
      } else {
        showToast('Missed call simulated! Auto-welcome sent to customer WhatsApp thread.');
      }
      refreshAllData();
    } catch {
      showToast('Missed call simulation failed');
    }
  };

  // Handle Opt-Out Toggle
  const handleOptOutToggle = async (customerId: string) => {
    try {
      const res = await authFetch(`/api/v1/fmcg/customers/${customerId}/opt-out`, {
        method: 'POST',
      });
      if (res.ok) {
        showToast('Customer opted out. All pending reminder jobs halted.');
        refreshAllData();
      }
    } catch {
      showToast('Failed to toggle opt-out');
    }
  };

  // Handle Create FMCG Demo Workspace
  const handleCreateDemo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingDemo) return; // Prevent double-clicks!

    if (!demoBizName.trim()) {
      setDemoFormError('Business name is required.');
      return;
    }
    if (!demoOwnerPhone.trim()) {
      setDemoFormError('Distributor owner phone number is required.');
      return;
    }

    setCreatingDemo(true);
    setDemoFormError(null);
    setDemoCreatedSuccess(null);

    try {
      const res = await authFetch('/api/v1/fmcg/demo/create', {
        method: 'POST',
        body: JSON.stringify({
          businessName: demoBizName.trim(),
          city: demoCity.trim() || 'Delhi NCR',
          ownerPhone: demoOwnerPhone.trim(),
          prospectName: demoProspectName.trim() || 'Retailer Prospect',
          prospectPhone: demoProspectPhone.trim() || demoOwnerPhone.trim(),
          consentGiven: demoConsent,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        // DO NOT redirect or show success. Keep form open and display useful, non-sensitive error.
        const errorMsg = data.error?.message || 'Failed to provision demo workspace. Please check your inputs.';
        setDemoFormError(errorMsg);
        showToast(`Provisioning failed: ${errorMsg}`);
        return;
      }

      // Success!
      const newTenant = data.data;
      const successInfo = {
        name: newTenant.name,
        city: newTenant.city || demoCity.trim(),
        tenantId: newTenant.tenantId,
      };

      setDemoCreatedSuccess(successInfo);
      showToast(`Workspace "${successInfo.name}" (${successInfo.city}) created & activated!`);

      // 1. Update active workspace and memberships immediately
      setWorkspaceActive(
        {
          id: newTenant.tenantId,
          name: newTenant.name,
          slug: newTenant.slug,
          city: successInfo.city,
          role: 'BUSINESS_OWNER',
        },
        newTenant.memberships,
      );

      // 2. Clear form error
      setDemoFormError(null);

      // 3. Switch to dashboard tab and refresh data specifically for this new workspace
      setActiveTab('dashboard');
      await refreshAllData(newTenant.tenantId);
    } catch (err: any) {
      setDemoFormError(err.message || 'Network error occurred while provisioning workspace.');
    } finally {
      setCreatingDemo(false);
    }
  };

  // Handle Reset Demo
  const handleResetDemo = async () => {
    if (!confirm('Are you sure you want to restore this demo workspace to factory defaults?')) {
      return;
    }
    try {
      const res = await authFetch('/api/v1/fmcg/demo/reset', { method: 'POST' });
      if (res.ok) {
        showToast('Demo workspace restored to pristine initial state!');
        refreshAllData();
      }
    } catch {
      showToast('Reset failed');
    }
  };

  // Preserved Phase 1 Security Suite Action
  const runSecurityTest = async (
    testType: 'legitimate_catalog' | 'cross_tenant_injection' | 'owner_pricing_violation',
  ) => {
    setSimResult(null);
    const apiUrl = getApiUrl();
    try {
      if (testType === 'legitimate_catalog') {
        const res = await authFetch('/api/v1/fmcg/catalog');
        const json = await res.json();
        setSimResult({
          action: `Authorized Catalog Access (${currentTenantId})`,
          status: res.status,
          data: json,
        });
      } else if (testType === 'cross_tenant_injection') {
        const forbiddenTenantId = 'tenant-apex-002';
        const res = await fetch(`${apiUrl}/api/v1/fmcg/catalog`, {
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'x-tenant-id': forbiddenTenantId,
          },
        });
        const json = await res.json();
        setSimResult({
          action: `Cross-Tenant Attack (x-tenant-id: ${forbiddenTenantId})`,
          status: res.status,
          data: json,
        });
      } else if (testType === 'owner_pricing_violation') {
        const res = await authFetch('/api/v1/fmcg/catalog/pricing', {
          method: 'PATCH',
          body: JSON.stringify({ sku: 'BEV-COCA-330ML', newPrice: 29.99 }),
        });
        const json = await res.json();
        setSimResult({
          action: 'Pricing Update Role Check',
          status: res.status,
          data: json,
        });
      }
    } catch (err: any) {
      setSimResult({ action: 'Error', status: 500, data: { error: err.message } });
    }
  };

  const activeConv = conversations.find((c) => c.id === activeConvId);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col md:flex-row antialiased selection:bg-emerald-500 selection:text-white">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white border border-emerald-500/30 px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-in slide-in-from-bottom duration-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Invoice Modal */}
      {selectedInvoiceOrder && (
        <InvoiceModal
          order={selectedInvoiceOrder}
          onClose={() => setSelectedInvoiceOrder(null)}
          distributorName={settings?.businessName}
          city={settings?.city}
          ownerPhone={settings?.ownerPhone}
        />
      )}

      {/* Edit Inventory Modal */}
      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-slate-900 text-base">Edit Product Details</h3>
              <button
                onClick={() => setEditItem(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">{editItem.sku}</p>
              <h4 className="font-bold text-slate-900 text-sm mt-0.5">{editItem.name}</h4>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Wholesale Selling Rate (₹ / {editItem.unit})
                </label>
                <input
                  type="number"
                  value={editItem.rate}
                  onChange={(e) => setEditItem({ ...editItem, rate: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Current Stock Available ({editItem.unit})
                </label>
                <input
                  type="number"
                  value={editItem.stockQty}
                  onChange={(e) => setEditItem({ ...editItem, stockQty: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-semibold mb-1">MRP (₹)</label>
                <input
                  type="number"
                  value={editItem.mrp}
                  onChange={(e) => setEditItem({ ...editItem, mrp: Number(e.target.value) })}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>
            </div>
            <p className="text-[11px] text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-200">
              💡 Rate and stock changes save directly to the database. The Live Chat bot will use this
              updated price on the next question without delay.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditItem(null)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveItemEdit}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-sm"
              >
                Save & Update Bot
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {paymentModalReceivable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-slate-900 text-base">Record Payment (Udhaar Recovery)</h3>
              <button
                onClick={() => setPaymentModalReceivable(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border text-xs space-y-1">
              <p className="text-slate-500">Retailer: <span className="font-bold text-slate-900">{paymentModalReceivable.customerStore}</span></p>
              <p className="text-slate-500">Invoice: <span className="font-mono">{paymentModalReceivable.invoiceNo}</span></p>
              <p className="text-slate-500">
                Remaining Outstanding: <span className="font-bold text-rose-600 font-mono">₹{paymentModalReceivable.remainingAmount.toLocaleString('en-IN')}</span>
              </p>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Payment Amount Received (₹)
                </label>
                <input
                  type="number"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentAmount(paymentModalReceivable.remainingAmount)}
                  className="px-2.5 py-1 text-[11px] rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                >
                  Pay Full (₹{paymentModalReceivable.remainingAmount})
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentAmount(Math.round(paymentModalReceivable.remainingAmount / 2))}
                  className="px-2.5 py-1 text-[11px] rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                >
                  Pay Half (50%)
                </button>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              ⚡ When marked paid in full, all scheduled WhatsApp follow-up reminders and AI calls for this bill are automatically cancelled.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setPaymentModalReceivable(null)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={handleRecordPayment}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-sm"
              >
                Confirm Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View Call Transcript Modal */}
      {viewTranscriptCall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                  SIMULATED AI VOICE CALL
                </span>
                <h3 className="font-bold text-slate-900 text-base mt-1">
                  Call with {viewTranscriptCall.customerName}
                </h3>
              </div>
              <button
                onClick={() => setViewTranscriptCall(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 bg-slate-50 p-2.5 rounded-lg border">
              <span>Phone: <b className="text-slate-800">{viewTranscriptCall.phone}</b></span>
              <span>Outcome: <b className="text-emerald-700 uppercase">{viewTranscriptCall.outcome}</b></span>
              <span>Duration: <b className="text-slate-800">{viewTranscriptCall.durationSeconds}s</b></span>
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                TRANSCRIPT
              </span>
              <div className="bg-slate-950 text-slate-200 font-mono text-xs p-3.5 rounded-xl max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed border border-slate-800">
                {viewTranscriptCall.transcript}
              </div>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl text-xs">
              <span className="font-bold text-emerald-900 block">AI Summary:</span>
              <p className="text-emerald-800 mt-0.5">{viewTranscriptCall.summary}</p>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setViewTranscriptCall(null)}
                className="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add FAQ Modal */}
      {addKbModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="font-bold text-slate-900 text-base">Add Distributor FAQ</h3>
              <button
                onClick={() => setAddKbModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Question</label>
                <input
                  type="text"
                  placeholder="e.g. Delivery timings kya hain?"
                  value={newKbQuestion}
                  onChange={(e) => setNewKbQuestion(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Category</label>
                <select
                  value={newKbCategory}
                  onChange={(e) => setNewKbCategory(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="Delivery & Logistics">Delivery & Logistics</option>
                  <option value="Billing & Tax">Billing & Tax</option>
                  <option value="Credit & Payment">Credit & Payment</option>
                  <option value="Schemes & Offers">Schemes & Offers</option>
                  <option value="Returns & Claims">Returns & Claims</option>
                  <option value="Operations">Operations</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Answer</label>
                <textarea
                  rows={3}
                  placeholder="Accurate factual answer..."
                  value={newKbAnswer}
                  onChange={(e) => setNewKbAnswer(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setAddKbModalOpen(false)}
                className="px-4 py-2 border rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!newKbQuestion || !newKbAnswer) return;
                  await authFetch('/api/v1/fmcg/kb', {
                    method: 'POST',
                    body: JSON.stringify({
                      question: newKbQuestion,
                      answer: newKbAnswer,
                      category: newKbCategory,
                      tags: [newKbCategory.toLowerCase()],
                    }),
                  });
                  setAddKbModalOpen(false);
                  setNewKbQuestion('');
                  setNewKbAnswer('');
                  showToast('FAQ added to Knowledge Base!');
                  refreshAllData();
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-sm"
              >
                Add Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SIDEBAR NAVIGATION (Desktop: fixed width; Mobile: responsive drawer)
          ===================================================================== */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-64 bg-slate-950 text-slate-300 flex flex-col border-r border-slate-800 transition-transform duration-300 ease-in-out md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-0 max-md:-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-slate-950">
              <Bot className="h-5 w-5 font-bold" />
            </div>
            <div>
              <span className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
                AI Business Assistant
              </span>
              <p className="text-[11px] text-emerald-400 font-mono">FMCG Distributor SaaS</p>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Current Workspace Selector */}
        <div className="p-3 border-b border-slate-800/80 bg-slate-900/40">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
            CURRENT WORKSPACE
          </label>
          <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg text-xs text-white">
            <Building2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <select
              value={currentTenantId}
              onChange={(e) => handleSwitchWorkspace(e.target.value)}
              className="bg-transparent w-full text-slate-200 text-xs font-semibold focus:outline-none cursor-pointer truncate"
            >
              {uniqueMemberships.length > 0 ? (
                uniqueMemberships.map((m) => (
                  <option key={m.tenantId} value={m.tenantId} className="bg-slate-900 text-white">
                    {getWorkspaceOptionLabel(m)}
                  </option>
                ))
              ) : (
                <option value={currentTenantId} className="bg-slate-900 text-white">
                  {settings?.businessName || activeTenant?.name || 'Metro FMCG Distributorship'} (#{currentTenantId.replace('tenant-', '').slice(-4)})
                </option>
              )}
            </select>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1 text-xs">
          <button
            onClick={() => {
              setActiveTab('dashboard');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'dashboard'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <LayoutDashboard className="h-4 w-4" />
              <span>Dashboard</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('demo-setup');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'demo-setup'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span>Demo Setup</span>
            </span>
            <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-1.5 py-0.2 rounded font-mono">
              NEW
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('live-chat');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'live-chat'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <MessageSquareQuote className="h-4 w-4" />
              <span>Live Chat</span>
            </span>
            <span className="text-[10px] bg-emerald-500 text-slate-950 font-bold px-1.5 py-0.2 rounded-full">
              Simulator
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('orders');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'orders'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShoppingCart className="h-4 w-4" />
              <span>Orders & Approvals</span>
            </span>
            {orders.filter((o) => o.status === 'pending_owner_approval').length > 0 && (
              <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded-full font-bold">
                {orders.filter((o) => o.status === 'pending_owner_approval').length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setActiveTab('inventory');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'inventory'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Boxes className="h-4 w-4" />
              <span>Inventory & Rates</span>
            </span>
            <span className="text-[10px] text-slate-500">{items.length}</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('customers');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'customers'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Users className="h-4 w-4" />
              <span>Customers / CRM</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('udhaar');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'udhaar'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <BookOpen className="h-4 w-4" />
              <span>Udhaar Ledger</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('followups');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'followups'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Clock className="h-4 w-4" />
              <span>Follow-ups & Jobs</span>
            </span>
            {jobs.filter((j) => j.status === 'pending').length > 0 && (
              <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.2 rounded-full font-bold">
                {jobs.filter((j) => j.status === 'pending').length}
              </span>
            )}
          </button>

          <button
            onClick={() => {
              setActiveTab('missed-calls');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'missed-calls'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <PhoneMissed className="h-4 w-4" />
              <span>Missed Calls</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('call-logs');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'call-logs'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <PhoneCall className="h-4 w-4" />
              <span>Call Logs</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('kb');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'kb'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <HelpCircle className="h-4 w-4" />
              <span>Knowledge Base</span>
            </span>
            <span className="text-[10px] text-slate-500">{kbEntries.length}</span>
          </button>

          <button
            onClick={() => {
              setActiveTab('rules');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'rules'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Sliders className="h-4 w-4" />
              <span>Preset Rules</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('settings');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'settings'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <SettingsIcon className="h-4 w-4" />
              <span>Settings</span>
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('audit-log');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
              activeTab === 'audit-log'
                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/60'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4" />
              <span>Audit Log</span>
            </span>
          </button>

          <div className="pt-2 border-t border-slate-800/80">
            <button
              onClick={() => {
                setActiveTab('security');
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl font-medium transition ${
                activeTab === 'security'
                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold'
                  : 'text-slate-500 hover:text-slate-300 hover:bg-slate-900/40'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Lock className="h-4 w-4" />
                <span>Security Sandbox</span>
              </span>
              <span className="text-[10px] text-slate-500 font-mono">Phase 1</span>
            </button>
          </div>
        </nav>

        {/* User Profile & Demo Mode Status */}
        <div className="p-3 border-t border-slate-800 bg-slate-900/50 space-y-2">
          {user ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 overflow-hidden">
                <div className="h-7 w-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                  {user.fullName.charAt(0)}
                </div>
                <div className="overflow-hidden">
                  <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
                  <p className="text-[10px] text-slate-400 truncate">
                    {user.platformRole || activeTenant?.role || 'BUSINESS_OWNER'}
                  </p>
                </div>
              </div>
              <button
                onClick={logout}
                title="Sign Out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-sm"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Demo Accounts</span>
            </Link>
          )}

          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
            <span className="flex items-center gap-1 font-mono">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Live Demo Ready
            </span>
            <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded font-mono">
              v1.0
            </span>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          MAIN APP CANVAS
          ===================================================================== */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* Top Navbar */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 px-4 sm:px-6 h-16 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                  {settings?.businessName || activeTenant?.name || 'Metro FMCG Distributorship'}
                </h1>
                <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                  #{currentTenantId.replace('tenant-', '').slice(-4)}
                </span>
                <span className="text-xs text-slate-400 hidden sm:inline">&bull;</span>
                <span className="text-xs font-semibold text-slate-500 hidden sm:inline">
                  {settings?.city || (activeTenant as any)?.city || 'Delhi NCR'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Authorized FMCG Wholesale Hub &bull; Owner: {settings?.ownerPhone || '+91 98765 43210'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Demo Speed Badge */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
              <Zap className="h-3 w-3 text-emerald-600 animate-pulse" />
              <span>Demo Speed ON</span>
              <span className="text-[10px] text-emerald-600 font-mono hidden sm:inline">(1h = 1m)</span>
            </div>

            {/* Simulator Mode Disclosure Badge */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
              <span>SIMULATOR</span>
            </div>

            {/* Reset Demo Button */}
            <button
              onClick={handleResetDemo}
              title="Reset current demo workspace to initial state"
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Demo</span>
            </button>
          </div>
        </header>

        {/* Content Area */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* Ephemeral Storage Warning Banner (Render Free Tier Notice) */}
          {dbStatus?.isEphemeral && (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start justify-between gap-3 text-xs text-amber-900 shadow-xs animate-in fade-in duration-200">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-amber-500/20 text-amber-700 rounded-xl shrink-0 mt-0.5">
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold tracking-wide text-amber-800">
                      RENDER FREE DEMO: TEMPORARY STORAGE ACTIVE
                    </span>
                    <span className="text-[10px] px-2 py-0.5 bg-amber-500/20 text-amber-800 font-mono rounded-full font-bold">
                      EPHEMERAL
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    This hosted demo is running on Render&apos;s Free Tier using a temporary disk path (<code className="font-mono bg-amber-100 px-1 py-0.5 rounded text-amber-800">{dbStatus.databaseFilePath || '/tmp/fmcg_store.db'}</code>).
                    Any newly created orders, test Kirana stores, or catalog edits will reset if the server sleeps after 15 minutes of inactivity, restarts, or redeploys.
                  </p>
                </div>
              </div>
            </div>
          )}
          {/* =================================================================
              TAB 1: DASHBOARD
              ================================================================= */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Workspace Creation Success Banner */}
              {demoCreatedSuccess && (
                <div className="p-4 bg-emerald-500/10 border-2 border-emerald-500/30 rounded-2xl flex items-start justify-between gap-3 shadow-sm animate-in fade-in slide-in-from-top-2 duration-300">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 bg-emerald-600 text-white rounded-xl shrink-0 shadow-xs">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                          WORKSPACE ACTIVATED
                        </span>
                        <span className="text-xs text-emerald-800 font-semibold">{demoCreatedSuccess.city}</span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900 mt-1">
                        Demo Distributorship &ldquo;{demoCreatedSuccess.name}&rdquo; Created & Activated!
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Workspace ID <code className="font-mono text-emerald-700 bg-emerald-100/60 px-1 py-0.5 rounded">{demoCreatedSuccess.tenantId}</code> has been initialized with 25 FMCG products (Kirana catalogue), 20 FAQs, and automated sales rules. You are viewing real data for this active workspace.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setDemoCreatedSuccess(null)}
                    className="text-slate-400 hover:text-slate-700 p-1 text-base leading-none font-bold"
                    title="Dismiss notification"
                  >
                    &times;
                  </button>
                </div>
              )}

              {/* Top Narrative Headline Banner */}
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-5 sm:p-6 border border-slate-800 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400"></span>
                    <span className="text-xs uppercase tracking-wider text-emerald-400 font-mono font-bold">
                      TODAY&apos;S OPERATIONS OVERVIEW
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                    {metrics?.summaryNarrative ||
                      `Aaj ye system ne 14 enquiries handle kiye, ₹0 ka order liya, aur ₹0 ki recovery chalu hai.`}
                  </h2>
                  <p className="text-xs text-slate-400">
                    All numbers reflect real-time transactions within workspace &quot;{settings?.businessName}&quot;.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('live-chat')}
                  className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-xl transition shadow-lg shadow-emerald-500/20 shrink-0 flex items-center gap-1.5"
                >
                  <MessageSquareQuote className="h-4 w-4" />
                  <span>Open WhatsApp Simulator</span>
                </button>
              </div>

              {/* Data-backed KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Enquiries Today
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono">
                      {metrics?.enquiriesToday || 14}
                    </span>
                    <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded font-bold">
                      100% Automated
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Handled by WhatsApp Bot</p>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Confirmed Orders
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-mono">
                      {metrics?.confirmedOrdersCount || orders.filter((o) => o.status === 'confirmed').length}
                    </span>
                    <span className="text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded font-bold font-mono">
                      ₹{Number(metrics?.confirmedOrdersValue || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Owner approved orders</p>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Udhaar Outstanding
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl sm:text-3xl font-extrabold text-rose-600 font-mono">
                      ₹{Number(metrics?.totalUdhaarOutstanding || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-rose-700 bg-rose-50 px-2 py-0.5 rounded font-bold">
                      Active
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Total retailer credit</p>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-1">
                  <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Recovered This Month
                  </span>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl sm:text-3xl font-extrabold text-emerald-600 font-mono">
                      ₹{Number(metrics?.recoveredThisMonth || 0).toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-bold">
                      Settled
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">Via UPI & Cash ledger</p>
                </div>
              </div>

              {/* Secondary Row Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Pending Follow-up Jobs</span>
                    <h3 className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">
                      {jobs.filter((j) => j.status === 'pending').length}
                    </h3>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <Clock className="h-5 w-5" />
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Missed Calls Handled</span>
                    <h3 className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">
                      {missedCalls.length}
                    </h3>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                    <PhoneMissed className="h-5 w-5" />
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center justify-between">
                  <div>
                    <span className="text-xs text-slate-500 font-medium">Simulated Voice Calls</span>
                    <h3 className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">
                      {callLogs.length}
                    </h3>
                  </div>
                  <div className="h-10 w-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
                    <PhoneCall className="h-5 w-5" />
                  </div>
                </div>
              </div>

              {/* Quick Jump Shortcuts for Sales Presenter */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                  Live Sales Presentation Flow Steps
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <button
                    onClick={() => setActiveTab('inventory')}
                    className="p-3.5 bg-slate-50 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 rounded-xl text-left transition group"
                  >
                    <span className="text-emerald-700 font-bold block mb-1">Step 1: Check Inventory</span>
                    <p className="font-semibold text-slate-800">Parle-G Rate & Stock</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Verify Parle-G wholesale rate ₹1,000 & 155 cartons stock.
                    </p>
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('live-chat');
                      setChatInput('Parle-G Biscuit 250g (Case of 48) ka wholesale rate kya hai?');
                    }}
                    className="p-3.5 bg-slate-50 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 rounded-xl text-left transition group"
                  >
                    <span className="text-emerald-700 font-bold block mb-1">Step 2: Rate Inquiry</span>
                    <p className="font-semibold text-slate-800">Ask Parle-G Rate (0 Orders)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Quotes rate & stock; proves zero draft orders are created.
                    </p>
                  </button>

                  <button
                    onClick={() => {
                      setActiveTab('live-chat');
                      setChatInput('10 carton Parle-G order karna hai');
                    }}
                    className="p-3.5 bg-slate-50 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 rounded-xl text-left transition group"
                  >
                    <span className="text-emerald-700 font-bold block mb-1">Step 3: Order Booking</span>
                    <p className="font-semibold text-slate-800">10 Carton Order Draft</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Creates draft; stock & udhaar unmutated before owner approval.
                    </p>
                  </button>

                  <button
                    onClick={() => setActiveTab('orders')}
                    className="p-3.5 bg-slate-50 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 rounded-xl text-left transition group"
                  >
                    <span className="text-emerald-700 font-bold block mb-1">Step 4: Owner Approval</span>
                    <p className="font-semibold text-slate-800">Approve & Print Invoice</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Owner approves order; stock drops, invoice & udhaar created.
                    </p>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 2: DEMO SETUP (WORKSPACE GENERATOR & RESET)
              ================================================================= */}
          {activeTab === 'demo-setup' && (
            <div className="space-y-6 max-w-3xl animate-in fade-in duration-200">
              <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200/80 shadow-xs space-y-6">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold uppercase mb-2">
                    <Sparkles className="h-3.5 w-3.5" /> Workspace Generator
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                    Create Prospect-Specific FMCG Demo
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Takes 30 seconds before a client meeting. Generates an isolated tenant populated with 25 FMCG catalog items (Parle-G, Surf Excel, Tata Salt, Atta, Maggi), 20 FAQs, and synthetic retailer customers.
                  </p>
                </div>

                {/* Synthetic Presentation Workspace Quick Access Banner */}
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-600 text-white font-mono">
                      SYNTHETIC PRESENTATION WORKSPACE
                    </span>
                    <h4 className="font-extrabold text-slate-900 text-sm mt-1">
                      Shree Krishna Provisions (Jaipur #6838)
                    </h4>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Pre-seeded clean presentation tenant: 25 Kirana products, Parle-G rate ₹1,000, 155 cartons stock, and 4 test customers. Reuse directly without generating duplicates.
                    </p>
                  </div>
                  {currentTenantId === 'tenant-shree-krishna-provisions-6838' ? (
                    <span className="px-3 py-1.5 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl border border-emerald-300 shrink-0 flex items-center gap-1.5">
                      <Check className="h-4 w-4 text-emerald-600" />
                      <span>Active Workspace</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSwitchWorkspace('tenant-shree-krishna-provisions-6838')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition shadow-sm shrink-0 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Open Presentation Demo</span>
                    </button>
                  )}
                </div>

                <form onSubmit={handleCreateDemo} className="space-y-4 text-xs">
                  {demoFormError && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2.5 animate-in fade-in duration-200">
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                      <span className="font-semibold">{demoFormError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">
                        Business / Distributorship Name *
                      </label>
                      <input
                        type="text"
                        required
                        disabled={creatingDemo}
                        value={demoBizName}
                        onChange={(e) => setDemoBizName(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">City / Region *</label>
                      <input
                        type="text"
                        required
                        disabled={creatingDemo}
                        value={demoCity}
                        onChange={(e) => setDemoCity(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">
                        Prospect (Client) Name *
                      </label>
                      <input
                        type="text"
                        required
                        disabled={creatingDemo}
                        value={demoProspectName}
                        onChange={(e) => setDemoProspectName(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">
                        Prospect WhatsApp Number *
                      </label>
                      <input
                        type="tel"
                        required
                        disabled={creatingDemo}
                        value={demoProspectPhone}
                        onChange={(e) => setDemoProspectPhone(e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Distributor Owner Phone Number (For WhatsApp Approvals) *
                    </label>
                    <input
                      type="tel"
                      required
                      disabled={creatingDemo}
                      value={demoOwnerPhone}
                      onChange={(e) => setDemoOwnerPhone(e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-medium disabled:bg-slate-100 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={creatingDemo}
                        checked={demoConsent}
                        onChange={(e) => setDemoConsent(e.target.checked)}
                        className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-[11px] text-slate-600 leading-normal">
                        I confirm this demo will be conducted in <b>Simulator Mode</b>. No actual WhatsApp messages or telephony calls will be dispatched unless explicit provider API keys are configured.
                      </span>
                    </label>
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="submit"
                      disabled={creatingDemo}
                      className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {creatingDemo ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      <span>{creatingDemo ? 'Generating Workspace...' : 'Create & Open FMCG Demo'}</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Reset Demo Card */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Reset Current Demo Tenant</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Restores &quot;{settings?.businessName}&quot; to factory state (fresh 25 products, reset stock, clears orders and test udhaar). Does NOT affect other tenants.
                  </p>
                </div>
                <button
                  onClick={handleResetDemo}
                  className="px-4 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-xl text-xs font-bold transition shrink-0"
                >
                  Reset Current Demo
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 3: LIVE CHAT SIMULATOR (WHATSAPP-STYLE INTERFACE)
              ================================================================= */}
          {activeTab === 'live-chat' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col md:flex-row h-[720px] animate-in fade-in duration-200">
              {/* Left Column: Conversation Threads */}
              <div className="w-full md:w-80 border-r border-slate-200 flex flex-col bg-slate-50">
                <div className="p-3.5 border-b border-slate-200 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      WHATSAPP THREADS
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold font-mono">
                      LIVE
                    </span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {conversations.map((c) => {
                    const isSelected = c.id === activeConvId;
                    return (
                      <button
                        key={c.id}
                        onClick={() => setActiveConvId(c.id)}
                        className={`w-full p-3.5 text-left transition flex items-start gap-3 ${
                          isSelected ? 'bg-white border-l-4 border-l-emerald-600 shadow-xs' : 'hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="h-10 w-10 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-bold text-xs shrink-0">
                          {c.customerName.charAt(0)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-bold text-slate-900 truncate">{c.customerName}</p>
                            <span className="text-[10px] text-slate-400">
                              {new Date(c.lastMessageAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{c.lastMessage || 'No messages'}</p>
                          <div className="flex items-center gap-1.5 mt-1.5">
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold uppercase ${
                                c.status === 'bot' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {c.status === 'bot' ? 'BOT' : 'HUMAN'}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">{c.customerPhone}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: Active Chat Panel */}
              <div className="flex-1 flex flex-col bg-[#efeae2]/30">
                {/* Active Chat Header */}
                <div className="p-3.5 bg-white border-b border-slate-200 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                      {activeConv?.customerName?.charAt(0) || 'C'}
                    </div>
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        {activeConv?.customerName || 'Select Customer'}
                        <span className="text-[10px] font-mono font-normal text-slate-500">
                          ({activeConv?.customerPhone})
                        </span>
                      </h3>
                      <p className="text-[10px] text-slate-500">
                        Channel: WhatsApp Business API Simulator &bull; End-to-end Encrypted
                      </p>
                    </div>
                  </div>

                  {/* Human Takeover Control Pill */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleTakeoverToggle}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition shadow-xs ${
                        activeConv?.status === 'bot'
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                          : 'bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          activeConv?.status === 'bot' ? 'bg-emerald-600 animate-pulse' : 'bg-amber-600'
                        }`}
                      ></span>
                      <span>{activeConv?.status === 'bot' ? '🤖 Bot Replying' : '👤 Human Takeover'}</span>
                    </button>
                  </div>
                </div>

                {/* Message Bubble Feed */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="text-center my-2">
                    <span className="text-[10px] bg-slate-200/80 text-slate-600 px-3 py-1 rounded-full font-medium">
                      Simulated WhatsApp Chat &bull; No Real SMS Dispatched
                    </span>
                  </div>

                  {messages.map((m) => {
                    const isOutbound = m.direction === 'outbound';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isOutbound ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-xs shadow-xs space-y-1 ${
                            isOutbound
                              ? 'bg-emerald-600 text-white rounded-tr-none'
                              : 'bg-white text-slate-800 border border-slate-200/80 rounded-tl-none'
                          }`}
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                          <div
                            className={`flex items-center justify-end gap-1 text-[9px] font-mono ${
                              isOutbound ? 'text-emerald-200' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {isOutbound && <Check className="h-3 w-3 inline" />}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Quick Reply Pills */}
                <div className="p-2.5 bg-white border-t border-slate-200 flex items-center gap-1.5 overflow-x-auto text-[11px]">
                  <span className="text-[10px] text-slate-400 font-bold uppercase shrink-0">Try:</span>
                  <button
                    onClick={() => handleSendMessage('Parle-G ka rate kya hai aur kitna stock hai?')}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    Rates: Parle-G
                  </button>
                  <button
                    onClick={() =>
                      handleSendMessage('Parle-G 50 carton aur Surf Excel 10 carton chahiye')
                    }
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    Order: Multi-item
                  </button>
                  <button
                    onClick={() => handleSendMessage('Udhaar par confirm kar do')}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    Choose: Udhaar
                  </button>
                  <button
                    onClick={() => handleSendMessage('1 ghante baad payment kar dunga')}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    Promise: 1 ghante baad
                  </button>
                  <button
                    onClick={() => handleSendMessage('Delivery kitne der mein hoti hai?')}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    FAQ: Delivery
                  </button>
                  <button
                    onClick={() => handleSendMessage('Owner se baat karao urgent hai')}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 rounded-lg text-slate-700 shrink-0 transition"
                  >
                    Handoff: Owner
                  </button>
                  <button
                    onClick={() => handleSendMessage('STOP mat bhejo')}
                    className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg shrink-0 transition"
                  >
                    Opt-out: STOP
                  </button>
                </div>

                {/* Input Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendMessage();
                  }}
                  className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
                >
                  <input
                    type="text"
                    placeholder={
                      activeConv?.status === 'human'
                        ? 'Type reply as operator (Bot is paused)...'
                        : 'Type customer message in Hindi/Hinglish/English (e.g. "Parle-G 20 carton chahiye")...'
                    }
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-1 px-4 py-2 text-xs border rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    disabled={chatSending || !chatInput.trim()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 4: ORDERS & OWNER APPROVAL INBOX
              ================================================================= */}
          {activeTab === 'orders' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Orders & Owner Approval Inbox</h2>
                  <p className="text-xs text-slate-500">
                    AI can only create draft orders. Decrementing stock and booking credit receivables requires explicit owner approval.
                  </p>
                </div>
                <span className="text-xs bg-slate-100 px-3 py-1 rounded-lg font-semibold text-slate-700">
                  Total Orders: {orders.length}
                </span>
              </div>

              <div className="space-y-3">
                {orders.length === 0 ? (
                  <div className="bg-white p-8 rounded-2xl border text-center text-xs text-slate-400">
                    No orders booked yet. Use the Live Chat simulator to place an order!
                  </div>
                ) : (
                  orders.map((o) => {
                    const isPending = o.status === 'pending_owner_approval';
                    return (
                      <div
                        key={o.id}
                        className={`bg-white rounded-2xl border p-5 shadow-xs space-y-4 transition ${
                          isPending ? 'border-amber-300 ring-2 ring-amber-400/20' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b pb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm text-slate-900">
                                {o.orderNumber}
                              </span>
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                                  o.status === 'confirmed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : o.status === 'pending_owner_approval'
                                    ? 'bg-amber-100 text-amber-800'
                                    : o.status === 'rejected'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {o.status.replace(/_/g, ' ')}
                              </span>
                              <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded uppercase font-semibold">
                                {o.paymentType === 'credit' ? 'CREDIT (UDHAAR)' : 'CASH'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1">
                              Retailer: <b className="text-slate-800">{o.customerStore || o.customerName}</b> &bull; Phone: {o.customerPhone}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {isPending && (
                              <>
                                <button
                                  onClick={() => handleApproveOrder(o.id)}
                                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition shadow-sm flex items-center gap-1.5"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Haan, Approve Order</span>
                                </button>
                                <button
                                  onClick={() => handleRejectOrder(o.id)}
                                  className="px-3 py-1.5 border border-rose-300 text-rose-700 hover:bg-rose-50 text-xs font-semibold rounded-lg transition"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => setSelectedInvoiceOrder(o)}
                              className="px-3 py-1.5 bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold rounded-lg transition flex items-center gap-1.5"
                            >
                              <Printer className="h-3.5 w-3.5" />
                              <span>View / Print Invoice</span>
                            </button>
                          </div>
                        </div>

                        {/* Credit Limit Warning */}
                        {o.creditLimitExceeded && (
                          <div className="bg-amber-50 border border-amber-200 text-amber-900 text-xs p-3 rounded-xl flex items-center gap-2 font-medium">
                            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                            <span>
                              Credit Limit Exceeded Warning: This customer&apos;s outstanding balance will exceed approved limits upon approval. Owner discretion required.
                            </span>
                          </div>
                        )}

                        {/* Line Items List */}
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="text-slate-400 uppercase text-[10px] border-b">
                                <th className="pb-1.5">Item</th>
                                <th className="pb-1.5">SKU</th>
                                <th className="pb-1.5 text-right">Quantity</th>
                                <th className="pb-1.5 text-right">Rate Snapshot</th>
                                <th className="pb-1.5 text-right">Line Total</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {o.items.map((it, idx) => (
                                <tr key={idx}>
                                  <td className="py-2 font-medium text-slate-800">{it.itemName}</td>
                                  <td className="py-2 text-slate-400 font-mono text-[11px]">{it.sku}</td>
                                  <td className="py-2 text-right font-semibold">
                                    {it.quantity} {it.unit}
                                  </td>
                                  <td className="py-2 text-right font-mono">₹{it.rateSnapshot}</td>
                                  <td className="py-2 text-right font-bold text-slate-900 font-mono">
                                    ₹{it.lineTotal.toLocaleString('en-IN')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="flex justify-between items-center pt-2 border-t text-xs">
                          <span className="text-slate-400 font-mono">
                            Booked: {new Date(o.createdAt).toLocaleString()}
                          </span>
                          <div className="flex items-center gap-4">
                            <span className="text-slate-600">GST: ₹{o.taxAmount.toLocaleString('en-IN')}</span>
                            <span className="text-sm font-extrabold text-slate-900 font-mono">
                              Total: ₹{o.totalAmount.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 5: INVENTORY & RATES
              ================================================================= */}
          {activeTab === 'inventory' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Inventory, Rates & Live Stock</h2>
                  <p className="text-xs text-slate-500">
                    Live database source of truth. Any price or stock edits reflect immediately on the bot&apos;s next answer.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search product, SKU..."
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    className="w-full pl-9 pr-3 py-1.5 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Product Name</th>
                        <th className="py-3 px-3">SKU</th>
                        <th className="py-3 px-3">Category</th>
                        <th className="py-3 px-3">Unit</th>
                        <th className="py-3 px-3 text-right">Wholesale Rate</th>
                        <th className="py-3 px-3 text-right">MRP</th>
                        <th className="py-3 px-3 text-right">GST%</th>
                        <th className="py-3 px-3 text-right">Stock Qty</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items
                        .filter(
                          (i) =>
                            i.name.toLowerCase().includes(invSearch.toLowerCase()) ||
                            i.sku.toLowerCase().includes(invSearch.toLowerCase()),
                        )
                        .map((it) => (
                          <tr key={it.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 font-semibold text-slate-900">{it.name}</td>
                            <td className="py-3 px-3 font-mono text-[11px] text-slate-500">{it.sku}</td>
                            <td className="py-3 px-3 text-slate-600">{it.category}</td>
                            <td className="py-3 px-3 uppercase text-[10px] font-bold text-slate-400">
                              {it.unit}
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700">
                              ₹{it.rate.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-3 text-right font-mono text-slate-500">₹{it.mrp}</td>
                            <td className="py-3 px-3 text-right text-slate-500">{it.gstPct}%</td>
                            <td className="py-3 px-3 text-right">
                              <span
                                className={`font-mono font-bold px-2 py-0.5 rounded ${
                                  it.stockQty < 20
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-50 text-emerald-800'
                                }`}
                              >
                                {it.stockQty}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                onClick={() => setEditItem(it)}
                                className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:text-emerald-700 bg-slate-100 hover:bg-emerald-50 rounded-md transition"
                              >
                                Edit Rate/Stock
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 6: CUSTOMERS / CRM
              ================================================================= */}
          {activeTab === 'customers' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Retailers & Customers CRM</h2>
                  <p className="text-xs text-slate-500">
                    Retail store profiles, phone numbers, credit limit boundaries, and opt-out controls.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Store & Contact</th>
                        <th className="py-3 px-3">Phone</th>
                        <th className="py-3 px-3">Type</th>
                        <th className="py-3 px-3 text-right">Credit Limit</th>
                        <th className="py-3 px-3 text-right">Current Outstanding</th>
                        <th className="py-3 px-3">Opt-Out Status</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900">{c.storeName}</p>
                            <p className="text-[11px] text-slate-500">{c.name}</p>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">{c.phone}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                                c.isProspect
                                  ? 'bg-purple-100 text-purple-800'
                                  : c.type === 'customer'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {c.isProspect ? 'PROSPECT' : c.type}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold">
                            ₹{c.creditLimit.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-rose-600">
                            ₹{c.outstandingAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                                c.optedOut ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {c.optedOut ? 'OPTED OUT' : 'ACTIVE'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => handleOptOutToggle(c.id)}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition"
                            >
                              {c.optedOut ? 'Re-enable' : 'Toggle Opt-out'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 7: UDHAAR (RECEIVABLES) LEDGER
              ================================================================= */}
          {activeTab === 'udhaar' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Udhaar (Receivables) Ledger</h2>
                  <p className="text-xs text-slate-500">
                    Track every rupee owed. Automated reminders fire at promised dates; full payment instantly cancels all pending jobs.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-500">Total Outstanding:</span>
                  <span className="text-lg font-black font-mono text-rose-600">
                    ₹{receivables.filter((r) => r.status !== 'paid').reduce((s, r) => s + r.remainingAmount, 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Demo UPI QR Preview Card */}
              <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px] font-bold uppercase font-mono">
                    <QrCode className="h-3.5 w-3.5" /> PAYMENT LINK & UPI SIMULATOR
                  </div>
                  <h3 className="text-sm font-bold text-white">
                    Simulated UPI Intent & Payment QR Code
                  </h3>
                  <p className="text-xs text-slate-400">
                    Attached automatically to payment reminder WhatsApp messages. (Preview only &bull; Non-payable simulated link).
                  </p>
                </div>
                <div className="bg-white p-3 rounded-xl shadow-md text-slate-950 text-center font-mono text-[10px] shrink-0">
                  <div className="h-20 w-20 bg-slate-100 border border-dashed border-slate-400 rounded-lg flex items-center justify-center font-bold text-slate-400 mb-1">
                    UPI QR PREVIEW
                  </div>
                  <span>{settings?.upiId || 'distributor@hdfcbank'}</span>
                </div>
              </div>

              {/* Receivables Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Invoice #</th>
                        <th className="py-3 px-3">Retailer Store</th>
                        <th className="py-3 px-3 text-right">Bill Amount</th>
                        <th className="py-3 px-3 text-right">Paid Amount</th>
                        <th className="py-3 px-3 text-right">Remaining Balance</th>
                        <th className="py-3 px-3">Due Date</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {receivables.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">{r.invoiceNo}</td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-800">{r.customerStore}</p>
                            <p className="text-[11px] text-slate-400">{r.customerPhone}</p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold">
                            ₹{r.amount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-emerald-600 font-semibold">
                            ₹{r.paidAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-rose-600">
                            ₹{r.remainingAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-mono text-[11px]">{r.dueDate}</td>
                          <td className="py-3 px-3">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                                r.status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : r.status === 'overdue'
                                  ? 'bg-rose-100 text-rose-800'
                                  : r.status === 'promised'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            {r.status !== 'paid' ? (
                              <button
                                onClick={() => {
                                  setPaymentModalReceivable(r);
                                  setPaymentAmount(r.remainingAmount);
                                }}
                                className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md text-xs font-bold transition shadow-xs"
                              >
                                Mark Paid
                              </button>
                            ) : (
                              <span className="text-[11px] text-emerald-700 font-bold flex items-center justify-center gap-1">
                                <Check className="h-3.5 w-3.5" /> Settled
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 8: FOLLOW-UPS & SCHEDULED JOBS
              ================================================================= */}
          {activeTab === 'followups' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Follow-up Jobs & Trigger Engine</h2>
                  <p className="text-xs text-slate-500">
                    Database-backed automated jobs. Background worker runs automatically without manual intervention.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-full font-bold">
                    Demo Speed Mode: 1 virtual hour = 1 real minute
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-3">Customer</th>
                        <th className="py-3 px-3">Run At (Virtual & Scaled)</th>
                        <th className="py-3 px-3 text-center">Attempts</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-3">Stop Condition / Reason</th>
                        <th className="py-3 px-4 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {jobs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No scheduled jobs. Place a payment promise in Live Chat (e.g. &quot;1 ghante baad payment dunga&quot;) to see it schedule!
                          </td>
                        </tr>
                      ) : (
                        jobs.map((j) => (
                          <tr key={j.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 font-mono font-bold text-slate-800">{j.action}</td>
                            <td className="py-3 px-3">
                              <p className="font-semibold text-slate-900">{j.customerName || j.customerId}</p>
                              <p className="text-[11px] text-slate-400">{j.customerPhone}</p>
                            </td>
                            <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                              {new Date(j.runAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                            </td>
                            <td className="py-3 px-3 text-center font-mono font-bold">{j.attempts}/{j.maxAttempts}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                                  j.status === 'completed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : j.status === 'cancelled'
                                    ? 'bg-slate-100 text-slate-500 line-through'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {j.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-slate-500 text-[11px]">
                              {j.stopReason || 'Awaiting run time'}
                            </td>
                            <td className="py-3 px-4 text-center">
                              {j.status === 'pending' && (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => handleJobRunNow(j.id)}
                                    className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[11px] font-bold"
                                  >
                                    Run Now
                                  </button>
                                  <button
                                    onClick={() => handleJobCancel(j.id)}
                                    className="px-2 py-1 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded text-[11px] font-semibold"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 9: MISSED CALLS
              ================================================================= */}
          {activeTab === 'missed-calls' && (
            <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl">
              <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Missed Call Lead Simulator</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Prospect dials demo number and disconnects. Within seconds, system captures lead and dispatches instant interactive WhatsApp greeting.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Caller Phone Number
                    </label>
                    <input
                      type="tel"
                      value={simCallPhone}
                      onChange={(e) => setSimCallPhone(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                    />
                  </div>
                  <button
                    onClick={handleSimulateMissedCall}
                    className="self-end px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-2"
                  >
                    <PhoneMissed className="h-4 w-4" />
                    <span>Simulate Missed Call Now</span>
                  </button>
                </div>

                <p className="text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border">
                  🛡️ <b>5-Minute Deduplication Guard:</b> If the same phone calls repeatedly within 5 minutes, the call is recorded in logs but duplicate welcome messages are suppressed to protect sender reputation.
                </p>
              </div>

              {/* Missed Calls Table */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                  <h3 className="font-bold text-xs uppercase tracking-wider text-slate-500">
                    Missed Call History
                  </h3>
                  <span className="text-xs text-slate-400 font-mono">Count: {missedCalls.length}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-2.5 px-4">Caller Phone</th>
                        <th className="py-2.5 px-3">Customer Match</th>
                        <th className="py-2.5 px-3">Timestamp</th>
                        <th className="py-2.5 px-4 text-center">Welcome Message</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {missedCalls.map((mc) => (
                        <tr key={mc.id}>
                          <td className="py-3 px-4 font-mono font-bold text-slate-800">{mc.phone}</td>
                          <td className="py-3 px-3 font-semibold text-slate-700">
                            {mc.customerName || 'New Lead'}
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                            {new Date(mc.calledAt).toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                                mc.messageSent
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {mc.messageSent ? 'Dispatched' : 'Deduplicated (Skipped)'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 10: CALL LOGS
              ================================================================= */}
          {activeTab === 'call-logs' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Simulated AI Voice Calls & Transcripts</h2>
                  <p className="text-xs text-slate-500">
                    Structured outcome analysis for automated overdue voice reminders. (Clearly labelled simulated calls).
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-3">Phone</th>
                        <th className="py-3 px-3">Outcome</th>
                        <th className="py-3 px-3">Duration</th>
                        <th className="py-3 px-3">Date</th>
                        <th className="py-3 px-4 text-center">Transcript</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {callLogs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            No voice calls recorded yet. Follow-up jobs can simulate AI calls automatically!
                          </td>
                        </tr>
                      ) : (
                        callLogs.map((cl) => (
                          <tr key={cl.id} className="hover:bg-slate-50/70 transition">
                            <td className="py-3 px-4 font-bold text-slate-900">{cl.customerName}</td>
                            <td className="py-3 px-3 font-mono text-slate-600">{cl.phone}</td>
                            <td className="py-3 px-3">
                              <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-purple-100 text-purple-800">
                                {cl.outcome}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono">{cl.durationSeconds}s</td>
                            <td className="py-3 px-3 font-mono text-slate-500 text-[11px]">
                              {new Date(cl.createdAt).toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                onClick={() => setViewTranscriptCall(cl)}
                                className="px-3 py-1 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
                              >
                                View Transcript
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 11: KNOWLEDGE BASE (FAQS)
              ================================================================= */}
          {activeTab === 'kb' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Distributor Knowledge Base (FAQs)</h2>
                  <p className="text-xs text-slate-500">
                    20+ seeded questions covering delivery, schemes, GST, returns, and payment terms. Bot answers only from these facts.
                  </p>
                </div>
                <button
                  onClick={() => setAddKbModalOpen(true)}
                  className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-1.5 self-start"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add FAQ</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {kbEntries.map((faq) => (
                  <div
                    key={faq.id}
                    className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs space-y-2 hover:border-slate-300 transition"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold uppercase">
                        {faq.category}
                      </span>
                      <button
                        onClick={async () => {
                          await authFetch(`/api/v1/fmcg/kb/${faq.id}`, { method: 'DELETE' });
                          showToast('FAQ deleted');
                          refreshAllData();
                        }}
                        className="text-slate-400 hover:text-rose-500 text-xs"
                      >
                        Delete
                      </button>
                    </div>
                    <h3 className="font-bold text-slate-900 text-xs">{faq.question}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{faq.answer}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 12: PRESET RULES
              ================================================================= */}
          {activeTab === 'rules' && (
            <div className="space-y-4 animate-in fade-in duration-200 max-w-4xl">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Automation Trigger Rules (Presets)</h2>
                <p className="text-xs text-slate-500">
                  Configured event-driven rules. Toggle automation on or off per distributor preference.
                </p>
              </div>

              <div className="space-y-2.5">
                {rules.map((r) => (
                  <div
                    key={r.id}
                    className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900">{r.name}</span>
                        <span className="text-[10px] font-mono px-2 py-0.2 rounded bg-slate-100 text-slate-600">
                          WHEN: {r.triggerType}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">{r.description}</p>
                      <p className="text-[11px] text-slate-400">
                        Stop condition: <span className="text-slate-600 font-medium">{r.stopCondition}</span>
                      </p>
                    </div>

                    <button
                      onClick={async () => {
                        await authFetch(`/api/v1/fmcg/rules/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ active: !r.active }),
                        });
                        showToast(`Rule "${r.name}" toggled.`);
                        refreshAllData();
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                        r.active
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                      }`}
                    >
                      {r.active ? 'ACTIVE' : 'DISABLED'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 13: SETTINGS
              ================================================================= */}
          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-2xl animate-in fade-in duration-200">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Tenant & Demo Settings</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Configure distributor timings, demo acceleration, and automation kill switch.
                  </p>
                </div>

                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Business Name</label>
                    <input
                      type="text"
                      value={settings?.businessName || ''}
                      onChange={(e) =>
                        setSettings((prev) => (prev ? { ...prev, businessName: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">City</label>
                    <input
                      type="text"
                      value={settings?.city || ''}
                      onChange={(e) =>
                        setSettings((prev) => (prev ? { ...prev, city: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">
                      Distributor Owner Phone Number
                    </label>
                    <input
                      type="tel"
                      value={settings?.ownerPhone || ''}
                      onChange={(e) =>
                        setSettings((prev) => (prev ? { ...prev, ownerPhone: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">UPI ID for Payment Links</label>
                    <input
                      type="text"
                      value={settings?.upiId || ''}
                      onChange={(e) =>
                        setSettings((prev) => (prev ? { ...prev, upiId: e.target.value } : null))
                      }
                      className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                    />
                  </div>

                  <div className="p-4 bg-slate-50 border rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="font-bold text-slate-900 block">Demo Speed Mode</span>
                        <span className="text-[11px] text-slate-500">
                          Accelerates virtual hours into real minutes (1 virtual hour = 1 minute)
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings?.demoSpeedEnabled ?? true}
                        onChange={(e) =>
                          setSettings((prev) =>
                            prev ? { ...prev, demoSpeedEnabled: e.target.checked } : null,
                          )
                        }
                        className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                      <div>
                        <span className="font-bold text-rose-700 block">Tenant Automation Kill Switch</span>
                        <span className="text-[11px] text-slate-500">
                          Emergency stop: Immediately pauses all background jobs and auto messages
                        </span>
                      </div>
                      <input
                        type="checkbox"
                        checked={settings?.killSwitch ?? false}
                        onChange={(e) =>
                          setSettings((prev) =>
                            prev ? { ...prev, killSwitch: e.target.checked } : null,
                          )
                        }
                        className="h-4 w-4 rounded text-rose-600 focus:ring-rose-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      onClick={async () => {
                        if (!settings) return;
                        await authFetch('/api/v1/fmcg/settings', {
                          method: 'PATCH',
                          body: JSON.stringify(settings),
                        });
                        showToast('Settings saved!');
                        refreshAllData();
                      }}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs shadow-sm"
                    >
                      Save Settings
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 14: AUDIT LOG
              ================================================================= */}
          {activeTab === 'audit-log' && (
            <div className="space-y-4 animate-in fade-in duration-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Tenant Activity Audit Log</h2>
                <p className="text-xs text-slate-500">
                  Immutable chronological audit record of all tenant mutations, approvals, and AI tool calls.
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold">
                        <th className="py-3 px-4">Timestamp</th>
                        <th className="py-3 px-3">Actor</th>
                        <th className="py-3 px-3">Action</th>
                        <th className="py-3 px-3">Entity</th>
                        <th className="py-3 px-4">Metadata</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/70 transition">
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400">
                            {new Date(l.createdAt).toLocaleTimeString()}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-[11px] text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded font-mono">
                              {l.actor}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{l.action}</td>
                          <td className="py-2.5 px-3 text-slate-600">{l.entityType}</td>
                          <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500 truncate max-w-xs">
                            {JSON.stringify(l.metadata || {})}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* =================================================================
              TAB 15: SECURITY SANDBOX (PRESERVED PHASE 1 VERIFICATION)
              ================================================================= */}
          {activeTab === 'security' && (
            <div className="space-y-6 max-w-4xl animate-in fade-in duration-200">
              <div className="bg-slate-950 text-white p-6 sm:p-8 rounded-2xl border border-slate-800 shadow-xl space-y-4">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-semibold uppercase">
                  <ShieldCheck className="h-3.5 w-3.5" /> Phase 1 Security Sandbox
                </div>
                <h2 className="text-xl font-extrabold text-white">
                  Cryptographic Multi-Tenant Isolation Verification
                </h2>
                <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
                  Test real-time cross-tenant boundary defense and role enforcement directly against the API backend.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <button
                    onClick={() => runSecurityTest('legitimate_catalog')}
                    className="p-4 bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-xl text-left transition"
                  >
                    <span className="text-xs font-bold text-emerald-400 uppercase">Test 1: Authorized</span>
                    <p className="font-bold text-white text-xs mt-1">Fetch Tenant Catalog</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Queries active tenant catalog.</p>
                  </button>

                  <button
                    onClick={() => runSecurityTest('cross_tenant_injection')}
                    className="p-4 bg-slate-900 border border-slate-800 hover:border-rose-500/50 rounded-xl text-left transition"
                  >
                    <span className="text-xs font-bold text-rose-400 uppercase">Test 2: Cross-Tenant Attack</span>
                    <p className="font-bold text-white text-xs mt-1">Inject Header: tenant-apex-002</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Expects HTTP 403 Forbidden.</p>
                  </button>

                  <button
                    onClick={() => runSecurityTest('owner_pricing_violation')}
                    className="p-4 bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-xl text-left transition"
                  >
                    <span className="text-xs font-bold text-amber-400 uppercase">Test 3: RBAC Check</span>
                    <p className="font-bold text-white text-xs mt-1">Pricing Tier Modification</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Verifies owner-only permission.</p>
                  </button>
                </div>

                {simResult && (
                  <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 font-mono text-xs space-y-2">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                      <span className="text-slate-400">{simResult.action}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-bold ${
                          simResult.status === 200 || simResult.status === 201
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        HTTP {simResult.status}
                      </span>
                    </div>
                    <pre className="text-slate-300 max-h-48 overflow-y-auto text-[11px]">
                      {JSON.stringify(simResult.data, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
