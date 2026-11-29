import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { db } from '@/db/localDb';
import { useApp } from '@/context/AppContext';
import {
  OS_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  addDaysToDateStr,
  downloadCsv,
  formatCurrency,
  todayDateStr,
} from '@/lib/format';
import type {
  FinancialTransaction,
  Product,
  Sale,
  SaleItem,
  ServiceOrder,
} from '@/types/domain';

export const ReportsPage: React.FC = () => {
  const { activeCompany, dataVersion } = useApp();
  const [startDate, setStartDate] = useState(addDaysToDateStr(todayDateStr(), -30));
  const [endDate, setEndDate] = useState(todayDateStr());

  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.service_orders.where('company_id').equals(cid).toArray(),
      db.sales.where('company_id').equals(cid).toArray(),
      db.sale_items.where('company_id').equals(cid).toArray(),
      db.financial_transactions.where('company_id').equals(cid).toArray(),
      db.products.where('company_id').equals(cid).toArray(),
    ]).then(([osList, saleList, sItems, txList, prodList]) => {
      setOrders(osList);
      setSales(saleList);
      setSaleItems(sItems);
      setTransactions(txList);
      setProducts(prodList);
    });
  }, [activeCompany, dataVersion]);

  const inRange = (isoOrDate: string) => {
    const d = isoOrDate.slice(0, 10);
    return d >= startDate && d <= endDate;
  };

  const filteredTx = useMemo(
    () => transactions.filter((t) => inRange(t.due_date)),
    [transactions, startDate, endDate]
  );
  const filteredSales = useMemo(
    () => sales.filter((s) => s.status !== 'canceled' && inRange(s.sold_at)),
    [sales, startDate, endDate]
  );
  const filteredOs = useMemo(
    () => orders.filter((o) => inRange(o.opened_at)),
    [orders, startDate, endDate]
  );

  const revenueByCategory = useMemo(() => {
    const map = new Map<string, number>();
    filteredTx
      .filter((t) => t.tx_type === 'income' && t.status === 'paid')
      .forEach((t) => {
        map.set(t.category, (map.get(t.category) || 0) + t.amount);
      });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredTx]);

  const revenueByPayment = useMemo(() => {
    const map = new Map<string, number>();
    filteredTx
      .filter((t) => t.tx_type === 'income' && t.status === 'paid')
      .forEach((t) => {
        map.set(t.payment_method, (map.get(t.payment_method) || 0) + t.amount);
      });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredTx]);

  const osStatusBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    filteredOs.forEach((o) => {
      const prev = map.get(o.status) || { count: 0, total: 0 };
      map.set(o.status, { count: prev.count + 1, total: prev.total + o.grand_total });
    });
    return Array.from(map.entries());
  }, [filteredOs]);

  const topProducts = useMemo(() => {
    const validSaleIds = new Set(filteredSales.map((s) => s.id));
    const map = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();
    saleItems
      .filter((si) => validSaleIds.has(si.sale_id))
      .forEach((si) => {
        const prev = map.get(si.product_name) || {
          name: si.product_name,
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        const profit = si.total_price - si.cost_price * si.quantity;
        map.set(si.product_name, {
          name: si.product_name,
          qty: prev.qty + si.quantity,
          revenue: prev.revenue + si.total_price,
          profit: prev.profit + profit,
        });
      });
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredSales, saleItems]);

  const totalIncome = filteredTx
    .filter((t) => t.tx_type === 'income' && t.status === 'paid')
    .reduce((s, t) => s + t.amount, 0);
  const totalExpense = filteredTx
    .filter((t) => t.tx_type === 'expense' && t.status === 'paid')
    .reduce((s, t) => s + t.amount, 0);

  const exportFinancialCsv = () => {
    downloadCsv(
      `relatorio-financeiro-${startDate}-${endDate}.csv`,
      ['Data', 'Tipo', 'Categoria', 'Descrição', 'Forma', 'Status', 'Valor'],
      filteredTx.map((t) => [
        t.due_date,
        t.tx_type === 'income' ? 'Receita' : 'Despesa',
        t.category,
        t.description,
        PAYMENT_METHOD_LABELS[t.payment_method] || t.payment_method,
        t.status,
        t.amount.toFixed(2),
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs no-print">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">De:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Até:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={exportFinancialCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" /> Imprimir Relatório
          </button>
        </div>
      </div>

      {/* DRE Resumo */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-slate-500">Receitas no Período</div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">
            {formatCurrency(totalIncome)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-slate-500">Despesas no Período</div>
          <div className="mt-2 text-2xl font-bold text-rose-700">
            {formatCurrency(totalExpense)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-semibold uppercase text-slate-500">Resultado Líquido</div>
          <div
            className={`mt-2 text-2xl font-bold ${
              totalIncome - totalExpense >= 0 ? 'text-slate-900' : 'text-rose-700'
            }`}
          >
            {formatCurrency(totalIncome - totalExpense)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Receita por Origem */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
            <BarChart3 className="h-4 w-4 text-sky-600" /> Receitas por Origem / Categoria
          </h3>
          <div className="space-y-3">
            {revenueByCategory.map(([cat, val]) => {
              const pct = totalIncome > 0 ? (val / totalIncome) * 100 : 0;
              return (
                <div key={cat}>
                  <div className="flex justify-between text-xs font-medium">
                    <span>{cat}</span>
                    <span>
                      {formatCurrency(val)} ({pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-sky-600" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {revenueByCategory.length === 0 && (
              <p className="text-xs text-slate-500">Sem receitas pagas neste período.</p>
            )}
          </div>
        </div>

        {/* Formas de Pagamento */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 font-semibold text-slate-900">Recebimentos por Forma de Pagamento</h3>
          <div className="space-y-2.5 text-sm">
            {revenueByPayment.map(([method, val]) => (
              <div
                key={method}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5"
              >
                <span className="font-medium text-slate-700">
                  {PAYMENT_METHOD_LABELS[method] || method}
                </span>
                <span className="font-bold text-slate-900">{formatCurrency(val)}</span>
              </div>
            ))}
            {revenueByPayment.length === 0 && (
              <p className="text-xs text-slate-500">Sem dados neste período.</p>
            )}
          </div>
        </div>

        {/* Ranking de Produtos */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 font-semibold text-slate-900">Produtos Mais Vendidos (PDV)</h3>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">Produto</th>
                <th className="py-2 text-center">Qtd</th>
                <th className="py-2 text-right">Faturamento</th>
                <th className="py-2 text-right">Lucro Bruto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topProducts.map((item) => (
                <tr key={item.name}>
                  <td className="py-2 font-medium text-slate-800">{item.name}</td>
                  <td className="py-2 text-center">{item.qty}</td>
                  <td className="py-2 text-right font-semibold">{formatCurrency(item.revenue)}</td>
                  <td className="py-2 text-right font-semibold text-emerald-700">
                    {formatCurrency(item.profit)}
                  </td>
                </tr>
              ))}
              {topProducts.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-slate-500">
                    Nenhuma venda no período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* OS por Status + Valor de Estoque */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 font-semibold text-slate-900">Ordens de Serviço no Período</h3>
          <div className="space-y-2 text-xs">
            {osStatusBreakdown.map(([st, info]) => (
              <div
                key={st}
                className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2"
              >
                <span className="font-medium text-slate-700">
                  {OS_STATUS_LABELS[st] || st} ({info.count})
                </span>
                <span className="font-bold text-slate-900">{formatCurrency(info.total)}</span>
              </div>
            ))}
            {osStatusBreakdown.length === 0 && (
              <p className="text-xs text-slate-500">Nenhuma OS aberta neste período.</p>
            )}
          </div>
          <div className="mt-4 border-t border-slate-200 pt-3 text-xs text-slate-600">
            Valor potencial de venda do estoque atual:{' '}
            <strong className="text-slate-900">
              {formatCurrency(
                products.reduce((s, p) => s + (p.is_service ? 0 : p.sale_price * p.stock_qty), 0)
              )}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};
