import React, { useEffect, useState } from 'react';
import {
  Building2,
  Copy,
  Lock,
  LogIn,
  Mail,
  MessageCircle,
  QrCode,
  ShieldCheck,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';
import { createCloudCompanyAndActivate } from '@/db/tenantAuth';
import { buildPixBrCode, generatePixQrDataUrl } from '@/lib/pix';
import { openWhatsAppMessage } from '@/lib/whatsapp';
import { formatCurrency } from '@/lib/format';

const SAAS_PLANS = [
  { id: 'starter', name: 'Starter (1 Loja / 3 Usuários)', price: 79.9 },
  { id: 'pro', name: 'Profissional (Ilimitado + PIX + WhatsApp)', price: 149.9 },
  { id: 'enterprise', name: 'Multi-Lojas / Franquias', price: 249.9 },
] as const;

interface AuthGatePageProps {
  mode: 'login' | 'onboarding';
  pendingUser: User | null;
  initialError?: string | null;
  onAuthenticated: () => Promise<void>;
  onEnterDemoMode: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

function getHashAuthError(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash;
  if (!hash || !hash.includes('error')) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  return params.get('error_description') || params.get('error') || null;
}

export const AuthGatePage: React.FC<AuthGatePageProps> = ({
  mode,
  pendingUser,
  initialError,
  onAuthenticated,
  onEnterDemoMode,
  onSignOut,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [companyName, setCompanyName] = useState(
    () => (pendingUser?.user_metadata?.pending_company_name as string | undefined) || ''
  );
  const [document, setDocument] = useState(
    () => (pendingUser?.user_metadata?.pending_document as string | undefined) || ''
  );
  const [city, setCity] = useState(
    () => (pendingUser?.user_metadata?.pending_city as string | undefined) || ''
  );
  const [ownerName, setOwnerName] = useState(
    () => (pendingUser?.user_metadata?.pending_owner_name as string | undefined) || ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => initialError || getHashAuthError());
  const [info, setInfo] = useState<string | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('pro');
  const [pixQrUrl, setPixQrUrl] = useState('');
  const [pixPayload, setPixPayload] = useState('');

  const saasPixKey = (import.meta.env.VITE_SAAS_PIX_KEY as string | undefined)?.trim() || '';
  const saasSupportPhone =
    (import.meta.env.VITE_SAAS_SUPPORT_WHATSAPP as string | undefined)?.trim() || '';
  const selectedPlan = SAAS_PLANS.find((p) => p.id === selectedPlanId) || SAAS_PLANS[1];

  useEffect(() => {
    if (tab !== 'register' || !saasPixKey) {
      setPixQrUrl('');
      setPixPayload('');
      return;
    }
    const payload = buildPixBrCode({
      pixKey: saasPixKey,
      merchantName:
        (import.meta.env.VITE_SAAS_MERCHANT_NAME as string | undefined) || 'GESTAOTECH ERP',
      merchantCity:
        (import.meta.env.VITE_SAAS_MERCHANT_CITY as string | undefined) || 'SAO PAULO',
      amount: selectedPlan.price,
      txid: `SAAS${selectedPlan.id.toUpperCase()}`,
      description: `Plano ${selectedPlan.id}`,
    });
    setPixPayload(payload);
    void generatePixQrDataUrl(payload).then(setPixQrUrl);
  }, [tab, saasPixKey, selectedPlan]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const { error: signInErr } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) {
        setError(signInErr.message);
        return;
      }
      await onAuthenticated();
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;
    if (!companyName.trim()) {
      setError('Informe o nome da empresa.');
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const { data, error: signUpErr } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
          data: {
            pending_company_name: companyName.trim(),
            pending_document: document.trim(),
            pending_city: city.trim(),
            pending_owner_name: ownerName.trim(),
          },
        },
      });
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }

      if (data.session && data.user) {
        await createCloudCompanyAndActivate({
          user: data.user,
          companyName: companyName.trim(),
          document,
          city,
          ownerDisplayName: ownerName || email.split('@')[0],
        });
        await onAuthenticated();
      } else {
        setInfo(
          'Conta criada! Verifique seu e-mail para confirmar o cadastro e depois faça login para configurar sua empresa.'
        );
        setTab('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar empresa.');
    } finally {
      setLoading(false);
    }
  };

  const handleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUser || !companyName.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await createCloudCompanyAndActivate({
        user: pendingUser,
        companyName: companyName.trim(),
        document,
        city,
        ownerDisplayName: ownerName || pendingUser.email?.split('@')[0] || 'Proprietário',
      });
      await onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao criar empresa.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-8 text-slate-900">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="bg-slate-900 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-400 ring-1 ring-sky-400/30">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">GestãoTech ERP</h1>
              <p className="text-xs text-slate-400">
                Assistência Técnica &amp; Loja • Acesso Multi-Empresa
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {info && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              {info}
            </div>
          )}

          {mode === 'onboarding' && pendingUser ? (
            <form onSubmit={(e) => void handleOnboarding(e)} className="space-y-4">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-sky-600" /> Configure sua Empresa
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Conectado como <strong>{pendingUser.email}</strong>. Crie sua empresa isolada para
                  começar.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nome da Empresa *
                </label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: InfoTech Assistência Ltda"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">CNPJ / CPF</label>
                  <input
                    type="text"
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">Cidade</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Seu Nome (Proprietário)
                </label>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Ex: Carlos Silva"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Sair
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-xl bg-sky-600 py-2.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {loading ? 'Criando empresa...' : 'Criar Empresa e Entrar'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    tab === 'login' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" /> Entrar na Conta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    tab === 'register' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" /> Nova Empresa
                </button>
              </div>

              {tab === 'login' ? (
                <form onSubmit={(e) => void handleLogin(e)} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">E-mail</label>
                    <div className="relative">
                      <Mail className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="seu@email.com"
                        className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">Senha</label>
                    <div className="relative">
                      <Lock className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-sky-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-60"
                  >
                    {loading ? 'Autenticando...' : 'Entrar no Sistema'}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleRegister(e)} className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Nome da Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ex: MegaTech Assistência"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        CNPJ / CPF
                      </label>
                      <input
                        type="text"
                        value={document}
                        onChange={(e) => setDocument(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">Cidade</label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Nome do Responsável
                    </label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      E-mail de Acesso *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Senha (mín. 6 caracteres) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Plano SaaS
                    </label>
                    <select
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    >
                      {SAAS_PLANS.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.name} — {formatCurrency(pl.price)}/mês
                        </option>
                      ))}
                    </select>
                  </div>
                  {pixQrUrl && (
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                      <img src={pixQrUrl} alt="PIX Assinatura" className="h-20 w-20 rounded-lg bg-white p-1" />
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="flex items-center gap-1 font-semibold text-emerald-900">
                          <QrCode className="h-3.5 w-3.5" /> PIX {formatCurrency(selectedPlan.price)}
                        </div>
                        <p className="mt-0.5 truncate text-slate-600">{pixPayload}</p>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(pixPayload);
                            setInfo('Código PIX Copia e Cola copiado!');
                          }}
                          className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                        >
                          <Copy className="h-3 w-3" /> Copiar PIX
                        </button>
                      </div>
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {loading ? 'Criando empresa...' : 'Criar Conta e Empresa'}
                  </button>
                  {saasSupportPhone && (
                    <button
                      type="button"
                      onClick={() =>
                        openWhatsAppMessage(
                          saasSupportPhone,
                          `Olá! Quero contratar/suporte para o GestãoTech ERP (${selectedPlan.name}) para a empresa ${companyName || 'nova'}.`
                        )
                      }
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-600" /> Suporte / Ativação via WhatsApp
                    </button>
                  )}
                </form>
              )}

              <div className="border-t border-slate-200 pt-4 text-center space-y-2">
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Cada empresa acessa exclusivamente os próprios dados via RLS.
                </div>
                <button
                  type="button"
                  onClick={() => void onEnterDemoMode()}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
                >
                  Entrar em Modo Demonstração Local (sem conta nuvem)
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
