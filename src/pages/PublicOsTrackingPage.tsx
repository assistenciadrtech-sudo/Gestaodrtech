import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { getSupabaseClient } from '@/lib/supabase';
import { OS_STATUS_LABELS, formatCurrency, formatDateTime } from '@/lib/format';
import { buildPixBrCode, generatePixQrDataUrl } from '@/lib/pix';
import { OsStatusBadge } from '@/components/ui/StatusBadge';
import type {
  EquipmentPhoto,
  ServiceOrderItem,
  ServiceOrderStatus,
  ServiceOrderUpdate,
} from '@/types/domain';

interface PublicTrackingData {
  company: {
    name: string;
    phone?: string;
    address?: string;
    city?: string;
    state?: string;
    pix_key?: string;
    pix_merchant_name?: string;
    pix_merchant_city?: string;
  };
  order: {
    order_number: number;
    tracking_token?: string;
    customer_name: string;
    equipment_type: string;
    brand_model: string;
    serial_number?: string;
    reported_issue: string;
    technical_diagnosis?: string;
    solution_applied?: string;
    status: ServiceOrderStatus;
    grand_total: number;
    warranty_days: number;
    payment_status: string;
    opened_at: string;
    completed_at?: string | null;
    delivered_at?: string | null;
    photos?: EquipmentPhoto[];
    public_updates?: ServiceOrderUpdate[];
  };
  items: Array<Pick<ServiceOrderItem, 'item_type' | 'description' | 'quantity' | 'unit_price' | 'total_price'>>;
}

export const PublicOsTrackingPage: React.FC<{ token: string; onBackToSystem?: () => void }> = ({
  token,
  onBackToSystem,
}) => {
  const [data, setData] = useState<PublicTrackingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [pixQr, setPixQr] = useState('');
  const [pixCode, setPixCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const loadTracking = async () => {
      setLoading(true);
      try {
        // 1. Tenta consultar no Supabase (modo público online)
        const client = getSupabaseClient();
        if (client && navigator.onLine) {
          const { data: rpcData } = await client.rpc('get_service_order_tracking', {
            p_token: token,
          });
          if (active && rpcData) {
            setData(rpcData as PublicTrackingData);
            setLoading(false);
            return;
          }
        }

        // 2. Fallback local (IndexedDB no dispositivo)
        const localOrder = await db.service_orders.where('tracking_token').equals(token).first();
        if (localOrder && active) {
          const [comp, osItems] = await Promise.all([
            db.companies.get(localOrder.company_id),
            db.service_order_items.where('service_order_id').equals(localOrder.id).toArray(),
          ]);
          setData({
            company: {
              name: comp?.trade_name || comp?.name || 'Assistência Técnica',
              phone: comp?.phone,
              address: comp?.address,
              city: comp?.city,
              state: comp?.state,
              pix_key: comp?.pix_key,
              pix_merchant_name: comp?.pix_merchant_name,
              pix_merchant_city: comp?.pix_merchant_city,
            },
            order: {
              order_number: localOrder.order_number,
              tracking_token: localOrder.tracking_token,
              customer_name: localOrder.customer_name,
              equipment_type: localOrder.equipment_type,
              brand_model: localOrder.brand_model,
              serial_number: localOrder.serial_number,
              reported_issue: localOrder.reported_issue,
              technical_diagnosis: localOrder.technical_diagnosis,
              solution_applied: localOrder.solution_applied,
              status: localOrder.status,
              grand_total: localOrder.grand_total,
              warranty_days: localOrder.warranty_days,
              payment_status: localOrder.payment_status,
              opened_at: localOrder.opened_at,
              completed_at: localOrder.completed_at,
              delivered_at: localOrder.delivered_at,
              photos: localOrder.photos || [],
              public_updates: localOrder.public_updates || [],
            },
            items: osItems,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadTracking();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!data) return;
    const { order, company } = data;
    if (order.payment_status !== 'paid' && order.grand_total > 0 && company.pix_key) {
      const code = buildPixBrCode({
        pixKey: company.pix_key,
        merchantName: company.pix_merchant_name || company.name,
        merchantCity: company.pix_merchant_city || company.city || 'SAO PAULO',
        amount: order.grand_total,
        txid: `OS${order.order_number}`,
        description: `OS ${order.order_number}`,
      });
      setPixCode(code);
      void generatePixQrDataUrl(code).then(setPixQr);
    }
  }, [data]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="text-center text-sm text-slate-600">Carregando acompanhamento da OS...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <Wrench className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Ordem de Serviço não encontrada</h1>
          <p className="mt-1 text-sm text-slate-500">
            Verifique se o link está correto ou entre em contato com a assistência técnica.
          </p>
          {onBackToSystem && (
            <button
              type="button"
              onClick={onBackToSystem}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Ir para o Sistema
            </button>
          )}
        </div>
      </div>
    );
  }

  const { company, order, items } = data;
  const updates = [...(order.public_updates || [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-700">
              Acompanhamento de Ordem de Serviço
            </div>
            <h1 className="mt-0.5 text-xl font-bold text-slate-900">{company.name}</h1>
            <p className="text-xs text-slate-500">
              {company.phone} {company.address ? `• ${company.address}` : ''}
            </p>
          </div>
          <div className="text-right">
            <div className="font-mono text-lg font-bold text-slate-900">OS #{order.order_number}</div>
            <div className="mt-1">
              <OsStatusBadge status={order.status} />
            </div>
          </div>
        </div>

        {/* Equipamento e Laudo */}
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase text-slate-400">Cliente</div>
            <div className="mt-0.5 font-semibold text-slate-900">{order.customer_name}</div>
            <div className="mt-3 text-xs font-semibold uppercase text-slate-400">Equipamento</div>
            <div className="mt-0.5 text-sm font-medium text-slate-800">
              {order.equipment_type} — {order.brand_model}
            </div>
            {order.serial_number && (
              <div className="text-xs text-slate-500">Série: {order.serial_number}</div>
            )}
          </div>
          <div className="space-y-2 text-sm">
            <div>
              <span className="text-xs font-semibold uppercase text-slate-400">Defeito Relatado:</span>
              <p className="text-slate-700">{order.reported_issue}</p>
            </div>
            {order.technical_diagnosis && (
              <div>
                <span className="text-xs font-semibold uppercase text-slate-400">Laudo Técnico:</span>
                <p className="text-slate-700">{order.technical_diagnosis}</p>
              </div>
            )}
            {order.solution_applied && (
              <div>
                <span className="text-xs font-semibold uppercase text-slate-400">Solução Aplicada:</span>
                <p className="text-slate-700">{order.solution_applied}</p>
              </div>
            )}
          </div>
        </div>

        {/* Linha do Tempo */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Clock className="h-4 w-4 text-sky-600" /> Histórico e Atualizações em Tempo Real
          </h2>
          <div className="space-y-3">
            {updates.map((up) => (
              <div
                key={up.id}
                className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                <div className="flex-1">
                  <div className="font-semibold text-slate-900">
                    {OS_STATUS_LABELS[up.status] || up.status}
                  </div>
                  <div className="text-slate-600">{up.message}</div>
                </div>
                <div className="shrink-0 text-[11px] text-slate-400">
                  {formatDateTime(up.created_at)}
                </div>
              </div>
            ))}
            {updates.length === 0 && (
              <div className="text-xs text-slate-500">
                Ordem aberta em {formatDateTime(order.opened_at)}.
              </div>
            )}
          </div>
        </div>

        {/* Fotos do Equipamento */}
        {order.photos && order.photos.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Registro Fotográfico do Equipamento</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {order.photos.map((ph) => (
                <div key={ph.id} className="overflow-hidden rounded-xl border border-slate-200">
                  <img src={ph.data_url} alt={ph.caption || 'Foto OS'} className="h-32 w-full object-cover" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Orçamento e PIX */}
        <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-sm font-bold text-slate-900">Resumo do Orçamento</h2>
            <div className="space-y-1.5 text-xs">
              {items.map((it, i) => (
                <div key={i} className="flex justify-between border-b border-slate-100 pb-1">
                  <span>
                    {it.quantity}x {it.description}
                  </span>
                  <span className="font-semibold">{formatCurrency(it.total_price)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between text-base font-bold text-slate-900">
              <span>Total</span>
              <span>{formatCurrency(order.grand_total)}</span>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Garantia: {order.warranty_days} dias
            </div>
          </div>

          {pixQr && order.payment_status !== 'paid' && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-sky-200 bg-sky-50/50 p-4 text-center">
              <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                <QrCode className="h-4 w-4" /> Pagar com PIX
              </div>
              <img src={pixQr} alt="QR Code PIX" className="mt-2 h-36 w-36 rounded-lg bg-white p-1" />
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(pixCode);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2500);
                }}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <Copy className="h-3.5 w-3.5" /> {copied ? 'Código Copiado!' : 'Copiar PIX Copia e Cola'}
              </button>
            </div>
          )}
        </div>

        {onBackToSystem && (
          <div className="text-center">
            <button
              type="button"
              onClick={onBackToSystem}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
            >
              ← Voltar para o painel interno
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
