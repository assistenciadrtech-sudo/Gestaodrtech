import { db } from './localDb';
import { getSupabaseClient } from '@/lib/supabase';
import { nowIso } from '@/lib/format';
import type { SyncQueueItem, SyncTableName, UUID } from '@/types/domain';

const SYNC_ORDER: SyncTableName[] = [
  'companies',
  'customers',
  'suppliers',
  'products',
  'stock_movements',
  'service_orders',
  'service_order_items',
  'sales',
  'sale_items',
  'cash_registers',
  'financial_transactions',
  'subscription_plans',
  'subscriptions',
  'pix_charges',
  'import_batches',
];

export async function enqueueMutation(
  companyId: UUID,
  tableName: SyncTableName,
  recordId: UUID,
  operation: 'upsert' | 'delete',
  payload: Record<string, unknown>
): Promise<void> {
  const existing = await db.sync_queue
    .where('record_id')
    .equals(recordId)
    .and((item) => item.table_name === tableName && item.status !== 'syncing')
    .first();

  if (existing?.id) {
    await db.sync_queue.update(existing.id, {
      operation,
      payload,
      status: 'pending',
      last_error: undefined,
      created_at: nowIso(),
    });
    return;
  }

  const entry: SyncQueueItem = {
    company_id: companyId,
    table_name: tableName,
    record_id: recordId,
    operation,
    payload,
    status: 'pending',
    retry_count: 0,
    created_at: nowIso(),
  };

  await db.sync_queue.add(entry);
}

export async function getPendingSyncCount(companyId?: UUID): Promise<number> {
  if (!companyId) {
    return db.sync_queue.count();
  }
  return db.sync_queue.where('company_id').equals(companyId).count();
}

export interface SyncReport {
  status: 'synced' | 'offline' | 'unconfigured' | 'unauthenticated' | 'error';
  pushed: number;
  pulled: number;
  pending: number;
  message: string;
}

export async function runSync(companyId: UUID): Promise<SyncReport> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const pending = await getPendingSyncCount(companyId);
    return {
      status: 'offline',
      pushed: 0,
      pulled: 0,
      pending,
      message: 'Modo offline ativo. As alterações ficam salvas localmente na fila de sincronização.',
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const pending = await getPendingSyncCount(companyId);
    return {
      status: 'unconfigured',
      pushed: 0,
      pulled: 0,
      pending,
      message: 'Modo Local/Offline-First ativo. Configure o Supabase em Configurações para sincronizar na nuvem.',
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    const pending = await getPendingSyncCount(companyId);
    return {
      status: 'unauthenticated',
      pushed: 0,
      pulled: 0,
      pending,
      message: 'Conecte sua conta Supabase em Configurações para habilitar a sincronização multi-dispositivo.',
    };
  }

  let pushed = 0;
  let pulled = 0;

  try {
    const queue = await db.sync_queue.where('company_id').equals(companyId).toArray();
    queue.sort((a, b) => SYNC_ORDER.indexOf(a.table_name) - SYNC_ORDER.indexOf(b.table_name));

    for (const item of queue) {
      if (!item.id) continue;
      await db.sync_queue.update(item.id, { status: 'syncing' });

      if (item.operation === 'delete') {
        const { error } = await supabase.from(item.table_name).delete().eq('id', item.record_id);
        if (error) {
          await db.sync_queue.update(item.id, {
            status: 'error',
            retry_count: item.retry_count + 1,
            last_error: error.message,
          });
          continue;
        }
      } else {
        const { error } = await supabase.from(item.table_name).upsert(item.payload, { onConflict: 'id' });
        if (error) {
          await db.sync_queue.update(item.id, {
            status: 'error',
            retry_count: item.retry_count + 1,
            last_error: error.message,
          });
          continue;
        }
      }

      await db.sync_queue.delete(item.id);
      pushed++;
    }

    const lastPullMeta = await db.sync_meta.get(`last_pull_${companyId}`);
    const since = lastPullMeta?.value || '1970-01-01T00:00:00.000Z';

    for (const tableName of SYNC_ORDER) {
      const query =
        tableName === 'companies'
          ? supabase.from('companies').select('*').eq('id', companyId).gte('updated_at', since)
          : supabase.from(tableName).select('*').eq('company_id', companyId).gte('updated_at', since);

      const { data, error } = await query;
      if (error || !data || data.length === 0) continue;

      const localTable = db.table(tableName);
      for (const remoteRow of data) {
        const localRow = await localTable.get(remoteRow.id);
        if (!localRow || new Date(remoteRow.updated_at) >= new Date(localRow.updated_at || 0)) {
          await localTable.put(remoteRow);
          pulled++;
        }
      }
    }

    await db.sync_meta.put({ key: `last_pull_${companyId}`, value: nowIso() });
    const pending = await getPendingSyncCount(companyId);

    return {
      status: 'synced',
      pushed,
      pulled,
      pending,
      message: `Sincronização concluída (${pushed} enviados, ${pulled} recebidos).`,
    };
  } catch (err) {
    const pending = await getPendingSyncCount(companyId);
    return {
      status: 'error',
      pushed,
      pulled,
      pending,
      message: err instanceof Error ? err.message : 'Erro desconhecido na sincronização.',
    };
  }
}
