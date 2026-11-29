import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Lock,
  Plus,
  Unlock,
} from 'lucide-react';
import { db } from '@/db/localDb';
import {
  closeCashRegister,
  openCashRegister,
  saveFinancialTransaction,
} from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import {
  PAYMENT_METHOD_LABELS,
  formatCurrency,
  formatDate,
  formatDateTime,
  todayDateStr,
} from '@/lib/format';
import { Modal } from '@/components/ui/Modal';
import type { CashRegister, FinancialTransaction, PaymentMethod } from '@/types/domain';

export const FinancePage: React.FC = () => {
  const { activeCompany, dataVersion, reloadData, notify } = useApp();
  const [transactions, setTransactions] = useState<FinancialTransaction[]>([]);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [category, setCategory] = useState('Despesas Fixas');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [status, setStatus] = useState<'paid' | 'pending'>('paid');
  const [dueDate, setDueDate] = useState(todayDateStr());

  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [operatorName, setOperatorName] = useState('Operador Principal');
  const [cashAmount, setCashAmount] = useState('300');
  const [cashNotes, setCashNotes] = useState('');

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.financial_transactions.where('company_id').equals(cid).toArray(),
      db.cash_registers.where('company_id').equals(cid).toArray(),
    ]).then(([txList, regList]) => {
      setTransactions(txList.sort((a, b) => b.due_date.localeCompare(a.due_date)));
      setRegisters(regList.sort((a, b) => b.opened_at.localeCompare(a.opened_at)));
    });
  }, [activeCompany, dataVersion]);

  const openRegister = registers.find((r) => r.status === 'open') || null;

  const registerInflows = useMemo(() => {
    if (!openRegister) return 0;
    return transactions
      .filter(
        (t) =>
          t.cash_register_id === openRegister.id &&
          t.status === 'paid' &&
          t.tx_type === 'income'
      )
      .reduce((s, t) => s + t.amount, 0);
  }, [openRegister, transactions]);

  const registerOutflows = useMemo(() => {
    if (!openRegister) return 0;
    return transactions
      .filter(
        (t) =>
          t.cash_register_id === openRegister.id &&
          t.status === 'paid' &&
          t.tx_type === 'expense'
      )
      .reduce((s, t) => s + t.amount, 0);
  }, [openRegister, transactions]);

  const expectedRegisterBalance =
    (openRegister?.opening_balance || 0) + registerInflows - registerOutflows;

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.tx_type !== typeFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      return true;
    });
  }, [transactions, typeFilter, statusFilter]);

  const totals = useMemo(() => {
    const paidIn = transactions
      .filter((t) => t.tx_type === 'income' && t.status === 'paid')
      .reduce((s, t) => s + t.amount, 0);
    const paidOut = transactions
      .filter((t) => t.tx_type === 'expense' && t.status === 'paid')
      .reduce((s, t) => s + t.amount, 0);
    const toReceive = transactions
      .filter((t) => t.tx_type === 'income' && t.status === 'pending')
      .reduce((s, t) => s + t.amount, 0);
    const toPay = transactions
      .filter((t) => t.tx_type === 'expense' && t.status === 'pending')
      .reduce((s, t) => s + t.amount, 0);
    return { paidIn, paidOut, balance: paidIn - paidOut, toReceive, toPay };
  }, [transactions]);

  const handleCreateTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    const num = Number(amount.replace(',', '.')) || 0;
    if (!description.trim() || num <= 0) {
      notify('error', 'Informe descrição e valor válido.');
      return;
    }

    await saveFinancialTransaction(activeCompany.id, {
      cash_register_id: status === 'paid' && openRegister ? openRegister.id : null,
      tx_type: txType,
      category,
      description: description.trim(),
      amount: num,
      payment_method: paymentMethod,
      status,
      due_date: dueDate,
      reference_type: 'manual',
    });

    await reloadData();
    setTxModalOpen(false);
    setDescription('');
    setAmount('');
    notify('success', 'Lançamento financeiro registrado.');
  };

  const handleTogglePaid = async (tx: FinancialTransaction) => {
    if (!activeCompany) return;
    await saveFinancialTransaction(activeCompany.id, {
      ...tx,
      status: 'paid',
      cash_register_id: tx.cash_register_id || openRegister?.id || null,
      paid_at: new Date().toISOString(),
    });
    await reloadData();
    notify('success', 'Baixa efetuada com sucesso.');
  };

  const handleCashAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    const val = Number(cashAmount.replace(',', '.')) || 0;
    if (openRegister) {
      await closeCashRegister(
        activeCompany.id,
        openRegister.id,
        val,
        expectedRegisterBalance,
        cashNotes
      );
      notify('success', 'Caixa fechado com sucesso.');
    } else {
      await openCashRegister(activeCompany.id, operatorName, val, cashNotes);
      notify('success', 'Caixa aberto com sucesso.');
    }
    await reloadData();
    setCashModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Caixa Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            {openRegister ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <Unlock className="h-3.5 w-3.5" /> Caixa Aberto
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                <Lock className="h-3.5 w-3.5" /> Caixa Fechado
              </span>
            )}
            {openRegister && (
              <span className="text-xs text-slate-500">
                Operador: <strong>{openRegister.operator_name}</strong> • Abertura:{' '}
                {formatDateTime(openRegister.opened_at)}
              </span>
            )}
          </div>
          {openRegister ? (
            <div className="mt-2 flex flex-wrap gap-4 text-sm text-slate-600">
              <span>
                Fundo Inicial: <strong>{formatCurrency(openRegister.opening_balance)}</strong>
              </span>
              <span>
                Entradas no Turno:{' '}
                <strong className="text-emerald-700">{formatCurrency(registerInflows)}</strong>
              </span>
              <span>
                Saídas no Turno:{' '}
                <strong className="text-rose-700">{formatCurrency(registerOutflows)}</strong>
              </span>
              <span>
                Saldo Esperado:{' '}
                <strong className="text-slate-900">{formatCurrency(expectedRegisterBalance)}</strong>
              </span>
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">
              Abra o caixa para vincular automaticamente as vendas do PDV e recebimentos de OS ao turno.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setCashAmount(openRegister ? String(expectedRegisterBalance) : '300');
              setCashNotes('');
              setCashModalOpen(true);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold text-white ${
              openRegister ? 'bg-slate-900 hover:bg-slate-800' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {openRegister ? 'Fechar Caixa' : 'Abrir Caixa'}
          </button>
          <button
            type="button"
            onClick={() => setTxModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" /> Novo Lançamento
          </button>
        </div>
      </div>

      {/* KPIs Financeiros */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">Entradas Realizadas</div>
          <div className="mt-2 text-xl font-bold text-emerald-700">
            {formatCurrency(totals.paidIn)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">Saídas Pagas</div>
          <div className="mt-2 text-xl font-bold text-rose-700">
            {formatCurrency(totals.paidOut)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">Saldo em Caixa</div>
          <div className="mt-2 text-xl font-bold text-slate-900">
            {formatCurrency(totals.balance)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">A Receber / A Pagar</div>
          <div className="mt-2 text-sm font-semibold text-slate-700">
            Receber: <span className="text-emerald-700">{formatCurrency(totals.toReceive)}</span>
            <br />
            Pagar: <span className="text-rose-700">{formatCurrency(totals.toPay)}</span>
          </div>
        </div>
      </div>

      {/* Filtros & Tabela */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-semibold text-slate-900">Fluxo de Caixa e Lançamentos</h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | 'income' | 'expense')}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium"
            >
              <option value="all">Todas movimentações</option>
              <option value="income">Apenas Entradas</option>
              <option value="expense">Apenas Saídas</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'pending')}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium"
            >
              <option value="all">Todos status</option>
              <option value="paid">Liquidados</option>
              <option value="pending">Pendentes</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2.5">Vencimento</th>
                <th className="py-2.5">Descrição</th>
                <th className="py-2.5">Categoria</th>
                <th className="py-2.5">Forma</th>
                <th className="py-2.5">Status</th>
                <th className="py-2.5 text-right">Valor</th>
                <th className="py-2.5 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/70">
                  <td className="py-3 text-xs text-slate-500">{formatDate(tx.due_date)}</td>
                  <td className="py-3">
                    <div className="flex items-center gap-2 font-medium text-slate-900">
                      {tx.tx_type === 'income' ? (
                        <ArrowUpCircle className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <ArrowDownCircle className="h-4 w-4 text-rose-600" />
                      )}
                      <span>{tx.description}</span>
                    </div>
                  </td>
                  <td className="py-3 text-xs text-slate-600">{tx.category}</td>
                  <td className="py-3 text-xs text-slate-600">
                    {PAYMENT_METHOD_LABELS[tx.payment_method] || tx.payment_method}
                  </td>
                  <td className="py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        tx.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {tx.status === 'paid' ? 'Liquidado' : 'Pendente'}
                    </span>
                  </td>
                  <td
                    className={`py-3 text-right font-bold ${
                      tx.tx_type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {tx.tx_type === 'income' ? '+' : '-'} {formatCurrency(tx.amount)}
                  </td>
                  <td className="py-3 text-right">
                    {tx.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePaid(tx)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Dar Baixa
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Lançamento */}
      <Modal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        title="Novo Lançamento Financeiro"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleCreateTx(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTxType('income');
                setCategory('Outras Receitas');
              }}
              className={`rounded-xl border py-2 text-sm font-semibold ${
                txType === 'income'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              Receita (+)
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType('expense');
                setCategory('Despesas Fixas');
              }}
              className={`rounded-xl border py-2 text-sm font-semibold ${
                txType === 'expense'
                  ? 'border-rose-600 bg-rose-50 text-rose-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              Despesa (-)
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Descrição *</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Aluguel da loja / Compra de ferramentas"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Categoria</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Valor (R$) *</label>
              <input
                type="text"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Forma</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="pix">PIX</option>
                <option value="cash">Dinheiro</option>
                <option value="credit_card">Cartão Crédito</option>
                <option value="debit_card">Cartão Débito</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'paid' | 'pending')}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="paid">Pago / Recebido</option>
                <option value="pending">Pendente (Agendado)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Vencimento</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTxModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white"
            >
              Salvar Lançamento
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Abrir/Fechar Caixa */}
      <Modal
        open={cashModalOpen}
        onClose={() => setCashModalOpen(false)}
        title={openRegister ? 'Fechar Caixa do Turno' : 'Abrir Caixa do Turno'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCashAction(e)} className="space-y-4">
          {!openRegister && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Operador Responsável
              </label>
              <input
                type="text"
                required
                value={operatorName}
                onChange={(e) => setOperatorName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          )}
          {openRegister && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              Saldo esperado calculado:{' '}
              <strong className="text-slate-900">{formatCurrency(expectedRegisterBalance)}</strong>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              {openRegister ? 'Saldo Conferido no Fechamento (R$)' : 'Fundo de Troco Inicial (R$)'}
            </label>
            <input
              type="text"
              required
              value={cashAmount}
              onChange={(e) => setCashAmount(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Observações</label>
            <input
              type="text"
              value={cashNotes}
              onChange={(e) => setCashNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCashModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              {openRegister ? 'Confirmar Fechamento' : 'Abrir Caixa'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
