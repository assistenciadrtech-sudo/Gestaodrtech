import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { cancelPosSale, finalizePosSale, type CheckoutCartItem } from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import {
  PAYMENT_METHOD_LABELS,
  formatCurrency,
  formatDateTime,
  roundMoney,
} from '@/lib/format';
import { buildPixBrCode, generatePixQrDataUrl } from '@/lib/pix';
import { buildSaleWhatsAppText, openWhatsAppMessage } from '@/lib/whatsapp';
import { CameraScannerModal } from '@/components/ui/CameraScannerModal';
import { Modal } from '@/components/ui/Modal';
import type { Customer, PaymentMethod, Product, Sale, SaleItem } from '@/types/domain';

export const PosPage: React.FC = () => {
  const {
    activeCompany,
    dataVersion,
    reloadData,
    notify,
    queuedPosProductId,
    consumeQueuedPosProduct,
  } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [recentSales, setRecentSales] = useState<Sale[]>([]);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<CheckoutCartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [discountTotal, setDiscountTotal] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [amountPaidStr, setAmountPaidStr] = useState('');
  const [pixQrImg, setPixQrImg] = useState<string>('');
  const [pixPayload, setPixPayload] = useState<string>('');

  const [receiptData, setReceiptData] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.products.where('company_id').equals(cid).toArray(),
      db.customers.where('company_id').equals(cid).toArray(),
      db.sales.where('company_id').equals(cid).toArray(),
    ]).then(([prodList, custList, salesList]) => {
      setProducts(prodList.filter((p) => p.is_active).sort((a, b) => a.name.localeCompare(b.name)));
      setCustomers(custList.sort((a, b) => a.name.localeCompare(b.name)));
      setRecentSales(salesList.sort((a, b) => b.sale_number - a.sale_number));
    });
  }, [activeCompany, dataVersion]);

  useEffect(() => {
    if (!queuedPosProductId || products.length === 0) return;
    const found = products.find((p) => p.id === queuedPosProductId);
    if (found) {
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.product.id === found.id);
        if (idx >= 0) {
          return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
        }
        return [...prev, { product: found, quantity: 1, unitPrice: found.sale_price }];
      });
      notify('success', `${found.name} adicionado ao cupom.`);
      consumeQueuedPosProduct();
    }
  }, [queuedPosProductId, products, consumeQueuedPosProduct, notify]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, query]);

  const subtotal = roundMoney(cart.reduce((s, item) => s + item.quantity * item.unitPrice, 0));
  const cleanDiscount = roundMoney(Math.max(0, Math.min(discountTotal, subtotal)));
  const grandTotal = roundMoney(Math.max(0, subtotal - cleanDiscount));
  const amountPaid = Number(amountPaidStr.replace(',', '.')) || grandTotal;
  const changeAmount = paymentMethod === 'cash' ? roundMoney(Math.max(0, amountPaid - grandTotal)) : 0;

  useEffect(() => {
    if (paymentMethod !== 'pix' || grandTotal <= 0 || !activeCompany) {
      setPixQrImg('');
      setPixPayload('');
      return;
    }
    const pixKey = activeCompany.pix_key || activeCompany.document?.replace(/\D/g, '') || '12345678000190';
    const payload = buildPixBrCode({
      pixKey,
      merchantName: activeCompany.pix_merchant_name || activeCompany.name,
      merchantCity: activeCompany.pix_merchant_city || activeCompany.city || 'SAO PAULO',
      amount: grandTotal,
      txid: `PDV${Date.now().toString().slice(-6)}`,
      description: 'Venda PDV',
    });
    setPixPayload(payload);
    void generatePixQrDataUrl(payload).then(setPixQrImg);
  }, [paymentMethod, grandTotal, activeCompany]);

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { product, quantity: 1, unitPrice: product.sale_price }];
    });
  };

  const processScannedCode = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return false;
    const exact = products.find(
      (p) => (p.barcode || '').toLowerCase() === q || p.sku.toLowerCase() === q
    );
    if (exact) {
      addToCart(exact);
      setQuery('');
      notify('success', `Bipado: ${exact.name}`);
      return true;
    }
    if (filteredProducts.length === 1) {
      addToCart(filteredProducts[0]);
      setQuery('');
      return true;
    }
    notify('error', `Nenhum produto encontrado para o código "${rawCode}".`);
    return false;
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    processScannedCode(query);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product.id === productId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const handleCheckout = async () => {
    if (!activeCompany || cart.length === 0) return;
    if (paymentMethod === 'cash' && amountPaid < grandTotal) {
      notify('error', 'O valor pago em dinheiro é menor que o total da venda.');
      return;
    }

    const customer = customers.find((c) => c.id === selectedCustomerId) || null;
    const result = await finalizePosSale({
      companyId: activeCompany.id,
      customer,
      items: cart,
      discountTotal: cleanDiscount,
      paymentMethod,
      amountPaid: paymentMethod === 'cash' ? amountPaid : grandTotal,
    });

    await reloadData();
    setCart([]);
    setDiscountTotal(0);
    setAmountPaidStr('');
    setSelectedCustomerId('');
    setReceiptData(result);
    notify('success', `Venda #${result.sale.sale_number} finalizada com sucesso!`);
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12 no-print">
        {/* Catálogo de Produtos */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="Buscar produto ou bipar leitor USB / QR + Enter..."
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 pr-4 pl-10 text-sm shadow-2xs focus:border-sky-500 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
              title="Ler código de barras ou QR Code pela câmera"
            >
              <ScanBarcode className="h-4 w-4 text-sky-600" />
              <span className="hidden sm:inline">Câmera / QR</span>
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map((product) => (
              <button
                key={product.id}
                type="button"
                onClick={() => addToCart(product)}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-sky-400 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase text-slate-400">
                    <span>{product.sku}</span>
                    <span
                      className={
                        product.stock_qty <= product.min_stock_qty
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }
                    >
                      Est: {product.stock_qty}
                    </span>
                  </div>
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="mt-2 h-24 w-full rounded-xl border border-slate-100 object-cover"
                    />
                  )}
                  <div className="mt-1.5 line-clamp-2 text-sm font-semibold text-slate-900">
                    {product.name}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{product.category}</div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                  <span className="text-base font-bold text-sky-700">
                    {formatCurrency(product.sale_price)}
                  </span>
                  <span className="rounded-lg bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700">
                    + Adicionar
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Carrinho e Checkout */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5">
          <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <ShoppingCart className="h-5 w-5 text-sky-600" /> Cupom de Venda
            </h3>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-rose-600 hover:underline"
              >
                Limpar carrinho
              </button>
            )}
          </div>

          <div className="mb-3">
            <label className="mb-1 block text-xs font-semibold text-slate-600">Cliente</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="">Consumidor Final (Balcão)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.document ? `(${c.document})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto py-2">
            {cart.map((item) => (
              <div
                key={item.product.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900">
                    {item.product.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {formatCurrency(item.unitPrice)} / {item.product.unit}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, -1)}
                    className="rounded-lg border border-slate-200 bg-white p-1 hover:bg-slate-100"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-7 text-center text-sm font-semibold">{item.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateCartQty(item.product.id, 1)}
                    className="rounded-lg border border-slate-200 bg-white p-1 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="w-20 text-right text-sm font-bold text-slate-900">
                  {formatCurrency(item.quantity * item.unitPrice)}
                </div>
                <button
                  type="button"
                  onClick={() => updateCartQty(item.product.id, -item.quantity)}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {cart.length === 0 && (
              <div className="py-10 text-center text-sm text-slate-400">
                Selecione produtos à esquerda para iniciar a venda.
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-sm text-slate-600">
              <span>Desconto (R$)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountTotal}
                onChange={(e) => setDiscountTotal(Number(e.target.value) || 0)}
                className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm"
              />
            </div>
            <div className="flex items-center justify-between text-lg font-bold text-slate-900">
              <span>Total</span>
              <span>{formatCurrency(grandTotal)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {(
                [
                  ['pix', 'PIX Instantâneo'],
                  ['cash', 'Dinheiro'],
                  ['credit_card', 'Cartão Crédito'],
                  ['debit_card', 'Cartão Débito'],
                ] as const
              ).map(([method, label]) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    paymentMethod === method
                      ? 'border-sky-600 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {paymentMethod === 'cash' && (
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm">
                <div>
                  <label className="block text-xs text-slate-500">Valor Recebido (R$)</label>
                  <input
                    type="text"
                    value={amountPaidStr}
                    onChange={(e) => setAmountPaidStr(e.target.value)}
                    placeholder={grandTotal.toFixed(2)}
                    className="mt-1 w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-sm font-semibold"
                  />
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Troco</div>
                  <div className="text-base font-bold text-emerald-700">
                    {formatCurrency(changeAmount)}
                  </div>
                </div>
              </div>
            )}

            {paymentMethod === 'pix' && pixQrImg && (
              <div className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
                <img src={pixQrImg} alt="QR Code PIX" className="h-20 w-20 rounded-lg bg-white p-1" />
                <div className="min-w-0 flex-1 text-xs">
                  <div className="flex items-center gap-1 font-semibold text-sky-900">
                    <QrCode className="h-3.5 w-3.5" /> QR Code PIX Gerado Offline
                  </div>
                  <p className="mt-1 truncate text-slate-600">{pixPayload}</p>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(pixPayload);
                      notify('info', 'Código PIX Copia e Cola copiado!');
                    }}
                    className="mt-1.5 font-semibold text-sky-700 hover:underline"
                  >
                    Copiar PIX Copia e Cola
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => void handleCheckout()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-5 w-5" /> Finalizar Venda ({formatCurrency(grandTotal)})
            </button>
          </div>
        </div>
      </div>

      {/* Últimas Vendas */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs no-print">
        <h3 className="mb-3 font-semibold text-slate-900">Vendas Realizadas</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-2">Venda</th>
                <th className="py-2">Data/Hora</th>
                <th className="py-2">Cliente</th>
                <th className="py-2">Pagamento</th>
                <th className="py-2">Status</th>
                <th className="py-2 text-right">Total</th>
                <th className="py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentSales.slice(0, 10).map((s) => (
                <tr key={s.id} className={s.status === 'canceled' ? 'opacity-60' : ''}>
                  <td className="py-2.5 font-mono text-xs font-bold">#{s.sale_number}</td>
                  <td className="py-2.5 text-xs text-slate-500">{formatDateTime(s.sold_at)}</td>
                  <td className="py-2.5 font-medium text-slate-800">{s.customer_name}</td>
                  <td className="py-2.5 text-xs text-slate-600">
                    {PAYMENT_METHOD_LABELS[s.payment_method] || s.payment_method}
                  </td>
                  <td className="py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        s.status === 'canceled'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {s.status === 'canceled' ? 'Cancelada' : 'Concluída'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right font-bold text-slate-900">
                    {formatCurrency(s.grand_total)}
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const items = await db.sale_items.where('sale_id').equals(s.id).toArray();
                          setReceiptData({ sale: s, items });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="h-3.5 w-3.5" /> Cupom
                      </button>
                      {s.status !== 'canceled' && (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!activeCompany) return;
                            await cancelPosSale(activeCompany.id, s.id);
                            await reloadData();
                            notify('info', `Venda #${s.sale_number} cancelada e estoque estornado.`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                          title="Cancelar venda e estornar estoque/financeiro"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Estornar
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

      {/* Modal Cupom */}
      <Modal
        open={Boolean(receiptData)}
        onClose={() => setReceiptData(null)}
        title={`Comprovante de Venda #${receiptData?.sale.sale_number || ''}`}
        maxWidthClass="max-w-md"
      >
        {receiptData && (
          <div className="space-y-4 text-sm">
            <div className="border-b border-dashed border-slate-300 pb-3 text-center">
              <div className="font-bold text-slate-900">{activeCompany?.name}</div>
              <div className="text-xs text-slate-500">
                {activeCompany?.document} • {activeCompany?.phone}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Venda #{receiptData.sale.sale_number} • {formatDateTime(receiptData.sale.sold_at)}
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              {receiptData.items.map((it) => (
                <div key={it.id} className="flex justify-between">
                  <span>
                    {it.quantity}x {it.product_name}
                  </span>
                  <span className="font-semibold">{formatCurrency(it.total_price)}</span>
                </div>
              ))}
            </div>
            <div className="space-y-1 border-t border-dashed border-slate-300 pt-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(receiptData.sale.subtotal)}</span>
              </div>
              {receiptData.sale.discount_total > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Desconto</span>
                  <span>- {formatCurrency(receiptData.sale.discount_total)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(receiptData.sale.grand_total)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Pagamento</span>
                <span>{PAYMENT_METHOD_LABELS[receiptData.sale.payment_method]}</span>
              </div>
              {receiptData.sale.change_amount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Troco</span>
                  <span>{formatCurrency(receiptData.sale.change_amount)}</span>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              {activeCompany && (
                <button
                  type="button"
                  onClick={() => {
                    const cust = customers.find((c) => c.id === receiptData.sale.customer_id);
                    const msg = buildSaleWhatsAppText({
                      company: activeCompany,
                      sale: receiptData.sale,
                      items: receiptData.items,
                    });
                    openWhatsAppMessage(cust?.phone, msg);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                <Printer className="h-4 w-4" /> Imprimir
              </button>
            </div>
          </div>
        )}
      </Modal>

      <CameraScannerModal
        open={scannerOpen}
        mode="barcode"
        title="Bipar Produto (Código de Barras / QR)"
        onClose={() => setScannerOpen(false)}
        onDetectBarcode={(code) => {
          processScannedCode(code);
        }}
      />
    </div>
  );
};
