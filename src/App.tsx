import React, { useState } from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { ServiceOrdersPage } from '@/pages/ServiceOrdersPage';
import { PosPage } from '@/pages/PosPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { SuppliersPage } from '@/pages/SuppliersPage';
import { FinancePage } from '@/pages/FinancePage';
import { SubscriptionsPixPage } from '@/pages/SubscriptionsPixPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { ImportPage } from '@/pages/ImportPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { PublicOsTrackingPage } from '@/pages/PublicOsTrackingPage';
import { AuthGatePage } from '@/pages/AuthGatePage';

function getInitialTrackingToken(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  return params.get('acompanhar');
}

const ActiveRouteView: React.FC = () => {
  const {
    ready,
    authState,
    authError,
    cloudUser,
    completeCloudAuth,
    enterDemoMode,
    signOut,
    route,
    canAccessRoute,
    setRoute,
  } = useApp();
  const [trackingToken, setTrackingToken] = useState<string | null>(getInitialTrackingToken);

  if (trackingToken) {
    return (
      <PublicOsTrackingPage
        token={trackingToken}
        onBackToSystem={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('acompanhar');
          window.history.replaceState({}, '', url.toString());
          setTrackingToken(null);
        }}
      />
    );
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-sky-600 border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            Inicializando banco offline e módulos do sistema...
          </p>
        </div>
      </div>
    );
  }

  if (authState === 'login' || authState === 'onboarding') {
    return (
      <AuthGatePage
        mode={authState === 'onboarding' ? 'onboarding' : 'login'}
        pendingUser={cloudUser}
        initialError={authError}
        onAuthenticated={completeCloudAuth}
        onEnterDemoMode={enterDemoMode}
        onSignOut={signOut}
      />
    );
  }

  const allowed = canAccessRoute(route);

  return (
    <AppShell>
      {!allowed ? (
        <div className="mx-auto mt-12 max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Acesso Restrito ao Perfil</h2>
          <p className="mt-2 text-sm text-slate-600">
            O seu perfil de usuário não possui permissão para visualizar módulos financeiros, relatórios ou configurações administrativas.
          </p>
          <button
            type="button"
            onClick={() => setRoute('dashboard')}
            className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Voltar para Visão Geral
          </button>
        </div>
      ) : (
        <>
          {route === 'dashboard' && <DashboardPage />}
          {route === 'service-orders' && <ServiceOrdersPage />}
          {route === 'pos' && <PosPage />}
          {route === 'products' && <ProductsPage />}
          {route === 'customers' && <CustomersPage />}
          {route === 'suppliers' && <SuppliersPage />}
          {route === 'finance' && <FinancePage />}
          {route === 'subscriptions' && <SubscriptionsPixPage />}
          {route === 'reports' && <ReportsPage />}
          {route === 'import' && <ImportPage />}
          {route === 'settings' && <SettingsPage />}
        </>
      )}
    </AppShell>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <ActiveRouteView />
  </AppProvider>
);

export default App;
