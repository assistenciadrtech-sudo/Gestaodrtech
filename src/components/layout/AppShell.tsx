import React, { useState } from 'react';
import {
  BarChart3,
  Building2,
  CheckCircle2,
  CloudOff,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { ROLE_LABELS } from '@/lib/permissions';
import type { AppRoute } from '@/types/domain';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'service-orders', label: 'Ordens de Serviço', icon: Wrench },
  { id: 'pos', label: 'Vendas e PDV', icon: ShoppingCart },
  { id: 'products', label: 'Produtos e Estoque', icon: Package },
  { id: 'customers', label: 'Clientes', icon: Users },
  { id: 'suppliers', label: 'Fornecedores', icon: Truck },
  { id: 'finance', label: 'Financeiro & Caixa', icon: Wallet },
  { id: 'subscriptions', label: 'Assinaturas PIX', icon: CreditCard },
  { id: 'reports', label: 'Relatórios', icon: BarChart3 },
  { id: 'import', label: 'Importar Dados', icon: FileSpreadsheet },
  { id: 'settings', label: 'Empresa & Sync', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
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
    authState,
    cloudUser,
    signOut,
    isOnline,
    pendingSyncCount,
    syncing,
    triggerSync,
    toasts,
    dismissToast,
    notify,
  } = useApp();

  const visibleNavItems = NAV_ITEMS.filter((item) => canAccessRoute(item.id));

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleManualSync = async () => {
    const report = await triggerSync();
    if (!report) return;
    notify(report.status === 'error' ? 'error' : 'info', report.message);
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar Desktop */}
      <aside className="hidden w-64 shrink-0 flex-col bg-slate-900 text-slate-100 lg:flex no-print">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-white">GestãoTech ERP</div>
            <div className="text-[11px] font-medium text-slate-400">Multi-Empresa • Offline-First</div>
          </div>
        </div>

        {/* Company & Role Selector */}
        <div className="space-y-2.5 border-b border-slate-800 px-4 py-3">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Building2 className="h-3.5 w-3.5" /> Empresa Ativa
            </label>
            <select
              value={activeCompany?.id || ''}
              onChange={(e) => void switchCompany(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white focus:border-sky-500 focus:outline-none"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.trade_name || c.name}
                </option>
              ))}
            </select>
          </div>
          {members.length > 0 && (
            <div>
              <label className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Perfil Ativo
                </span>
                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                  {ROLE_LABELS[activeRole]}
                </span>
              </label>
              {canSwitchProfile ? (
                <select
                  value={activeMember?.id || ''}
                  onChange={(e) => void switchMember(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white focus:border-sky-500 focus:outline-none"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name} ({ROLE_LABELS[m.role]})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-200">
                  {activeMember?.display_name || cloudUser?.email}
                </div>
              )}
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-slate-800 p-4 text-xs text-slate-400">
          <div className="flex items-center justify-between">
            <span>Fila de Sync</span>
            <span className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-slate-200">
              {pendingSyncCount} pendente(s)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
            <span className="truncate text-[11px] text-slate-400">
              {authState === 'authenticated' ? cloudUser?.email : 'Modo Demo Local'}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-rose-900/70 hover:text-white"
              title="Sair ou trocar de empresa/conta"
            >
              <LogOut className="h-3 w-3" /> Sair
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-slate-900 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-4">
              <span className="font-bold text-white">GestãoTech ERP</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 border-b border-slate-800 px-4 py-3">
              <select
                value={activeCompany?.id || ''}
                onChange={(e) => void switchCompany(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white"
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.trade_name || c.name}
                  </option>
                ))}
              </select>
              {members.length > 0 && canSwitchProfile && (
                <select
                  value={activeMember?.id || ''}
                  onChange={(e) => void switchMember(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-white"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.display_name} ({ROLE_LABELS[m.role]})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRoute(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm lg:px-6 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                {NAV_ITEMS.find((n) => n.id === route)?.label || 'GestãoTech'}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {activeCompany?.name} {activeCompany?.document ? `• ${activeCompany.document}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20'
                  : 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </div>

            <button
              type="button"
              onClick={() => void handleManualSync()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60"
              title="Sincronizar alterações locais com o Supabase"
            >
              {isOnline ? (
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin text-sky-600' : ''}`} />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-amber-600" />
              )}
              <span className="hidden sm:inline">Sincronizar</span>
              {pendingSyncCount > 0 && (
                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                  {pendingSyncCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>

      {/* Toast Stack */}
      <div className="fixed right-4 bottom-4 z-50 flex flex-col gap-2 no-print">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex max-w-sm items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ring-1 ${
              toast.type === 'success'
                ? 'bg-emerald-900 text-white ring-emerald-700'
                : toast.type === 'error'
                  ? 'bg-rose-900 text-white ring-rose-700'
                  : 'bg-slate-900 text-white ring-slate-700'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="flex-1">{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="rounded p-0.5 text-white/70 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
