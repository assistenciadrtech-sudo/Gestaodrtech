import React, { useEffect, useState } from 'react';
import { Building2, Cloud, Database, Plus, RefreshCw, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { db } from '@/db/localDb';
import { deleteCompanyMember, saveCompany, saveCompanyMember } from '@/db/repositories';
import { createCloudCompanyAndActivate } from '@/db/tenantAuth';
import { useApp } from '@/context/AppContext';
import { getSupabaseClient, getSupabaseConfig, saveLocalSupabaseConfig } from '@/lib/supabase';
import { Modal } from '@/components/ui/Modal';
import type { CompanyMember, CompanyRole, PixKeyType, SyncQueueItem } from '@/types/domain';

const ROLE_LABELS: Record<CompanyRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  technician: 'Técnico',
  cashier: 'Caixa / PDV',
  viewer: 'Somente Leitura',
};

export const SettingsPage: React.FC = () => {
  const {
    activeCompany,
    companies,
    switchCompany,
    reloadData,
    notify,
    cloudUser,
    isOnline,
    pendingSyncCount,
    lastSyncReport,
    triggerSync,
    syncing,
  } = useApp();

  // Company Form
  const [name, setName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [document, setDocument] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pixKey, setPixKey] = useState('');
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>('cnpj');
  const [pixMerchantName, setPixMerchantName] = useState('');
  const [pixMerchantCity, setPixMerchantCity] = useState('');
  const [warrantyDays, setWarrantyDays] = useState('90');
  const [receiptFooter, setReceiptFooter] = useState('');

  // New Tenant Modal
  const [newTenantOpen, setNewTenantOpen] = useState(false);
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantDoc, setNewTenantDoc] = useState('');
  const [newTenantCity, setNewTenantCity] = useState('');

  // Supabase Config & Auth
  const cfg = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(cfg.url);
  const [sbAnonKey, setSbAnonKey] = useState(cfg.anonKey);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [queuePreview, setQueuePreview] = useState<SyncQueueItem[]>([]);

  // Team members
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<CompanyRole>('technician');

  useEffect(() => {
    if (!activeCompany) return;
    setName(activeCompany.name);
    setTradeName(activeCompany.trade_name || '');
    setDocument(activeCompany.document || '');
    setPhone(activeCompany.phone || '');
    setEmail(activeCompany.email || '');
    setAddress(activeCompany.address || '');
    setCity(activeCompany.city || '');
    setState(activeCompany.state || '');
    setPixKey(activeCompany.pix_key || '');
    setPixKeyType(activeCompany.pix_key_type || 'cnpj');
    setPixMerchantName(activeCompany.pix_merchant_name || '');
    setPixMerchantCity(activeCompany.pix_merchant_city || '');
    setWarrantyDays(String(activeCompany.os_warranty_days || 90));
    setReceiptFooter(activeCompany.receipt_footer || '');

    db.sync_queue
      .where('company_id')
      .equals(activeCompany.id)
      .toArray()
      .then(setQueuePreview);

    db.company_members
      .where('company_id')
      .equals(activeCompany.id)
      .toArray()
      .then((list) => setMembers(list.sort((a, b) => a.display_name.localeCompare(b.display_name))));
  }, [activeCompany, pendingSyncCount]);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setSessionEmail(null);
      return;
    }
    client.auth.getSession().then(({ data }) => {
      setSessionEmail(data.session?.user?.email || null);
    });
  }, [sbUrl, sbAnonKey]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !name.trim()) return;
    await saveCompany({
      ...activeCompany,
      name: name.trim(),
      trade_name: tradeName.trim(),
      document: document.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: address.trim(),
      city: city.trim(),
      state: state.trim(),
      pix_key: pixKey.trim(),
      pix_key_type: pixKeyType,
      pix_merchant_name: pixMerchantName.trim(),
      pix_merchant_city: pixMerchantCity.trim(),
      os_warranty_days: Number(warrantyDays) || 90,
      receipt_footer: receiptFooter.trim(),
    });
    await reloadData();
    notify('success', 'Dados da empresa e PIX atualizados.');
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenantName.trim()) return;
    try {
      if (cloudUser && isOnline) {
        const created = await createCloudCompanyAndActivate({
          user: cloudUser,
          companyName: newTenantName.trim(),
          document: newTenantDoc.trim(),
          city: newTenantCity.trim() || 'São Paulo',
        });
        await switchCompany(created.id);
      } else {
        const created = await saveCompany({
          name: newTenantName.trim(),
          trade_name: newTenantName.trim(),
          document: newTenantDoc.trim(),
          city: newTenantCity.trim() || 'São Paulo',
          pix_merchant_name: newTenantName.trim().slice(0, 25),
          pix_merchant_city: newTenantCity.trim() || 'SAO PAULO',
        });
        await saveCompanyMember(created.id, {
          display_name: 'Proprietário',
          role: 'owner',
          is_active: true,
        });
        await switchCompany(created.id);
      }
      setNewTenantOpen(false);
      setNewTenantName('');
      setNewTenantDoc('');
      setNewTenantCity('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao criar empresa.');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !memberName.trim()) return;
    await saveCompanyMember(activeCompany.id, {
      display_name: memberName.trim(),
      email: memberEmail.trim(),
      role: memberRole,
      is_active: true,
    });
    const list = await db.company_members.where('company_id').equals(activeCompany.id).toArray();
    setMembers(list.sort((a, b) => a.display_name.localeCompare(b.display_name)));
    setMemberName('');
    setMemberEmail('');
    await reloadData();
    notify('success', 'Membro adicionado à equipe da empresa.');
  };

  const handleSupabaseSignUp = async () => {
    const client = getSupabaseClient();
    if (!client) {
      notify('error', 'Configure URL e Anon Key do Supabase primeiro.');
      return;
    }
    if (!authEmail || !authPassword) {
      notify('error', 'Informe e-mail e senha.');
      return;
    }
    const { error } = await client.auth.signUp({ email: authEmail, password: authPassword });
    if (error) {
      notify('error', error.message);
      return;
    }
    notify('success', 'Conta criada no Supabase! Verifique seu e-mail se a confirmação estiver ativa.');
  };

  const handleSupabaseSignOut = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    await client.auth.signOut();
    setSessionEmail(null);
    notify('info', 'Sessão encerrada.');
  };

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    saveLocalSupabaseConfig(sbUrl, sbAnonKey);
    notify('success', 'Credenciais Supabase salvas neste dispositivo.');
  };

  const handleSupabaseSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      notify('error', 'Configure URL e Anon Key do Supabase primeiro.');
      return;
    }
    const { data, error } = await client.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    });
    if (error) {
      notify('error', error.message);
      return;
    }
    setSessionEmail(data.user?.email || null);
    notify('success', 'Autenticado no Supabase!');
    void triggerSync();
  };

  return (
    <div className="space-y-6">
      {/* Multi-empresa */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <Building2 className="h-5 w-5 text-sky-600" /> Arquitetura Multi-Empresa (Tenants)
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Cada empresa possui estoque, clientes, OS, financeiro e cobranças PIX isolados via{' '}
            <code>company_id</code> e Row Level Security (PostgreSQL).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
            {companies.length} empresa(s) local(is)
          </span>
          <button
            type="button"
            onClick={() => setNewTenantOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" /> Adicionar Nova Empresa
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Dados da Empresa + PIX */}
        <form
          onSubmit={(e) => void handleSaveCompany(e)}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
        >
          <h3 className="font-semibold text-slate-900">Cadastro da Empresa Ativa &amp; PIX</h3>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Razão Social *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Nome Fantasia
              </label>
              <input
                type="text"
                value={tradeName}
                onChange={(e) => setTradeName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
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
              <label className="mb-1 block text-xs font-semibold text-slate-600">Telefone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Endereço</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Cidade / UF</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  maxLength={2}
                  value={state}
                  onChange={(e) => setState(e.target.value.toUpperCase())}
                  className="w-14 rounded-xl border border-slate-200 px-2 py-2 text-center text-sm"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3.5 space-y-3">
            <div className="text-xs font-bold uppercase text-violet-800">
              Recebimento PIX (PDV e Assinaturas)
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Tipo Chave</label>
                <select
                  value={pixKeyType}
                  onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="cnpj">CNPJ</option>
                  <option value="cpf">CPF</option>
                  <option value="email">E-mail</option>
                  <option value="phone">Telefone (+55)</option>
                  <option value="evp">Chave Aleatória</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-600">Chave PIX</label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Nome Recebedor (até 25 chars)
                </label>
                <input
                  type="text"
                  maxLength={25}
                  value={pixMerchantName}
                  onChange={(e) => setPixMerchantName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Cidade Recebedor (até 15 chars)
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={pixMerchantCity}
                  onChange={(e) => setPixMerchantCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Garantia padrão OS (dias)
              </label>
              <input
                type="number"
                value={warrantyDays}
                onChange={(e) => setWarrantyDays(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Rodapé de Impressão / Garantia
              </label>
              <input
                type="text"
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-700"
          >
            Salvar Configurações da Empresa
          </button>
        </form>

        {/* Supabase & Offline Sync */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <Cloud className="h-5 w-5 text-sky-600" /> Conexão Supabase &amp; PostgreSQL
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Execute <code>supabase/migrations/0001_initial_schema.sql</code> no seu projeto Supabase
              e informe as chaves abaixo (ou defina via <code>.env.local</code>).
            </p>

            <form onSubmit={handleSaveSupabase} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  VITE_SUPABASE_URL
                </label>
                <input
                  type="url"
                  value={sbUrl}
                  onChange={(e) => setSbUrl(e.target.value)}
                  placeholder="https://seu-projeto.supabase.co"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  VITE_SUPABASE_ANON_KEY
                </label>
                <input
                  type="password"
                  value={sbAnonKey}
                  onChange={(e) => setSbAnonKey(e.target.value)}
                  placeholder="eyJhbGciOiJI..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl border border-slate-200 bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Salvar Credenciais Nuvem
              </button>
            </form>

            <form
              onSubmit={(e) => void handleSupabaseSignIn(e)}
              className="mt-5 border-t border-slate-200 pt-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" /> Autenticação Multi-Usuário
                </span>
                {sessionEmail && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    Conectado: {sessionEmail}
                  </span>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="E-mail Supabase Auth"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  type="password"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Senha"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  Entrar e Sincronizar
                </button>
                <button
                  type="button"
                  onClick={() => void handleSupabaseSignUp()}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Criar Conta
                </button>
                {sessionEmail && (
                  <button
                    type="button"
                    onClick={() => void handleSupabaseSignOut()}
                    className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    Sair
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Equipe & Permissões da Empresa */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <UserPlus className="h-5 w-5 text-sky-600" /> Equipe &amp; Técnicos da Empresa
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Técnicos cadastrados aqui aparecem automaticamente na abertura e execução de Ordens de Serviço.
            </p>
            <form onSubmit={(e) => void handleAddMember(e)} className="mt-3 grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Nome do colaborador"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:col-span-2"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as CompanyRole)}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
              >
                {Object.entries(ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Adicionar
              </button>
              <input
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="E-mail (opcional)"
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:col-span-4"
              />
            </form>

            <div className="mt-3 space-y-1.5 text-xs">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{m.display_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {ROLE_LABELS[m.role]} {m.email ? `• ${m.email}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCompanyMember(m.id);
                      if (activeCompany) {
                        const list = await db.company_members
                          .where('company_id')
                          .equals(activeCompany.id)
                          .toArray();
                        setMembers(list.sort((a, b) => a.display_name.localeCompare(b.display_name)));
                      }
                      await reloadData();
                    }}
                    className="rounded-lg p-1 text-rose-500 hover:bg-rose-50"
                    title="Remover membro"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Fila Offline */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                <Database className="h-4 w-4 text-amber-600" /> Fila de Sincronização Offline ({pendingSyncCount})
              </h3>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void triggerSync()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                Sincronizar Agora
              </button>
            </div>
            {lastSyncReport && (
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {lastSyncReport.message}
              </p>
            )}
            <div className="mt-3 max-h-48 space-y-1.5 overflow-y-auto text-xs">
              {queuePreview.slice(0, 15).map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-2.5 py-1.5"
                >
                  <span className="font-mono text-slate-700">
                    {q.table_name} ({q.operation})
                  </span>
                  <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                    {q.status}
                  </span>
                </div>
              ))}
              {queuePreview.length === 0 && (
                <p className="text-slate-500">Nenhuma mutação pendente na fila local.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal Nova Empresa */}
      <Modal
        open={newTenantOpen}
        onClose={() => setNewTenantOpen(false)}
        title="Nova Empresa / Filial (Multi-Tenant)"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateTenant(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Nome da Empresa *
            </label>
            <input
              type="text"
              required
              value={newTenantName}
              onChange={(e) => setNewTenantName(e.target.value)}
              placeholder="Ex: TechFix Filial Centro"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">CNPJ</label>
              <input
                type="text"
                value={newTenantDoc}
                onChange={(e) => setNewTenantDoc(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Cidade</label>
              <input
                type="text"
                value={newTenantCity}
                onChange={(e) => setNewTenantCity(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewTenantOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Criar e Ativar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
