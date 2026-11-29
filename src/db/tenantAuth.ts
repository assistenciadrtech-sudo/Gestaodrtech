import type { User } from '@supabase/supabase-js';
import { db } from './localDb';
import { runSync } from './syncEngine';
import { getSupabaseClient } from '@/lib/supabase';
import { createId, nowIso } from '@/lib/format';
import type { Company, CompanyMember } from '@/types/domain';

export async function clearLocalBusinessData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.companies,
      db.company_members,
      db.customers,
      db.suppliers,
      db.products,
      db.stock_movements,
      db.service_orders,
      db.service_order_items,
      db.sales,
      db.sale_items,
      db.cash_registers,
      db.financial_transactions,
      db.subscription_plans,
      db.subscriptions,
      db.pix_charges,
      db.import_batches,
      db.sync_queue,
      db.sync_meta,
    ],
    async () => {
      await Promise.all([
        db.companies.clear(),
        db.company_members.clear(),
        db.customers.clear(),
        db.suppliers.clear(),
        db.products.clear(),
        db.stock_movements.clear(),
        db.service_orders.clear(),
        db.service_order_items.clear(),
        db.sales.clear(),
        db.sale_items.clear(),
        db.cash_registers.clear(),
        db.financial_transactions.clear(),
        db.subscription_plans.clear(),
        db.subscriptions.clear(),
        db.pix_charges.clear(),
        db.import_batches.clear(),
        db.sync_queue.clear(),
        db.sync_meta.clear(),
      ]);
    }
  );
}

export type CloudBootstrapResult =
  | { status: 'ready'; companyId: string }
  | { status: 'needs_onboarding' }
  | { status: 'error'; message: string };

export async function bootstrapCloudSession(user: User): Promise<CloudBootstrapResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { status: 'error', message: 'Supabase não configurado.' };
  }

  const prevUserMeta = await db.sync_meta.get('auth_user_id');
  if (prevUserMeta && prevUserMeta.value !== user.id) {
    await clearLocalBusinessData();
  }
  // Também limpa dados de demonstração se o IndexedDB tinha apenas a empresa demo sem vínculo com este usuário
  const demoCompany = await db.companies.get('11111111-1111-4111-8111-111111111111');
  if (demoCompany && !prevUserMeta) {
    await clearLocalBusinessData();
  }
  await db.sync_meta.put({ key: 'auth_user_id', value: user.id });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const cachedCompanies = await db.companies.toArray();
    if (cachedCompanies.length > 0) {
      const meta = await db.sync_meta.get('active_company_id');
      const cid =
        meta && cachedCompanies.some((c) => c.id === meta.value)
          ? meta.value
          : cachedCompanies[0].id;
      await db.sync_meta.put({ key: 'active_company_id', value: cid });
      return { status: 'ready', companyId: cid };
    }
    return { status: 'needs_onboarding' };
  }

  const { data: memberships, error: memErr } = await supabase
    .from('company_members')
    .select('*')
    .eq('user_id', user.id)
    .eq('is_active', true);

  if (memErr) {
    return { status: 'error', message: memErr.message };
  }

  if (!memberships || memberships.length === 0) {
    const pendingName = user.user_metadata?.pending_company_name as string | undefined;
    if (pendingName && pendingName.trim()) {
      try {
        const created = await createCloudCompanyAndActivate({
          user,
          companyName: pendingName.trim(),
          document: (user.user_metadata?.pending_document as string | undefined) || '',
          city: (user.user_metadata?.pending_city as string | undefined) || '',
          ownerDisplayName:
            (user.user_metadata?.pending_owner_name as string | undefined) ||
            user.email?.split('@')[0] ||
            'Proprietário',
        });
        return { status: 'ready', companyId: created.id };
      } catch (err) {
        return {
          status: 'error',
          message: err instanceof Error ? err.message : 'Erro ao criar empresa após confirmação.',
        };
      }
    }
    return { status: 'needs_onboarding' };
  }

  const companyIds = memberships.map((m) => m.company_id);
  const { data: remoteCompanies, error: compErr } = await supabase
    .from('companies')
    .select('*')
    .in('id', companyIds);

  if (compErr) {
    return { status: 'error', message: compErr.message };
  }

  if (!remoteCompanies || remoteCompanies.length === 0) {
    return { status: 'needs_onboarding' };
  }

  // Puxa todos os membros das empresas permitidas antes da transação IndexedDB
  const { data: allMembers } = await supabase
    .from('company_members')
    .select('*')
    .in('company_id', companyIds);

  const membersToSave = (allMembers && allMembers.length > 0 ? allMembers : memberships) as CompanyMember[];

  await db.transaction('rw', [db.companies, db.company_members, db.sync_meta], async () => {
    for (const c of remoteCompanies as Company[]) {
      await db.companies.put(c);
    }

    for (const m of membersToSave) {
      await db.company_members.put(m);
    }

    const activeMeta = await db.sync_meta.get('active_company_id');
    const chosenCompanyId =
      activeMeta && companyIds.includes(activeMeta.value) ? activeMeta.value : remoteCompanies[0].id;

    await db.sync_meta.put({ key: 'active_company_id', value: chosenCompanyId });

    for (const m of memberships as CompanyMember[]) {
      await db.sync_meta.put({ key: `active_member_${m.company_id}`, value: m.id });
    }
  });

  const activeMeta = await db.sync_meta.get('active_company_id');
  const activeCompanyId = activeMeta?.value || remoteCompanies[0].id;
  await runSync(activeCompanyId);

  return { status: 'ready', companyId: activeCompanyId };
}

export async function createCloudCompanyAndActivate(params: {
  user: User;
  companyName: string;
  document?: string;
  city?: string;
  ownerDisplayName?: string;
}): Promise<Company> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase não configurado.');
  }

  const { data, error } = await supabase.rpc('create_company_with_owner', {
    p_name: params.companyName.trim(),
    p_trade_name: params.companyName.trim(),
    p_document: params.document?.trim() || null,
    p_city: params.city?.trim() || null,
    p_display_name: params.ownerDisplayName?.trim() || params.user.email?.split('@')[0] || 'Proprietário',
  });

  let createdCompany: Company | null = (data as Company | null) || null;

  // Fallback caso a função RPC ainda não tenha sido executada no SQL Editor do Supabase
  if (error || !createdCompany) {
    const newCompanyId = createId();
    const displayName =
      params.ownerDisplayName?.trim() || params.user.email?.split('@')[0] || 'Proprietário';

    const { error: compInsertErr } = await supabase.from('companies').insert({
      id: newCompanyId,
      name: params.companyName.trim(),
      trade_name: params.companyName.trim(),
      document: params.document?.trim() || null,
      city: params.city?.trim() || null,
      pix_merchant_name: params.companyName.trim().slice(0, 25),
      pix_merchant_city: (params.city?.trim() || 'SAO PAULO').slice(0, 15).toUpperCase(),
    });

    if (compInsertErr) {
      throw new Error(error?.message || compInsertErr.message);
    }

    const { error: memInsertErr } = await supabase.from('company_members').insert({
      company_id: newCompanyId,
      user_id: params.user.id,
      role: 'owner',
      display_name: displayName,
      is_active: true,
    });

    if (memInsertErr) {
      throw new Error(error?.message || memInsertErr.message);
    }

    const { data: fetchedCompany, error: fetchErr } = await supabase
      .from('companies')
      .select('*')
      .eq('id', newCompanyId)
      .single();

    if (fetchErr || !fetchedCompany) {
      throw new Error(fetchErr?.message || error?.message || 'Falha ao carregar empresa criada.');
    }
    createdCompany = fetchedCompany as Company;
  }

  const now = nowIso();

  const { data: memberRow } = await supabase
    .from('company_members')
    .select('*')
    .eq('company_id', createdCompany.id)
    .eq('user_id', params.user.id)
    .maybeSingle();

  const localMember: CompanyMember = (memberRow as CompanyMember) || {
    id: createId(),
    company_id: createdCompany.id,
    user_id: params.user.id,
    role: 'owner',
    display_name: params.ownerDisplayName?.trim() || 'Proprietário',
    email: params.user.email || '',
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  await db.transaction('rw', [db.companies, db.company_members, db.sync_meta], async () => {
    await db.companies.put(createdCompany);
    await db.company_members.put(localMember);
    await db.sync_meta.put({ key: 'auth_user_id', value: params.user.id });
    await db.sync_meta.put({ key: 'active_company_id', value: createdCompany.id });
    await db.sync_meta.put({ key: `active_member_${createdCompany.id}`, value: localMember.id });
  });

  return createdCompany;
}
