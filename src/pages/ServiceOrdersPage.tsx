import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  ExternalLink,
  ImagePlus,
  MessageCircle,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { saveServiceOrder, settleServiceOrderPayment } from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import {
  OS_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  addDaysToDateStr,
  createId,
  formatCurrency,
  formatDate,
  formatDateTime,
  nowIso,
  roundMoney,
} from '@/lib/format';
import { compressImageFileToDataUrl } from '@/lib/media';
import { buildServiceOrderWhatsAppText, openWhatsAppMessage } from '@/lib/whatsapp';
import { CameraScannerModal } from '@/components/ui/CameraScannerModal';
import { Modal } from '@/components/ui/Modal';
import { OsStatusBadge } from '@/components/ui/StatusBadge';
import type {
  CompanyMember,
  Customer,
  EntryChecklist,
  EquipmentPhoto,
  PaymentMethod,
  Product,
  ServiceOrder,
  ServiceOrderItem,
  ServiceOrderPriority,
  ServiceOrderStatus,
  ServiceOrderUpdate,
} from '@/types/domain';

interface DraftOsItem {
  id?: string;
  product_id?: string | null;
  item_type: 'part' | 'service';
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
}

const DEFAULT_CHECKLIST: EntryChecklist = {
  powers_on: true,
  screen_intact: true,
  charger_included: false,
  battery_included: true,
  backup_requested: false,
};

export const ServiceOrdersPage: React.FC = () => {
  const { activeCompany, dataVersion, reloadData, notify } = useApp();
  const [orders, setOrders] = useState<ServiceOrder[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [technicians, setTechnicians] = useState<CompanyMember[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<ServiceOrder | null>(null);
  const [printOrder, setPrintOrder] = useState<{
    order: ServiceOrder;
    items: ServiceOrderItem[];
  } | null>(null);

  // Payment modal
  const [payModalOrder, setPayModalOrder] = useState<ServiceOrder | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('pix');

  // Form states
  const [customerId, setCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [technicianName, setTechnicianName] = useState('');
  const [equipmentType, setEquipmentType] = useState('Notebook');
  const [brandModel, setBrandModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [accessories, setAccessories] = useState('');
  const [checklist, setChecklist] = useState<EntryChecklist>(DEFAULT_CHECKLIST);
  const [reportedIssue, setReportedIssue] = useState('');
  const [technicalDiagnosis, setTechnicalDiagnosis] = useState('');
  const [solutionApplied, setSolutionApplied] = useState('');
  const [priority, setPriority] = useState<ServiceOrderPriority>('normal');
  const [status, setStatus] = useState<ServiceOrderStatus>('open');
  const [discountTotal, setDiscountTotal] = useState<number>(0);
  const [warrantyDays, setWarrantyDays] = useState<number>(90);
  const [deductStock, setDeductStock] = useState<boolean>(true);
  const [items, setItems] = useState<DraftOsItem[]>([]);
  const [photos, setPhotos] = useState<EquipmentPhoto[]>([]);
  const [publicUpdates, setPublicUpdates] = useState<ServiceOrderUpdate[]>([]);
  const [newUpdateMsg, setNewUpdateMsg] = useState('');
  const [partBarcode, setPartBarcode] = useState('');
  const [cameraMode, setCameraMode] = useState<
    'photo' | 'serial_barcode' | 'part_barcode' | null
  >(null);

  // Quick item adder
  const [selectedPartId, setSelectedPartId] = useState('');
  const [serviceDesc, setServiceDesc] = useState('');
  const [servicePrice, setServicePrice] = useState('');

  useEffect(() => {
    if (!activeCompany) return;
    const cid = activeCompany.id;
    Promise.all([
      db.service_orders.where('company_id').equals(cid).toArray(),
      db.customers.where('company_id').equals(cid).toArray(),
      db.products.where('company_id').equals(cid).toArray(),
      db.company_members.where('company_id').equals(cid).toArray(),
    ]).then(([osList, custList, prodList, memberList]) => {
      setOrders(osList.sort((a, b) => b.order_number - a.order_number));
      setCustomers(custList.sort((a, b) => a.name.localeCompare(b.name)));
      setProducts(prodList.filter((p) => p.is_active).sort((a, b) => a.name.localeCompare(b.name)));
      setTechnicians(
        memberList.filter(
          (m) => m.is_active && ['owner', 'admin', 'technician'].includes(m.role)
        )
      );
    });
  }, [activeCompany, dataVersion]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.order_number).includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.brand_model.toLowerCase().includes(q) ||
        (o.serial_number || '').toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const openNewModal = () => {
    setEditingOrder(null);
    setCustomerId('');
    setCustomerName('');
    setCustomerPhone('');
    setTechnicianName('');
    setEquipmentType('Notebook');
    setBrandModel('');
    setSerialNumber('');
    setAccessories('');
    setChecklist(DEFAULT_CHECKLIST);
    setReportedIssue('');
    setTechnicalDiagnosis('');
    setSolutionApplied('');
    setPriority('normal');
    setStatus('open');
    setDiscountTotal(0);
    setWarrantyDays(activeCompany?.os_warranty_days || 90);
    setDeductStock(true);
    setItems([]);
    setPhotos([]);
    setPublicUpdates([]);
    setNewUpdateMsg('');
    setPartBarcode('');
    setModalOpen(true);
  };

  const openEditModal = async (order: ServiceOrder) => {
    const existingItems = await db.service_order_items
      .where('service_order_id')
      .equals(order.id)
      .toArray();
    setEditingOrder(order);
    setCustomerId(order.customer_id || '');
    setCustomerName(order.customer_name);
    setCustomerPhone(order.customer_phone || '');
    setTechnicianName(order.technician_name || '');
    setEquipmentType(order.equipment_type);
    setBrandModel(order.brand_model);
    setSerialNumber(order.serial_number || '');
    setAccessories(order.accessories || '');
    setChecklist(order.entry_checklist || DEFAULT_CHECKLIST);
    setReportedIssue(order.reported_issue);
    setTechnicalDiagnosis(order.technical_diagnosis || '');
    setSolutionApplied(order.solution_applied || '');
    setPriority(order.priority);
    setStatus(order.status);
    setDiscountTotal(order.discount_total || 0);
    setWarrantyDays(order.warranty_days || 90);
    setDeductStock(true);
    setPhotos(order.photos || []);
    setPublicUpdates(order.public_updates || []);
    setNewUpdateMsg('');
    setPartBarcode('');
    setItems(
      existingItems.map((i) => ({
        id: i.id,
        product_id: i.product_id,
        item_type: i.item_type,
        description: i.description,
        quantity: i.quantity,
        unit_price: i.unit_price,
        total_price: i.total_price,
      }))
    );
    setModalOpen(true);
  };

  const handleSelectCustomer = (id: string) => {
    setCustomerId(id);
    const c = customers.find((item) => item.id === id);
    if (c) {
      setCustomerName(c.name);
      setCustomerPhone(c.phone || '');
    }
  };

  const addPartFromStock = () => {
    const prod = products.find((p) => p.id === selectedPartId);
    if (!prod) return;
    setItems((prev) => [
      ...prev,
      {
        product_id: prod.id,
        item_type: 'part',
        description: prod.name,
        quantity: 1,
        unit_price: prod.sale_price,
        total_price: prod.sale_price,
      },
    ]);
    setSelectedPartId('');
  };

  const addPartByBarcode = (rawCode: string) => {
    const q = rawCode.trim().toLowerCase();
    if (!q) return;
    const prod = products.find(
      (p) => (p.barcode || '').toLowerCase() === q || p.sku.toLowerCase() === q
    );
    if (!prod) {
      notify('error', `Nenhuma peça encontrada para o código "${rawCode}".`);
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        product_id: prod.id,
        item_type: 'part',
        description: prod.name,
        quantity: 1,
        unit_price: prod.sale_price,
        total_price: prod.sale_price,
      },
    ]);
    setPartBarcode('');
    notify('success', `Peça bipada: ${prod.name}`);
  };

  const addServiceLabor = () => {
    const price = Number(servicePrice.replace(',', '.')) || 0;
    if (!serviceDesc.trim() || price <= 0) return;
    setItems((prev) => [
      ...prev,
      {
        product_id: null,
        item_type: 'service',
        description: serviceDesc.trim(),
        quantity: 1,
        unit_price: roundMoney(price),
        total_price: roundMoney(price),
      },
    ]);
    setServiceDesc('');
    setServicePrice('');
  };

  const updateItemQty = (index: number, qty: number) => {
    const cleanQty = Math.max(1, qty);
    setItems((prev) =>
      prev.map((item, i) =>
        i === index
          ? { ...item, quantity: cleanQty, total_price: roundMoney(cleanQty * item.unit_price) }
          : item
      )
    );
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const partsTotal = roundMoney(
    items.filter((i) => i.item_type === 'part').reduce((s, i) => s + i.total_price, 0)
  );
  const laborTotal = roundMoney(
    items.filter((i) => i.item_type === 'service').reduce((s, i) => s + i.total_price, 0)
  );
  const grandTotal = roundMoney(Math.max(0, partsTotal + laborTotal - discountTotal));

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompany) return;
    if (!customerName.trim() || !brandModel.trim() || !reportedIssue.trim()) {
      notify('error', 'Preencha cliente, marca/modelo e defeito relatado.');
      return;
    }

    const saved = await saveServiceOrder(
      activeCompany.id,
      {
        id: editingOrder?.id,
        order_number: editingOrder?.order_number,
        customer_id: customerId || null,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        technician_name: technicianName.trim(),
        equipment_type: equipmentType,
        brand_model: brandModel.trim(),
        serial_number: serialNumber.trim(),
        accessories: accessories.trim(),
        entry_checklist: checklist,
        photos,
        public_updates: publicUpdates,
        tracking_token: editingOrder?.tracking_token,
        reported_issue: reportedIssue.trim(),
        technical_diagnosis: technicalDiagnosis.trim(),
        solution_applied: solutionApplied.trim(),
        priority,
        status,
        labor_total: laborTotal,
        parts_total: partsTotal,
        discount_total: discountTotal,
        grand_total: grandTotal,
        warranty_days: warrantyDays,
        payment_status: editingOrder?.payment_status || 'pending',
        payment_method: editingOrder?.payment_method,
        opened_at: editingOrder?.opened_at || new Date().toISOString(),
      },
      items,
      { deductPartsFromStock: deductStock }
    );

    await reloadData();
    setModalOpen(false);
    notify('success', `OS #${saved.order_number} salva com sucesso.`);
  };

  const handlePrintOs = async (order: ServiceOrder) => {
    const osItems = await db.service_order_items
      .where('service_order_id')
      .equals(order.id)
      .toArray();
    setPrintOrder({ order, items: osItems });
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleSettlePayment = async () => {
    if (!activeCompany || !payModalOrder) return;
    await settleServiceOrderPayment(activeCompany.id, payModalOrder.id, payMethod);
    await reloadData();
    setPayModalOrder(null);
    notify('success', `Pagamento da OS #${payModalOrder.order_number} registrado no caixa.`);
  };

  const handleSendWhatsApp = async (order: ServiceOrder) => {
    if (!activeCompany) return;
    const osItems = await db.service_order_items
      .where('service_order_id')
      .equals(order.id)
      .toArray();
    const message = buildServiceOrderWhatsAppText({
      company: activeCompany,
      order,
      items: osItems,
    });
    openWhatsAppMessage(order.customer_phone, message);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nº OS, cliente, modelo, série..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-sky-500 focus:outline-none"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-sky-500 focus:outline-none"
          >
            <option value="all">Todos os status</option>
            {Object.entries(OS_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-sky-700"
        >
          <Plus className="h-4 w-4" /> Abrir Nova OS
        </button>
      </div>

      {/* Orders Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs no-print">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">OS</th>
                <th className="px-4 py-3 font-semibold">Cliente</th>
                <th className="px-4 py-3 font-semibold">Equipamento</th>
                <th className="px-4 py-3 font-semibold">Técnico</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Total</th>
                <th className="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map((os) => (
                <tr key={os.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs font-bold text-slate-800">
                    #{os.order_number}
                    <div className="font-sans text-[11px] font-normal text-slate-400">
                      {formatDateTime(os.opened_at)}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{os.customer_name}</div>
                    <div className="text-xs text-slate-500">{os.customer_phone || '-'}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-800">
                      {os.equipment_type} — {os.brand_model}
                    </div>
                    <div className="max-w-xs truncate text-xs text-slate-500">
                      {os.reported_issue}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{os.technician_name || '-'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <OsStatusBadge status={os.status} />
                      {os.payment_status === 'paid' && (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          Pago ({PAYMENT_METHOD_LABELS[os.payment_method || 'pix'] || os.payment_method})
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-900">
                    {formatCurrency(os.grand_total)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {os.payment_status !== 'paid' && os.status !== 'canceled' && os.grand_total > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayMethod('pix');
                            setPayModalOrder(os);
                          }}
                          className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          title="Receber OS e lançar no caixa"
                        >
                          Receber
                        </button>
                      )}
                      {os.tracking_token && (
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/?acompanhar=${encodeURIComponent(os.tracking_token!)}`;
                            window.open(url, '_blank', 'noopener,noreferrer');
                          }}
                          className="rounded-lg border border-sky-200 bg-sky-50 p-1.5 text-sky-700 hover:bg-sky-100"
                          title="Abrir página pública de acompanhamento do cliente"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSendWhatsApp(os)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                        title="Enviar resumo e PIX via WhatsApp"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePrintOs(os)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                        title="Imprimir OS"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void openEditModal(os)}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Abrir
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    Nenhuma ordem de serviço encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal OS */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingOrder ? `Ordem de Serviço #${editingOrder.order_number}` : 'Nova Ordem de Serviço'}
        subtitle="Checklist técnico, peças com baixa automática de estoque e orçamento."
        maxWidthClass="max-w-4xl"
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-5">
          {/* Cliente & Técnico */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Selecionar Cliente Cadastrado
              </label>
              <select
                value={customerId}
                onChange={(e) => handleSelectCustomer(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="">-- Digitar manualmente --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Nome do Cliente *
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                WhatsApp / Telefone
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Equipamento */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Equipamento</label>
              <select
                value={equipmentType}
                onChange={(e) => setEquipmentType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="Notebook">Notebook</option>
                <option value="Desktop">Desktop / PC</option>
                <option value="All-in-One">All-in-One</option>
                <option value="Impressora">Impressora</option>
                <option value="Monitor">Monitor</option>
                <option value="Servidor / Rede">Servidor / Rede</option>
                <option value="Outro">Outro</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Marca e Modelo *
              </label>
              <input
                type="text"
                required
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="Ex: Dell Inspiron 15 3520"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Nº de Série / Patrimônio
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.preventDefault();
                  }}
                  placeholder="Bipar ou digitar..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setCameraMode('serial_barcode')}
                  className="rounded-xl border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50"
                  title="Ler código de barras / QR pela câmera"
                >
                  <ScanBarcode className="h-4 w-4 text-sky-600" />
                </button>
              </div>
            </div>
          </div>

          {/* Checklist de Entrada */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Checklist de Entrada
            </div>
            <div className="flex flex-wrap gap-4 text-sm">
              {[
                { key: 'powers_on', label: 'Equipamento liga' },
                { key: 'screen_intact', label: 'Tela sem avarias' },
                { key: 'charger_included', label: 'Com carregador/fonte' },
                { key: 'battery_included', label: 'Com bateria' },
                { key: 'backup_requested', label: 'Cliente solicitou backup' },
              ].map((chk) => (
                <label key={chk.key} className="inline-flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={checklist[chk.key as keyof EntryChecklist]}
                    onChange={(e) =>
                      setChecklist((prev) => ({ ...prev, [chk.key]: e.target.checked }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-sky-600"
                  />
                  <span>{chk.label}</span>
                </label>
              ))}
            </div>
            <input
              type="text"
              value={accessories}
              onChange={(e) => setAccessories(e.target.value)}
              placeholder="Acessórios deixados (bolsa, mouse, cabos) e observações visuais..."
              className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
            />
          </div>

          {/* Fotos do Equipamento */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Camera className="h-4 w-4 text-sky-600" /> Fotos do Equipamento ({photos.length})
                </h4>
                <p className="text-xs text-slate-500">
                  Registre o estado visual na entrada pela câmera do computador ou celular.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCameraMode('photo')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Camera className="h-3.5 w-3.5" /> Tirar Foto
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <ImagePlus className="h-3.5 w-3.5" /> Celular / Galeria
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    capture="environment"
                    className="hidden"
                    onChange={async (e) => {
                      const files = Array.from(e.target.files || []);
                      for (const file of files) {
                        const dataUrl = await compressImageFileToDataUrl(file);
                        setPhotos((prev) => [
                          ...prev,
                          { id: createId(), data_url: dataUrl, taken_at: nowIso() },
                        ]);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>
            {photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                {photos.map((ph) => (
                  <div
                    key={ph.id}
                    className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                  >
                    <img src={ph.data_url} alt="Foto equipamento" className="h-24 w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((item) => item.id !== ph.id))}
                      className="absolute top-1 right-1 rounded-md bg-rose-600/90 p-1 text-white opacity-90 hover:bg-rose-700"
                      title="Remover foto"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Defeito / Laudo / Solução */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Defeito Relatado *
              </label>
              <textarea
                rows={3}
                required
                value={reportedIssue}
                onChange={(e) => setReportedIssue(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Diagnóstico / Laudo Técnico
              </label>
              <textarea
                rows={3}
                value={technicalDiagnosis}
                onChange={(e) => setTechnicalDiagnosis(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Serviço / Solução Executada
              </label>
              <textarea
                rows={3}
                value={solutionApplied}
                onChange={(e) => setSolutionApplied(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Status, Prioridade e Técnico */}
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ServiceOrderStatus)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {Object.entries(OS_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Prioridade</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ServiceOrderPriority)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="low">Baixa</option>
                <option value="normal">Normal</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Técnico Responsável
              </label>
              <input
                type="text"
                list="technicians-list"
                value={technicianName}
                onChange={(e) => setTechnicianName(e.target.value)}
                placeholder="Selecione ou digite..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <datalist id="technicians-list">
                {technicians.map((t) => (
                  <option key={t.id} value={t.display_name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Garantia (dias)
              </label>
              <input
                type="number"
                min={0}
                value={warrantyDays}
                onChange={(e) => setWarrantyDays(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              {editingOrder?.completed_at && (
                <div className="mt-1 text-[11px] text-slate-500">
                  Válida até{' '}
                  {formatDate(
                    addDaysToDateStr(editingOrder.completed_at.slice(0, 10), warrantyDays)
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Peças e Serviços */}
          <div className="rounded-xl border border-slate-200 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Wrench className="h-4 w-4 text-sky-600" /> Peças e Mão de Obra
              </h4>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={deductStock}
                  onChange={(e) => setDeductStock(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                Baixar peças automaticamente do estoque
              </label>
            </div>

            <div className="mb-3 flex gap-2">
              <div className="relative flex-1">
                <ScanBarcode className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={partBarcode}
                  onChange={(e) => setPartBarcode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPartByBarcode(partBarcode);
                    }
                  }}
                  placeholder="Bipar peça com leitor USB / QR + Enter..."
                  className="w-full rounded-xl border border-slate-200 py-1.5 pr-3 pl-9 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setCameraMode('part_barcode')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ScanBarcode className="h-4 w-4 text-sky-600" /> Câmera / QR
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex gap-2">
                <select
                  value={selectedPartId}
                  onChange={(e) => setSelectedPartId(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                >
                  <option value="">Selecionar peça do estoque...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatCurrency(p.sale_price)} • Est: {p.stock_qty})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={addPartFromStock}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  + Peça
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={serviceDesc}
                  onChange={(e) => setServiceDesc(e.target.value)}
                  placeholder="Descrição do serviço / mão de obra"
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  value={servicePrice}
                  onChange={(e) => setServicePrice(e.target.value)}
                  placeholder="Valor R$"
                  className="w-24 rounded-xl border border-slate-200 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={addServiceLabor}
                  className="rounded-xl bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  + Serviço
                </button>
              </div>
            </div>

            {items.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2">Tipo</th>
                      <th className="py-2">Descrição</th>
                      <th className="py-2 text-center">Qtd</th>
                      <th className="py-2 text-right">Unitário</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2 text-right"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 font-semibold ${
                              item.item_type === 'part'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-sky-50 text-sky-700'
                            }`}
                          >
                            {item.item_type === 'part' ? 'Peça' : 'Serviço'}
                          </span>
                        </td>
                        <td className="py-2 font-medium text-slate-800">{item.description}</td>
                        <td className="py-2 text-center">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => updateItemQty(idx, Number(e.target.value))}
                            className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-center"
                          />
                        </td>
                        <td className="py-2 text-right">{formatCurrency(item.unit_price)}</td>
                        <td className="py-2 text-right font-semibold">
                          {formatCurrency(item.total_price)}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeItem(idx)}
                            className="text-rose-500 hover:text-rose-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-6 border-t border-slate-200 pt-3 text-sm">
              <div>
                Peças: <strong>{formatCurrency(partsTotal)}</strong>
              </div>
              <div>
                Mão de obra: <strong>{formatCurrency(laborTotal)}</strong>
              </div>
              <div className="flex items-center gap-2">
                <span>Desconto (R$):</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountTotal}
                  onChange={(e) => setDiscountTotal(Number(e.target.value) || 0)}
                  className="w-24 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm"
                />
              </div>
              <div className="text-base font-bold text-slate-900">
                Total OS: {formatCurrency(grandTotal)}
              </div>
            </div>
          </div>

          {/* Acompanhamento Público do Cliente */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Link de Acompanhamento do Cliente
                </h4>
                <p className="text-xs text-slate-500">
                  O cliente acompanha o status, laudo, fotos e linha do tempo sem precisar de login.
                </p>
              </div>
              {editingOrder?.tracking_token && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?acompanhar=${encodeURIComponent(editingOrder.tracking_token!)}`;
                      void navigator.clipboard?.writeText(url);
                      notify('info', 'Link de acompanhamento copiado!');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copiar Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?acompanhar=${encodeURIComponent(editingOrder.tracking_token!)}`;
                      window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Visualizar Portal
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newUpdateMsg}
                onChange={(e) => setNewUpdateMsg(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!newUpdateMsg.trim()) return;
                    setPublicUpdates((prev) => [
                      ...prev,
                      {
                        id: createId(),
                        status,
                        message: newUpdateMsg.trim(),
                        created_at: nowIso(),
                      },
                    ]);
                    setNewUpdateMsg('');
                  }
                }}
                placeholder="Adicionar mensagem na linha do tempo para o cliente (ex: Peça chegou, iniciando testes)..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newUpdateMsg.trim()) return;
                  setPublicUpdates((prev) => [
                    ...prev,
                    {
                      id: createId(),
                      status,
                      message: newUpdateMsg.trim(),
                      created_at: nowIso(),
                    },
                  ]);
                  setNewUpdateMsg('');
                }}
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Postar Atualização
              </button>
            </div>

            {publicUpdates.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto text-xs">
                {[...publicUpdates].reverse().map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 border border-slate-100"
                  >
                    <span>
                      <strong>{OS_STATUS_LABELS[u.status] || u.status}:</strong> {u.message}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatDateTime(u.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            >
              Salvar Ordem de Serviço
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Recebimento */}
      <Modal
        open={Boolean(payModalOrder)}
        onClose={() => setPayModalOrder(null)}
        title={`Receber OS #${payModalOrder?.order_number || ''}`}
        subtitle="O valor será lançado automaticamente no fluxo de caixa ativo."
        maxWidthClass="max-w-md"
      >
        {payModalOrder && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <div className="text-slate-500">Cliente</div>
              <div className="font-semibold text-slate-900">{payModalOrder.customer_name}</div>
              <div className="mt-2 text-slate-500">Valor a Receber</div>
              <div className="text-2xl font-bold text-emerald-700">
                {formatCurrency(payModalOrder.grand_total)}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Forma de Pagamento
              </label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="pix">PIX</option>
                <option value="cash">Dinheiro</option>
                <option value="credit_card">Cartão de Crédito</option>
                <option value="debit_card">Cartão de Débito</option>
              </select>
            </div>

            {/* Acompanhamento Público do Cliente */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  Link de Acompanhamento do Cliente
                </h4>
                <p className="text-xs text-slate-500">
                  O cliente acompanha o status, laudo, fotos e linha do tempo sem precisar de login.
                </p>
              </div>
              {editingOrder?.tracking_token && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?acompanhar=${encodeURIComponent(editingOrder.tracking_token!)}`;
                      void navigator.clipboard?.writeText(url);
                      notify('info', 'Link de acompanhamento copiado!');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copiar Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}/?acompanhar=${encodeURIComponent(editingOrder.tracking_token!)}`;
                      window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Visualizar Portal
                  </button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newUpdateMsg}
                onChange={(e) => setNewUpdateMsg(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!newUpdateMsg.trim()) return;
                    setPublicUpdates((prev) => [
                      ...prev,
                      {
                        id: createId(),
                        status,
                        message: newUpdateMsg.trim(),
                        created_at: nowIso(),
                      },
                    ]);
                    setNewUpdateMsg('');
                  }
                }}
                placeholder="Adicionar mensagem na linha do tempo para o cliente (ex: Peça chegou, iniciando testes)..."
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newUpdateMsg.trim()) return;
                  setPublicUpdates((prev) => [
                    ...prev,
                    {
                      id: createId(),
                      status,
                      message: newUpdateMsg.trim(),
                      created_at: nowIso(),
                    },
                  ]);
                  setNewUpdateMsg('');
                }}
                className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                + Postar Atualização
              </button>
            </div>

            {publicUpdates.length > 0 && (
              <div className="max-h-32 space-y-1 overflow-y-auto text-xs">
                {[...publicUpdates].reverse().map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 border border-slate-100"
                  >
                    <span>
                      <strong>{OS_STATUS_LABELS[u.status] || u.status}:</strong> {u.message}
                    </span>
                    <span className="text-[11px] text-slate-400">{formatDateTime(u.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayModalOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleSettlePayment()}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" /> Confirmar Recebimento
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Print Area (visível somente na impressão) */}
      {printOrder && (
        <div className="print-only p-6 text-sm text-black">
          <div className="flex items-start justify-between border-b-2 border-black pb-3">
            <div>
              <h1 className="text-xl font-bold">{activeCompany?.name}</h1>
              <p className="text-xs">
                {activeCompany?.document} • {activeCompany?.phone} • {activeCompany?.address}
              </p>
            </div>
            <div className="text-right">
              <div className="text-lg font-bold">OS #{printOrder.order.order_number}</div>
              <div className="text-xs">Abertura: {formatDateTime(printOrder.order.opened_at)}</div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 border-b border-slate-300 pb-3 text-xs">
            <div>
              <strong>Cliente:</strong> {printOrder.order.customer_name}
              <br />
              <strong>Telefone:</strong> {printOrder.order.customer_phone || '-'}
            </div>
            <div>
              <strong>Equipamento:</strong> {printOrder.order.equipment_type} —{' '}
              {printOrder.order.brand_model}
              <br />
              <strong>Série:</strong> {printOrder.order.serial_number || '-'}
            </div>
          </div>

          <div className="mt-3 space-y-2 text-xs">
            <div>
              <strong>Defeito Relatado:</strong> {printOrder.order.reported_issue}
            </div>
            {printOrder.order.technical_diagnosis && (
              <div>
                <strong>Diagnóstico Técnico:</strong> {printOrder.order.technical_diagnosis}
              </div>
            )}
            {printOrder.order.solution_applied && (
              <div>
                <strong>Solução Executada:</strong> {printOrder.order.solution_applied}
              </div>
            )}
          </div>

          <table className="mt-4 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-black text-left">
                <th className="py-1">Item / Serviço</th>
                <th className="py-1 text-center">Qtd</th>
                <th className="py-1 text-right">Unit.</th>
                <th className="py-1 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {printOrder.items.map((it) => (
                <tr key={it.id} className="border-b border-slate-200">
                  <td className="py-1">{it.description}</td>
                  <td className="py-1 text-center">{it.quantity}</td>
                  <td className="py-1 text-right">{formatCurrency(it.unit_price)}</td>
                  <td className="py-1 text-right">{formatCurrency(it.total_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 text-right text-sm font-bold">
            Total Geral: {formatCurrency(printOrder.order.grand_total)}
          </div>

          <div className="mt-6 border-t border-slate-300 pt-3 text-xs">
            <p>Garantia: {printOrder.order.warranty_days} dias. {activeCompany?.receipt_footer}</p>
            <div className="mt-10 flex justify-between">
              <div className="w-60 border-t border-black pt-1 text-center">Assinatura do Técnico</div>
              <div className="w-60 border-t border-black pt-1 text-center">Assinatura do Cliente</div>
            </div>
          </div>
        </div>
      )}

      <CameraScannerModal
        open={Boolean(cameraMode)}
        mode={cameraMode === 'photo' ? 'photo' : 'barcode'}
        title={
          cameraMode === 'photo'
            ? 'Capturar Foto do Equipamento'
            : cameraMode === 'part_barcode'
              ? 'Bipar Peça (Código de Barras / QR)'
              : 'Ler Nº de Série / Patrimônio'
        }
        onClose={() => setCameraMode(null)}
        onCapturePhoto={(dataUrl) => {
          setPhotos((prev) => [
            ...prev,
            { id: createId(), data_url: dataUrl, taken_at: nowIso() },
          ]);
          notify('success', 'Foto adicionada à OS.');
        }}
        onDetectBarcode={(code) => {
          if (cameraMode === 'part_barcode') {
            addPartByBarcode(code);
          } else {
            setSerialNumber(code);
            notify('success', `Código lido: ${code}`);
          }
        }}
      />
    </div>
  );
};
