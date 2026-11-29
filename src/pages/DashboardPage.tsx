import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Package,
  Plus,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { useApp } from '@/context/AppContext';
import { formatCurrency, formatDate } from '@/lib/format';
import { OsStatusBadge } from '@/components/ui/StatusBadge';
import type { FinancialTransaction, PixCharge, Product, ServiceOrder, Subscription } from '@/types/domain';

export const DashboardPage: React.FC = () => {
  const { activeCompany, dataVersion, setRoute, canAccessRoute, canViewFinancials } = useApp();
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [pixCharges, setPixCharges] = useState<PixCharge[]>([]);

  useEffect(() => {
    if (!activeCompany) return;
    let cancelled = false;
    const cid = activeCompany.id;

    Promise.all([
      db.service_orders.where('company_id').equals(cid).toArray(),
      db.products.where('company_id').equals(cid).toArray(),
      db.financial_transactions.where('company_id').equals(cid).toArray(),
      db.subscriptions.where('company_id').equals(cid).toArray(),
      db.pix_charges.where('company_id').equals(cid).toArray(),
    ]).then(([osList, prodList, txList, subList, pixList]) => {
      if (cancelled) return;
      setOrders(osList.sort((a, b) => b.order_number - a.order_number));
      setProducts(prodList);
      setTransactions(txList);
      setSubscriptions(subList);
      setPixCharges(pixList);
    });

    return () => {
      cancelled = true;
    };
  }, [activeCompany, dataVersion]);

  const paidIncome = transactions
    .filter((t) => t.tx_type === 'income' && t.status === 'paid')
    .reduce((acc, t) => acc + t.amount, 0);
  const paidExpense = transactions
    .filter((t) => t.tx_type === 'expense' && t.status === 'paid')
    .reduce((acc, t) => acc + t.amount, 0);
  const openOrders = orders.filter((o) => !['delivered', 'canceled'].includes(o.status));
  const lowStock = products.filter((p) => !p.is_service && p.is_active && p.stock_qty <= p.min_stock_qty);
  const activeMrr = subscriptions
    .filter((s) => s.status === 'active')
    .reduce((acc, s) => acc + s.monthly_price, 0);
  const pendingPix = pixCharges.filter((p) => p.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Painel Operacional</h2>
          <p className="text-sm text-slate-500">
            Resumo em tempo real da assistência técnica, vendas PDV e recorrência.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setRoute('service-orders')}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" /> Nova Ordem de Serviço
          </button>
          {canAccessRoute('pos') && (
            <button
              type="button"
              onClick={() => setRoute('pos')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              <ShoppingCart className="h-4 w-4" /> Abrir PDV
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canViewFinancials ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Receitas Recebidas
              </span>
              <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(paidIncome)}</div>
            <p className="mt-1 text-xs text-slate-500">
              Saldo líquido: <span className="font-semibold text-slate-700">{formatCurrency(paidIncome - paidExpense)}</span>
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                OS Concluídas / Entregues
              </span>
              <span className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold text-slate-900">
              {orders.filter((o) => o.status === 'completed' || o.status === 'delivered').length}
            </div>
            <p className="mt-1 text-xs text-slate-500">Total histórico de atendimentos finalizados</p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              OS em Andamento
            </span>
            <span className="rounded-lg bg-sky-50 p-2 text-sky-600">
              <Wrench className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">{openOrders.length}</div>
          <p className="mt-1 text-xs text-slate-500">
            {orders.filter((o) => o.status === 'waiting_approval').length} aguardando aprovação do cliente
          </p>
        </div>

        {canViewFinancials ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                MRR Assinaturas PIX
              </span>
              <span className="rounded-lg bg-violet-50 p-2 text-violet-600">
                <CreditCard className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold text-slate-900">{formatCurrency(activeMrr)}</div>
            <p className="mt-1 text-xs text-slate-500">
              {pendingPix.length} cobrança(s) PIX pendente(s)
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Catálogo de Produtos
              </span>
              <span className="rounded-lg bg-violet-50 p-2 text-violet-600">
                <Package className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 text-2xl font-bold text-slate-900">{products.length}</div>
            <p className="mt-1 text-xs text-slate-500">Peças e produtos ativos na loja</p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Alertas de Estoque
            </span>
            <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900">{lowStock.length}</div>
          <p className="mt-1 text-xs text-slate-500">
            De {products.length} itens cadastrados no catálogo
          </p>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Recent Service Orders */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">Ordens de Serviço Recentes</h3>
            <button
              type="button"
              onClick={() => setRoute('service-orders')}
              className="text-xs font-semibold text-sky-600 hover:text-sky-700"
            >
              Ver todas
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="pb-2.5 font-semibold">OS</th>
                  <th className="pb-2.5 font-semibold">Cliente / Equipamento</th>
                  <th className="pb-2.5 font-semibold">Status</th>
                  <th className="pb-2.5 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.slice(0, 6).map((os) => (
                  <tr key={os.id} className="hover:bg-slate-50/70">
                    <td className="py-3 font-mono text-xs font-semibold text-slate-700">
                      #{os.order_number}
                    </td>
                    <td className="py-3">
                      <div className="font-medium text-slate-900">{os.customer_name}</div>
                      <div className="text-xs text-slate-500">
                        {os.equipment_type} • {os.brand_model}
                      </div>
                    </td>
                    <td className="py-3">
                      <OsStatusBadge status={os.status} />
                    </td>
                    <td className="py-3 text-right font-semibold text-slate-900">
                      {formatCurrency(os.grand_total)}
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-sm text-slate-500">
                      Nenhuma ordem de serviço cadastrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock & Pending Finance */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                <Package className="h-4 w-4 text-amber-600" /> Reposição de Estoque
              </h3>
              <button
                type="button"
                onClick={() => setRoute('products')}
                className="text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                Gerenciar
              </button>
            </div>
            <div className="space-y-2.5">
              {lowStock.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold text-slate-900">{item.name}</div>
                    <div className="text-slate-500">SKU: {item.sku}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="font-bold text-amber-800">{item.stock_qty}</span>
                    <span className="text-slate-500"> / min {item.min_stock_qty}</span>
                  </div>
                </div>
              ))}
              {lowStock.length === 0 && (
                <p className="text-xs text-slate-500">Todos os produtos estão acima do estoque mínimo.</p>
              )}
            </div>
          </div>

          {canViewFinancials && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 font-semibold text-slate-900">
                  <ArrowDownRight className="h-4 w-4 text-rose-600" /> Próximos Vencimentos
                </h3>
                <button
                  type="button"
                  onClick={() => setRoute('finance')}
                  className="text-xs font-semibold text-sky-600 hover:text-sky-700"
                >
                  Financeiro
                </button>
              </div>
              <div className="space-y-2">
                {transactions
                  .filter((t) => t.status === 'pending')
                  .slice(0, 4)
                  .map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-medium text-slate-900">{tx.description}</div>
                        <div className="text-slate-500">Venc: {formatDate(tx.due_date)}</div>
                      </div>
                      <span
                        className={`shrink-0 font-bold ${
                          tx.tx_type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {tx.tx_type === 'income' ? '+' : '-'} {formatCurrency(tx.amount)}
                      </span>
                    </div>
                  ))}
                {transactions.filter((t) => t.status === 'pending').length === 0 && (
                  <p className="text-xs text-slate-500">Nenhum lançamento pendente no momento.</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
