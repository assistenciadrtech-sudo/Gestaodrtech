import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Camera,
  ImagePlus,
  Package,
  Plus,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { adjustProductStock, saveProduct } from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { compressImageFileToDataUrl } from '@/lib/media';
import { CameraScannerModal } from '@/components/ui/CameraScannerModal';
import { Modal } from '@/components/ui/Modal';
import type { Product, StockMovement, StockMovementType, Supplier } from '@/types/domain';

export const ProductsPage: React.FC = () => {
  const { activeCompany, dataVersion, reloadData, notify, canAccessRoute, sendProductToPos } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Hardware');
  const [brand, setBrand] = useState('');
  const [unit, setUnit] = useState('UN');
  const [supplierId, setSupplierId] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [stockQty, setStockQty] = useState('0');
  const [minStockQty, setMinStockQty] = useState('2');
  const [location, setLocation] = useState('');
  const [ncm, setNcm] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isService, setIsService] = useState(false);

  const [cameraModal, setCameraModal] = useState<'photo' | 'barcode' | 'search_barcode' | null>(null);

  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [movType, setMovType] = useState<StockMovementType>('in');
  const [movQty, setMovQty] = useState('1');
  const [movReason, setMovReason] = useState('');

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.products.where('company_id').equals(cid).toArray(),
      db.suppliers.where('company_id').equals(cid).toArray(),
      db.stock_movements.where('company_id').equals(cid).toArray(),
    ]).then(([prodList, supList, movList]) => {
      setProducts(prodList.sort((a, b) => a.name.localeCompare(b.name)));
      setSuppliers(supList.sort((a, b) => a.name.localeCompare(b.name)));
      setMovements(movList.sort((a, b) => b.created_at.localeCompare(a.created_at)));
    });
  }, [activeCompany, dataVersion]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyLowStock && (p.is_service || p.stock_qty > p.min_stock_qty)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyLowStock]);

  const openNew = () => {
    setEditing(null);
    setSku(`PRD-${Math.floor(1000 + Math.random() * 9000)}`);
    setBarcode('');
    setName('');
    setCategory('Hardware');
    setBrand('');
    setUnit('UN');
    setSupplierId('');
    setCostPrice('');
    setSalePrice('');
    setStockQty('0');
    setMinStockQty('2');
    setLocation('');
    setNcm('');
    setImageUrl('');
    setIsService(false);
    setEditModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setSku(p.sku);
    setBarcode(p.barcode || '');
    setName(p.name);
    setCategory(p.category);
    setBrand(p.brand || '');
    setUnit(p.unit);
    setSupplierId(p.supplier_id || '');
    setCostPrice(String(p.cost_price));
    setSalePrice(String(p.sale_price));
    setStockQty(String(p.stock_qty));
    setMinStockQty(String(p.min_stock_qty));
    setLocation(p.location || '');
    setNcm(p.ncm || '');
    setImageUrl(p.image_url || '');
    setIsService(p.is_service);
    setEditModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    if (!sku.trim() || !name.trim()) {
      notify('error', 'Informe SKU e nome do produto.');
      return;
    }
    await saveProduct(activeCompany.id, {
      id: editing?.id,
      sku: sku.trim(),
      barcode: barcode.trim(),
      name: name.trim(),
      category: category.trim() || 'Geral',
      brand: brand.trim(),
      unit: unit.trim() || 'UN',
      supplier_id: supplierId || null,
      cost_price: Number(costPrice.replace(',', '.')) || 0,
      sale_price: Number(salePrice.replace(',', '.')) || 0,
      stock_qty: Number(stockQty.replace(',', '.')) || 0,
      min_stock_qty: Number(minStockQty.replace(',', '.')) || 0,
      location: location.trim(),
      ncm: ncm.trim(),
      image_url: imageUrl,
      is_service: isService,
    });
    await reloadData();
    setEditModalOpen(false);
    notify('success', 'Produto salvo no catálogo.');
  };

  const handleStockMove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany || !stockModalProduct) return;
    const qty = Number(movQty.replace(',', '.')) || 0;
    if (qty < 0) return;

    await adjustProductStock({
      companyId: activeCompany.id,
      productId: stockModalProduct.id,
      movementType: movType,
      quantityDelta: movType === 'out' ? -qty : qty,
      targetQty: movType === 'adjustment' ? qty : undefined,
      reason: movReason.trim() || 'Movimentação de estoque',
    });

    await reloadData();
    setStockModalProduct(null);
    setMovReason('');
    notify('success', 'Estoque atualizado com sucesso.');
  };

  const totalInventoryCost = products
    .filter((p) => !p.is_service)
    .reduce((sum, p) => sum + p.cost_price * p.stock_qty, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="flex min-w-[260px] flex-1 gap-2 sm:max-w-sm">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar nome, SKU, código de barras / QR..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setCameraModal('search_barcode')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              title="Ler código de barras ou QR pela câmera"
            >
              <ScanBarcode className="h-4 w-4 text-sky-600" />
            </button>
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={onlyLowStock}
              onChange={(e) => setOnlyLowStock(e.target.checked)}
              className="rounded border-slate-300 text-amber-600"
            />
            Apenas estoque baixo
          </label>
          <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
            Capital em estoque (custo): <strong>{formatCurrency(totalInventoryCost)}</strong>
          </div>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
        >
          <Plus className="h-4 w-4" /> Novo Produto
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">SKU / EAN</th>
                <th className="px-4 py-3">Produto</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3 text-right">Custo</th>
                <th className="px-4 py-3 text-right">Venda</th>
                <th className="px-4 py-3 text-center">Estoque</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const isLow = !p.is_service && p.stock_qty <= p.min_stock_qty;
                const margin =
                  p.cost_price > 0 ? ((p.sale_price - p.cost_price) / p.cost_price) * 100 : 0;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      <div className="font-bold text-slate-800">{p.sku}</div>
                      <div className="text-[11px]">{p.barcode || '-'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-slate-900">{p.name}</div>
                          <div className="text-xs text-slate-500">
                            {p.brand ? `${p.brand} • ` : ''}
                            {p.location || 'Sem localização'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.category}</td>
                    <td className="px-4 py-3 text-right text-slate-600">
                      {formatCurrency(p.cost_price)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-bold text-slate-900">{formatCurrency(p.sale_price)}</div>
                      {p.cost_price > 0 && (
                        <div className="text-[11px] text-emerald-600">+{margin.toFixed(0)}%</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {p.is_service ? (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-600">
                          Serviço
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                            isLow
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {isLow && <AlertTriangle className="h-3 w-3" />}
                          {p.stock_qty} {p.unit}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {canAccessRoute('pos') && (
                          <button
                            type="button"
                            onClick={() => sendProductToPos(p.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                            title="Adicionar este produto para venda no PDV"
                          >
                            <ShoppingCart className="h-3.5 w-3.5" /> Vender
                          </button>
                        )}
                        {!p.is_service && (
                          <button
                            type="button"
                            onClick={() => {
                              setStockModalProduct(p);
                              setMovType('in');
                              setMovQty('1');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <ArrowDownUp className="h-3.5 w-3.5" /> Estoque
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          Editar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Últimas Movimentações */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <Package className="h-4 w-4 text-sky-600" /> Histórico Recente de Movimentações
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">Data/Hora</th>
                <th className="py-2">Produto</th>
                <th className="py-2">Tipo</th>
                <th className="py-2 text-center">Anterior → Novo</th>
                <th className="py-2">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {movements.slice(0, 10).map((m) => {
                const prod = products.find((p) => p.id === m.product_id);
                return (
                  <tr key={m.id}>
                    <td className="py-2 text-slate-500">{formatDateTime(m.created_at)}</td>
                    <td className="py-2 font-medium text-slate-800">
                      {prod?.name || m.product_id}
                    </td>
                    <td className="py-2 uppercase font-semibold text-slate-600">
                      {m.movement_type}
                    </td>
                    <td className="py-2 text-center font-mono">
                      {m.previous_qty} → <strong>{m.new_qty}</strong>
                    </td>
                    <td className="py-2 text-slate-600">{m.reason}</td>
                  </tr>
                );
              })}
              {movements.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    Nenhuma movimentação registrada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Produto */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editing ? 'Editar Produto' : 'Novo Produto / Peça'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">SKU *</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Código de Barras / QR (EAN)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                  placeholder="Bipar leitor USB ou digitar..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setCameraModal('barcode')}
                  className="rounded-xl border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50"
                  title="Ler código pela câmera"
                >
                  <ScanBarcode className="h-4 w-4 text-sky-600" />
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Unidade</label>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Nome do Produto / Peça *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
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
              <label className="mb-1 block text-xs font-semibold text-slate-600">Marca</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Fornecedor</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">-- Nenhum --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.trade_name || s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Preço Custo</label>
              <input
                type="text"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Preço Venda *
              </label>
              <input
                type="text"
                required
                value={salePrice}
                onChange={(e) => setSalePrice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Estoque Atual</label>
              <input
                type="text"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Estoque Mín.</label>
              <input
                type="text"
                value={minStockQty}
                onChange={(e) => setMinStockQty(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Localização / Prateleira
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">NCM</label>
              <input
                type="text"
                value={ncm}
                onChange={(e) => setNcm(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt="Foto do produto"
                    className="h-16 w-16 rounded-xl border border-slate-200 bg-white object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                    <ImagePlus className="h-6 w-6" />
                  </div>
                )}
                <div>
                  <div className="text-xs font-semibold text-slate-700">Foto do Produto</div>
                  <div className="text-[11px] text-slate-500">
                    Exibida no catálogo e nos cards do PDV
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCameraModal('photo')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Camera className="h-3.5 w-3.5" /> Tirar Foto
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" /> Celular / Arquivo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const dataUrl = await compressImageFileToDataUrl(file);
                      setImageUrl(dataUrl);
                    }}
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={isService}
              onChange={(e) => setIsService(e.target.checked)}
              className="rounded border-slate-300 text-sky-600"
            />
            Item é apenas Serviço (não controla saldo de estoque)
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white"
            >
              Salvar Produto
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Ajuste de Estoque */}
      <Modal
        open={Boolean(stockModalProduct)}
        onClose={() => setStockModalProduct(null)}
        title={`Movimentar Estoque — ${stockModalProduct?.name || ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleStockMove(e)} className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            Saldo atual: <strong>{stockModalProduct?.stock_qty}</strong> {stockModalProduct?.unit}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Tipo de Movimentação
            </label>
            <select
              value={movType}
              onChange={(e) => setMovType(e.target.value as StockMovementType)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="in">Entrada (Compra / Reposição)</option>
              <option value="out">Saída (Uso interno / Perda)</option>
              <option value="adjustment">Ajuste para Saldo Exato (Inventário)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              {movType === 'adjustment' ? 'Novo Saldo Total' : 'Quantidade'}
            </label>
            <input
              type="text"
              required
              value={movQty}
              onChange={(e) => setMovQty(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Motivo / NF</label>
            <input
              type="text"
              value={movReason}
              onChange={(e) => setMovReason(e.target.value)}
              placeholder="Ex: NF-e 1234 AllNations"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStockModalProduct(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            >
              Confirmar
            </button>
          </div>
        </form>
      </Modal>

      <CameraScannerModal
        open={Boolean(cameraModal)}
        mode={cameraModal === 'photo' ? 'photo' : 'barcode'}
        title={
          cameraModal === 'photo'
            ? 'Tirar Foto do Produto'
            : 'Ler Código de Barras / QR Code'
        }
        onClose={() => setCameraModal(null)}
        onCapturePhoto={(dataUrl) => setImageUrl(dataUrl)}
        onDetectBarcode={(code) => {
          if (cameraModal === 'search_barcode') {
            setSearch(code);
          } else {
            setBarcode(code);
          }
          notify('success', `Código lido: ${code}`);
        }}
      />
    </div>
  );
};
