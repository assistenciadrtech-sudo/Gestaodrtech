import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { db } from '@/db/localDb';
import { ensureInitialData } from '@/db/seed';
import { getPendingSyncCount, runSync, type SyncReport } from '@/db/syncEngine';
import { bootstrapCloudSession, clearLocalBusinessData } from '@/db/tenantAuth';
import { getSupabaseClient } from '@/lib/supabase';
import { canAccessRoute as checkRouteAccess, canViewFinancials as checkFinancialAccess } from '@/lib/permissions';
import type { AppRoute, Company, CompanyMember, CompanyRole } from '@/types/domain';

export type AuthState = 'loading' | 'login' | 'onboarding' | 'authenticated' | 'demo';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  ready: boolean;
  authState: AuthState;
  cloudUser: User | null;
  completeCloudAuth: () => Promise<void>;
  enterDemoMode: () => Promise<void>;
  signOut: () => Promise<void>;
  route: AppRoute;
  setRoute: (route: AppRoute) => void;
  companies: Company[];
  activeCompany: Company | null;
  switchCompany: (companyId: string) => Promise<void>;
  members: CompanyMember[];
  activeMember: CompanyMember | null;
  activeRole: CompanyRole;
  canSwitchProfile: boolean;
  switchMember: (memberId: string) => Promise<void>;
  canAccessRoute: (route: AppRoute) => boolean;
  canViewFinancials: boolean;
  queuedPosProductId: string | null;
  sendProductToPos: (productId: string) => void;
  consumeQueuedPosProduct: () => void;
  reloadData: () => Promise<void>;
  dataVersion: number;
  isOnline: boolean;
  pendingSyncCount: number;
  lastSyncReport: SyncReport | null;
  syncing: boolean;
  triggerSync: () => Promise<SyncReport | null>;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [realCloudRole, setRealCloudRole] = useState<CompanyRole | null>(null);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [activeCompany, setActiveCompany] = useState<Company | null>(null);
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [activeMember, setActiveMember] = useState<CompanyMember | null>(null);
  const [queuedPosProductId, setQueuedPosProductId] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [lastSyncReport, setLastSyncReport] = useState<SyncReport | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const reloadData = useCallback(async () => {
    const allCompanies = await db.companies.toArray();
    const meta = await db.sync_meta.get('active_company_id');
    const selected =
      allCompanies.find((c) => c.id === meta?.value) || allCompanies[0] || null;
    setCompanies(allCompanies);
    setActiveCompany(selected);
    if (selected) {
      const [pending, companyMembers, memberMeta] = await Promise.all([
        getPendingSyncCount(selected.id),
        db.company_members.where('company_id').equals(selected.id).toArray(),
        db.sync_meta.get(`active_member_${selected.id}`),
      ]);
      const activeList = companyMembers.filter((m) => m.is_active);
      const selectedMember =
        activeList.find((m) => m.id === memberMeta?.value) ||
        activeList.find((m) => m.role === 'owner' || m.role === 'admin') ||
        activeList[0] ||
        null;
      setMembers(activeList);
      setActiveMember(selectedMember);
      if (cloudUser) {
        const realMember = activeList.find((m) => m.user_id === cloudUser.id);
        setRealCloudRole(realMember?.role || null);
      } else {
        setRealCloudRole(null);
      }
      setPendingSyncCount(pending);
    } else {
      setMembers([]);
      setActiveMember(null);
      setRealCloudRole(null);
    }
    setDataVersion((v) => v + 1);
  }, [cloudUser]);

  const initializeAuthAndData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      await ensureInitialData();
      await reloadData();
      setAuthState('demo');
      setReady(true);
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const user = sessionData.session?.user ?? null;

    if (!user) {
      setCloudUser(null);
      setRealCloudRole(null);
      setAuthState('login');
      setReady(true);
      return;
    }

    setCloudUser(user);
    const result = await bootstrapCloudSession(user);
    if (result.status === 'ready') {
      await reloadData();
      setAuthState('authenticated');
      setReady(true);
    } else if (result.status === 'needs_onboarding') {
      setAuthState('onboarding');
      setReady(true);
    } else {
      const cached = await db.companies.toArray();
      if (cached.length > 0) {
        await reloadData();
        setAuthState('authenticated');
      } else {
        setAuthState('login');
      }
      setReady(true);
    }
  }, [reloadData]);

  useEffect(() => {
    void initializeAuthAndData();
  }, [initializeAuthAndData]);

  const completeCloudAuth = useCallback(async () => {
    setReady(false);
    setRoute('dashboard');
    await initializeAuthAndData();
  }, [initializeAuthAndData]);

  const enterDemoMode = useCallback(async () => {
    setReady(false);
    setCloudUser(null);
    setRealCloudRole(null);
    await ensureInitialData();
    await reloadData();
    setRoute('dashboard');
    setAuthState('demo');
    setReady(true);
  }, [reloadData]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    await clearLocalBusinessData();
    setCloudUser(null);
    setRealCloudRole(null);
    setCompanies([]);
    setActiveCompany(null);
    setMembers([]);
    setActiveMember(null);
    setRoute('dashboard');
    setAuthState(supabase ? 'login' : 'demo');
    if (!supabase) {
      await ensureInitialData();
      await reloadData();
    }
    notify('info', 'Sessão encerrada com segurança.');
  }, [notify, reloadData]);

  const triggerSync = useCallback(async () => {
    if (!activeCompany) return null;
    setSyncing(true);
    try {
      const report = await runSync(activeCompany.id);
      setLastSyncReport(report);
      await reloadData();
      return report;
    } finally {
      setSyncing(false);
    }
  }, [activeCompany, reloadData]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      notify('info', 'Conexão restabelecida. Verificando fila de sincronização...');
      void triggerSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      notify('info', 'Você está offline. O sistema continua operando localmente.');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [notify, triggerSync]);

  const activeRole: CompanyRole = activeMember?.role || 'owner';
  const canSwitchProfile =
    authState === 'demo' || realCloudRole === 'owner' || realCloudRole === 'admin';

  const canAccessRoute = useCallback(
    (targetRoute: AppRoute) => checkRouteAccess(activeRole, targetRoute),
    [activeRole]
  );

  const canViewFinancials = checkFinancialAccess(activeRole);

  const switchCompany = useCallback(
    async (companyId: string) => {
      await db.sync_meta.put({ key: 'active_company_id', value: companyId });
      await reloadData();
      notify('success', 'Empresa ativa alterada com sucesso.');
    },
    [notify, reloadData]
  );

  const switchMember = useCallback(
    async (memberId: string) => {
      if (!activeCompany) return;
      const target = members.find((m) => m.id === memberId);
      await db.sync_meta.put({ key: `active_member_${activeCompany.id}`, value: memberId });
      if (target && !checkRouteAccess(target.role, route)) {
        setRoute('dashboard');
      }
      await reloadData();
      if (target) {
        notify('info', `Perfil ativo: ${target.display_name} (${target.role})`);
      }
    },
    [activeCompany, members, notify, reloadData, route]
  );

  const sendProductToPos = useCallback((productId: string) => {
    setQueuedPosProductId(productId);
    setRoute('pos');
  }, []);

  const consumeQueuedPosProduct = useCallback(() => {
    setQueuedPosProductId(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        ready,
        authState,
        cloudUser,
        completeCloudAuth,
        enterDemoMode,
        signOut,
        route,
        setRoute,
        companies,
        activeCompany,
        switchCompany,
        members,
        activeMember,
        activeRole,
        canSwitchProfile,
        switchMember,
        canAccessRoute,
        canViewFinancials,
        queuedPosProductId,
        sendProductToPos,
        consumeQueuedPosProduct,
        reloadData,
        dataVersion,
        isOnline,
        pendingSyncCount,
        lastSyncReport,
        syncing,
        triggerSync,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
