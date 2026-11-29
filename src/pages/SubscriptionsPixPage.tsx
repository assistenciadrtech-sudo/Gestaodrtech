import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import { db } from '@/db/localDb';
import {
  confirmPixChargePayment,
  createSubscriptionWithPix,
  generatePixChargeForSubscription,
  saveSubscriptionPlan,
} from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import { formatCurrency, formatDate } from '@/lib/format';
import { generatePixQrDataUrl } from '@/lib/pix';
import { buildPixChargeWhatsAppText, openWhatsAppMessage } from '@/lib/whatsapp';
import { Modal } from '@/components/ui/Modal';
import type { Customer, PixCharge, Subscription, SubscriptionPlan } from '@/types/domain';

export const SubscriptionsPixPage: React.FC = () => {
  const { activeCompany, dataVersion, reloadData, notify } = useApp();
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [charges, setCharges] = useState<PixCharge[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [planName, setPlanName] = useState('');
  const [planPrice, setPlanPrice] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planVisits, setPlanVisits] = useState('1');
  const [planSla, setPlanSla] = useState('24');

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [billingDay, setBillingDay] = useState('10');

  const [qrModalCharge, setQrModalCharge] = useState<PixCharge | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.subscription_plans.where('company_id').equals(cid).toArray(),
      db.subscriptions.where('company_id').equals(cid).toArray(),
      db.pix_charges.where('company_id').equals(cid).toArray(),
      db.customers.where('company_id').equals(cid).toArray(),
    ]).then(([planList, subList, chargeList, custList]) => {
      setPlans(planList);
      setSubscriptions(subList);
      setCharges(chargeList.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setCustomers(custList.sort((a, b) => a.name.localeCompare(b.name)));
    });
  }, [activeCompany, dataVersion]);

  const openQrModal = async (charge: PixCharge) => {
    setQrModalCharge(charge);
    const dataUrl = await generatePixQrDataUrl(charge.brcode_payload);
    setQrDataUrl(dataUrl);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    const price = Number(planPrice.replace(',', '.')) || 0;
    if (!planName.trim() || price <= 0) return;

    await saveSubscriptionPlan(activeCompany.id, {
      name: planName.trim(),
      description: planDesc.trim(),
      monthly_price: price,
      billing_cycle: 'monthly',
      included_visits: Number(planVisits) || 1,
      sla_hours: Number(planSla) || 24,
      is_active: true,
    });

    await reloadData();
    setPlanModalOpen(false);
    setPlanName('');
    setPlanPrice('');
    setPlanDesc('');
    notify('success', 'Plano de assinatura criado.');
  };

  const handleCreateSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const plan = plans.find((p) => p.id === selectedPlanId);
    if (!customer || !plan) {
      notify('error', 'Selecione o cliente e o plano.');
      return;
    }

    const { charge } = await createSubscriptionWithPix({
      company: activeCompany,
      customer,
      plan,
      billingDay: Math.min(28, Math.max(1, Number(billingDay) || 10)),
    });

    await reloadData();
    setSubModalOpen(false);
    notify('success', 'Assinatura ativada e cobrança PIX gerada!');
    await openQrModal(charge);
  };

  const handleConfirmPayment = async (charge: PixCharge) => {
    if (!activeCompany) return;
    await confirmPixChargePayment(activeCompany.id, charge.id);
    await reloadData();
    setQrModalCharge(null);
    notify('success', 'Pagamento PIX confirmado! Próximo vencimento atualizado e receita lançada.');
  };

  const mrr = subscriptions
    .filter((s) => s.status === 'active')
    .reduce((acc, s) => acc + s.monthly_price, 0);

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:flex-row sm:items-center">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-violet-700">
            Receita Recorrente (Contratos de Suporte / Manutenção / SaaS)
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-2xl font-bold text-slate-900">{formatCurrency(mrr)}/mês</span>
            <span className="text-sm text-slate-500">
              {subscriptions.filter((s) => s.status === 'active').length} assinatura(s) ativa(s)
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Chave PIX configurada: <strong>{activeCompany?.pix_key || 'Não configurada (usando padrão em Empresa & Sync)'}</strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPlanModalOpen(true)}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            + Novo Plano
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedCustomerId(customers[0]?.id || '');
              setSelectedPlanId(plans[0]?.id || '');
              setSubModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Plus className="h-4 w-4" /> Nova Assinatura PIX
          </button>
        </div>
      </div>

      {/* Planos Disponíveis */}
      <div className="grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
            <div className="flex items-start justify-between">
              <h4 className="font-semibold text-slate-900">{p.name}</h4>
              <CreditCard className="h-4 w-4 text-violet-600" />
            </div>
            <div className="mt-2 text-xl font-bold text-violet-700">
              {formatCurrency(p.monthly_price)}
              <span className="text-xs font-normal text-slate-500">/mês</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">{p.description}</p>
            <div className="mt-3 flex gap-3 text-[11px] font-medium text-slate-600">
              <span>{p.included_visits} visita(s)/mês</span>
              <span>• SLA {p.sla_hours}h</span>
            </div>
          </div>
        ))}
      </div>

      {/* Assinantes */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 className="mb-3 font-semibold text-slate-900">Assinaturas Contratadas</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5">Cliente</th>
                <th className="py-2.5">Plano</th>
                <th className="py-2.5">Próx. Vencimento</th>
                <th className="py-2.5">Status</th>
                <th className="py-2.5 text-right">Mensalidade</th>
                <th className="py-2.5 text-right">Cobrança PIX</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {subscriptions.map((sub) => (
                <tr key={sub.id}>
                  <td className="py-3 font-medium text-slate-900">{sub.customer_name}</td>
                  <td className="py-3 text-xs text-slate-600">{sub.plan_name}</td>
                  <td className="py-3 text-xs text-slate-600">
                    {formatDate(sub.next_due_date)} (dia {sub.billing_day})
                  </td>
                  <td className="py-3">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {sub.status === 'active' ? 'Ativa' : sub.status}
                    </span>
                  </td>
                  <td className="py-3 text-right font-bold text-slate-900">
                    {formatCurrency(sub.monthly_price)}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!activeCompany) return;
                        const c = await generatePixChargeForSubscription(activeCompany, sub);
                        await reloadData();
                        notify('success', 'Nova cobrança PIX gerada!');
                        await openQrModal(c);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> Gerar PIX do Mês
                    </button>
                  </td>
                </tr>
              ))}
              {subscriptions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-sm text-slate-500">
                    Nenhuma assinatura cadastrada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cobranças PIX Geradas */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 className="mb-3 font-semibold text-slate-900">Cobranças PIX (BR Code EMV)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">TXID</th>
                <th className="py-2">Descrição</th>
                <th className="py-2">Vencimento</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Valor</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {charges.map((ch) => (
                <tr key={ch.id}>
                  <td className="py-2.5 font-mono text-xs font-bold text-slate-700">{ch.txid}</td>
                  <td className="py-2.5 text-xs font-medium text-slate-900">{ch.description}</td>
                  <td className="py-2.5 text-xs text-slate-500">{formatDate(ch.due_date)}</td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        ch.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {ch.status === 'paid' ? 'Pago' : 'Aguardando PIX'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right font-bold text-slate-900">
                    {formatCurrency(ch.amount)}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openQrModal(ch)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <QrCode className="h-3.5 w-3.5" /> Ver QR
                      </button>
                      {activeCompany && (
                        <button
                          type="button"
                          onClick={() => {
                            const cust = customers.find((c) => c.id === ch.customer_id);
                            const msg = buildPixChargeWhatsAppText({
                              company: activeCompany,
                              charge: ch,
                              customerName: cust?.name,
                            });
                            openWhatsAppMessage(cust?.phone, msg);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          title="Enviar cobrança PIX no WhatsApp"
                        >
                          <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                        </button>
                      )}
                      {ch.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => void handleConfirmPayment(ch)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Baixar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal QR Code PIX */}
      <Modal
        open={Boolean(qrModalCharge)}
        onClose={() => setQrModalCharge(null)}
        title="Cobrança PIX Mensal"
        subtitle={qrModalCharge?.description}
        maxWidthClass="max-w-md"
      >
        {qrModalCharge && (
          <div className="space-y-4 text-center">
            <div className="text-2xl font-bold text-slate-900">
              {formatCurrency(qrModalCharge.amount)}
            </div>
            {qrDataUrl && (
              <div className="flex justify-center">
                <img
                  src={qrDataUrl}
                  alt="QR Code PIX"
                  className="h-56 w-56 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs"
                />
              </div>
            )}
            <div className="rounded-xl bg-slate-50 p-3 text-left">
              <div className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                PIX Copia e Cola (Padrão BACEN EMV)
              </div>
              <div className="break-all font-mono text-[11px] text-slate-700">
                {qrModalCharge.brcode_payload}
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(qrModalCharge.brcode_payload);
                  notify('info', 'Código PIX Copia e Cola copiado!');
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Copy className="h-4 w-4" /> Copiar Código
              </button>
              {activeCompany && (
                <button
                  type="button"
                  onClick={() => {
                    const cust = customers.find((c) => c.id === qrModalCharge.customer_id);
                    const msg = buildPixChargeWhatsAppText({
                      company: activeCompany,
                      charge: qrModalCharge,
                      customerName: cust?.name,
                    });
                    openWhatsAppMessage(cust?.phone, msg);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </button>
              )}
              {qrModalCharge.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => void handleConfirmPayment(qrModalCharge)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" /> Confirmar Recebimento
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Novo Plano */}
      <Modal
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title="Novo Plano Mensal"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSavePlan(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Nome do Plano *</label>
            <input
              type="text"
              required
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="Ex: Suporte Mensal Empresas até 15 PCs"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Valor/mês *</label>
              <input
                type="text"
                required
                value={planPrice}
                onChange={(e) => setPlanPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Visitas/mês</label>
              <input
                type="number"
                value={planVisits}
                onChange={(e) => setPlanVisits(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">SLA (horas)</label>
              <input
                type="number"
                value={planSla}
                onChange={(e) => setPlanSla(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Descrição</label>
            <textarea
              rows={2}
              value={planDesc}
              onChange={(e) => setPlanDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPlanModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-semibold text-white"
            >
              Criar Plano
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Nova Assinatura */}
      <Modal
        open={subModalOpen}
        onClose={() => setSubModalOpen(false)}
        title="Vincular Assinatura Mensal PIX"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateSubscription(e)} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Cliente *</label>
            <select
              required
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Selecione um cliente...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Plano *</label>
            <select
              required
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Selecione um plano...</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {formatCurrency(p.monthly_price)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Dia do Vencimento Mensal (1 a 28)
            </label>
            <input
              type="number"
              min={1}
              max={28}
              value={billingDay}
              onChange={(e) => setBillingDay(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setSubModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-violet-600 px-5 py-2 text-sm font-semibold text-white"
            >
              Ativar e Gerar PIX
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
