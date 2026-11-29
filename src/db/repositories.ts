import { db } from './localDb';
import { enqueueMutation } from './syncEngine';
import {
  OS_STATUS_LABELS,
  addMonthsToDateStr,
  createId,
  nowIso,
  roundMoney,
  todayDateStr,
} from '@/lib/format';
import { parsePtBrNumber } from '@/lib/importer';
import { buildPixBrCode } from '@/lib/pix';
import type {
  CashRegister,
  Company,
  CompanyMember,
  Customer,
  FinancialTransaction,
  ImportBatch,
  ImportEntityType,
  PaymentMethod,
  PixCharge,
  Product,
  Sale,
  SaleItem,
  ServiceOrder,
  ServiceOrderItem,
  StockMovement,
  StockMovementType,
  Subscription,
  SubscriptionPlan,
  Supplier,
  UUID,
} from '@/types/domain';

// ----------------------------------------------------------------------------
// EMPRESAS (MULTI-TENANT)
// ----------------------------------------------------------------------------

export async function saveCompany(
  input: Partial<Company> & { name: string }
): Promise<Company> {
  const now = nowIso();
  const isUpdate = Boolean(input.id);
  const existing = input.id ? await db.companies.get(input.id) : undefined;

  const company: Company = {
    id: existing?.id || input.id || createId(),
    name: input.name.trim(),
    trade_name: input.trade_name ?? existing?.trade_name ?? '',
    document: input.document ?? existing?.document ?? '',
    phone: input.phone ?? existing?.phone ?? '',
    email: input.email ?? existing?.email ?? '',
    address: input.address ?? existing?.address ?? '',
    city: input.city ?? existing?.city ?? '',
    state: input.state ?? existing?.state ?? '',
    pix_key: input.pix_key ?? existing?.pix_key ?? '',
    pix_key_type: input.pix_key_type ?? existing?.pix_key_type ?? 'cnpj',
    pix_merchant_name: input.pix_merchant_name ?? existing?.pix_merchant_name ?? input.name.slice(0, 25),
    pix_merchant_city: input.pix_merchant_city ?? existing?.pix_merchant_city ?? input.city ?? 'SAO PAULO',
    os_warranty_days: input.os_warranty_days ?? existing?.os_warranty_days ?? 90,
    receipt_footer: input.receipt_footer ?? existing?.receipt_footer ?? 'Obrigado pela preferência!',
    saas_plan: input.saas_plan ?? existing?.saas_plan ?? 'pro',
    saas_status: input.saas_status ?? existing?.saas_status ?? 'active',
    created_at: existing?.created_at || (isUpdate ? now : now),
    updated_at: now,
  };

  await db.transaction('rw', [db.companies, db.sync_queue], async () => {
    await db.companies.put(company);
    await enqueueMutation(company.id, 'companies', company.id, 'upsert', { ...company });
  });

  return company;
}

export async function saveCompanyMember(
  companyId: UUID,
  input: Partial<CompanyMember> & { display_name: string }
): Promise<CompanyMember> {
  const now = nowIso();
  const existing = input.id ? await db.company_members.get(input.id) : undefined;
  const member: CompanyMember = {
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    user_id: input.user_id ?? existing?.user_id ?? null,
    role: input.role ?? existing?.role ?? 'technician',
    display_name: input.display_name.trim(),
    email: input.email ?? existing?.email ?? '',
    phone: input.phone ?? existing?.phone ?? '',
    is_active: input.is_active ?? existing?.is_active ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };
  await db.company_members.put(member);
  return member;
}

export async function deleteCompanyMember(id: UUID): Promise<void> {
  await db.company_members.delete(id);
}

// ----------------------------------------------------------------------------
// CLIENTES & FORNECEDORES
// ----------------------------------------------------------------------------

export async function saveCustomer(
  companyId: UUID,
  input: Partial<Customer> & { name: string }
): Promise<Customer> {
  const now = nowIso();
  const existing = input.id ? await db.customers.get(input.id) : undefined;
  const record: Customer = {
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    person_type: input.person_type ?? existing?.person_type ?? 'pf',
    name: input.name.trim(),
    document: input.document ?? existing?.document ?? '',
    phone: input.phone ?? existing?.phone ?? '',
    email: input.email ?? existing?.email ?? '',
    address: input.address ?? existing?.address ?? '',
    city: input.city ?? existing?.city ?? '',
    state: input.state ?? existing?.state ?? '',
    notes: input.notes ?? existing?.notes ?? '',
    is_active: input.is_active ?? existing?.is_active ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction('rw', [db.customers, db.sync_queue], async () => {
    await db.customers.put(record);
    await enqueueMutation(companyId, 'customers', record.id, 'upsert', { ...record });
  });

  return record;
}

export async function deleteCustomer(companyId: UUID, id: UUID): Promise<void> {
  await db.transaction('rw', [db.customers, db.sync_queue], async () => {
    await db.customers.delete(id);
    await enqueueMutation(companyId, 'customers', id, 'delete', { id, company_id: companyId });
  });
}

export async function saveSupplier(
  companyId: UUID,
  input: Partial<Supplier> & { name: string }
): Promise<Supplier> {
  const now = nowIso();
  const existing = input.id ? await db.suppliers.get(input.id) : undefined;
  const record: Supplier = {
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    name: input.name.trim(),
    trade_name: input.trade_name ?? existing?.trade_name ?? '',
    document: input.document ?? existing?.document ?? '',
    phone: input.phone ?? existing?.phone ?? '',
    email: input.email ?? existing?.email ?? '',
    contact_name: input.contact_name ?? existing?.contact_name ?? '',
    address: input.address ?? existing?.address ?? '',
    category: input.category ?? existing?.category ?? '',
    notes: input.notes ?? existing?.notes ?? '',
    is_active: input.is_active ?? existing?.is_active ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction('rw', [db.suppliers, db.sync_queue], async () => {
    await db.suppliers.put(record);
    await enqueueMutation(companyId, 'suppliers', record.id, 'upsert', { ...record });
  });

  return record;
}

export async function deleteSupplier(companyId: UUID, id: UUID): Promise<void> {
  await db.transaction('rw', [db.suppliers, db.sync_queue], async () => {
    await db.suppliers.delete(id);
    await enqueueMutation(companyId, 'suppliers', id, 'delete', { id, company_id: companyId });
  });
}

// ----------------------------------------------------------------------------
// PRODUTOS & ESTOQUE
// ----------------------------------------------------------------------------

export async function saveProduct(
  companyId: UUID,
  input: Partial<Product> & { sku: string; name: string; sale_price: number }
): Promise<Product> {
  const now = nowIso();
  const existing = input.id ? await db.products.get(input.id) : undefined;
  const record: Product = {
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    supplier_id: input.supplier_id ?? existing?.supplier_id ?? null,
    sku: input.sku.trim(),
    barcode: input.barcode ?? existing?.barcode ?? '',
    name: input.name.trim(),
    category: input.category ?? existing?.category ?? 'Geral',
    brand: input.brand ?? existing?.brand ?? '',
    unit: input.unit ?? existing?.unit ?? 'UN',
    cost_price: roundMoney(input.cost_price ?? existing?.cost_price ?? 0),
    sale_price: roundMoney(input.sale_price),
    stock_qty: Number(input.stock_qty ?? existing?.stock_qty ?? 0),
    min_stock_qty: Number(input.min_stock_qty ?? existing?.min_stock_qty ?? 0),
    location: input.location ?? existing?.location ?? '',
    ncm: input.ncm ?? existing?.ncm ?? '',
    image_url: input.image_url ?? existing?.image_url ?? '',
    is_service: input.is_service ?? existing?.is_service ?? false,
    is_active: input.is_active ?? existing?.is_active ?? true,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction('rw', [db.products, db.sync_queue], async () => {
    await db.products.put(record);
    await enqueueMutation(companyId, 'products', record.id, 'upsert', { ...record });
  });

  return record;
}

export async function adjustProductStock(params: {
  companyId: UUID;
  productId: UUID;
  movementType: StockMovementType;
  quantityDelta: number; // positivo entrada, negativo saída (para adjustment pode ser absoluto via targetQty)
  targetQty?: number;
  unitCost?: number;
  referenceId?: UUID | null;
  reason?: string;
}): Promise<Product> {
  const { companyId, productId, movementType, quantityDelta, targetQty, unitCost, referenceId, reason } = params;
  const now = nowIso();

  return db.transaction('rw', [db.products, db.stock_movements, db.sync_queue], async () => {
    const product = await db.products.get(productId);
    if (!product) {
      throw new Error('Produto não encontrado.');
    }

    const previousQty = Number(product.stock_qty);
    const newQty =
      typeof targetQty === 'number'
        ? Math.max(0, targetQty)
        : Math.max(0, previousQty + quantityDelta);
    const signedDiff = newQty - previousQty;

    const updatedProduct: Product = {
      ...product,
      stock_qty: newQty,
      updated_at: now,
    };

    const movement: StockMovement = {
      id: createId(),
      company_id: companyId,
      product_id: productId,
      movement_type: movementType,
      quantity: Math.abs(signedDiff),
      previous_qty: previousQty,
      new_qty: newQty,
      unit_cost: roundMoney(unitCost ?? product.cost_price),
      reference_id: referenceId ?? null,
      reason: reason || 'Movimentação manual',
      created_at: now,
      updated_at: now,
    };

    await db.products.put(updatedProduct);
    await db.stock_movements.add(movement);
    await enqueueMutation(companyId, 'products', updatedProduct.id, 'upsert', { ...updatedProduct });
    await enqueueMutation(companyId, 'stock_movements', movement.id, 'upsert', { ...movement });

    return updatedProduct;
  });
}

// ----------------------------------------------------------------------------
// ORDENS DE SERVIÇO
// ----------------------------------------------------------------------------

async function getNextOrderNumber(companyId: UUID): Promise<number> {
  const orders = await db.service_orders.where('company_id').equals(companyId).toArray();
  const max = orders.reduce((acc, o) => Math.max(acc, o.order_number), 1000);
  return max + 1;
}

export async function saveServiceOrder(
  companyId: UUID,
  orderInput: Omit<
    ServiceOrder,
    'id' | 'company_id' | 'order_number' | 'created_at' | 'updated_at'
  > & { id?: UUID; order_number?: number },
  items: Array<
    Omit<ServiceOrderItem, 'id' | 'company_id' | 'service_order_id' | 'created_at' | 'updated_at'> & {
      id?: UUID;
    }
  >,
  options?: { deductPartsFromStock?: boolean }
): Promise<ServiceOrder> {
  const now = nowIso();
  const existing = orderInput.id ? await db.service_orders.get(orderInput.id) : undefined;
  const orderNumber = existing?.order_number ?? orderInput.order_number ?? (await getNextOrderNumber(companyId));

  const partsTotal = roundMoney(
    items.filter((i) => i.item_type === 'part').reduce((sum, i) => sum + i.total_price, 0)
  );
  const laborTotal = roundMoney(
    items.filter((i) => i.item_type === 'service').reduce((sum, i) => sum + i.total_price, 0)
  );
  const discountTotal = roundMoney(orderInput.discount_total || 0);
  const grandTotal = roundMoney(Math.max(0, partsTotal + laborTotal - discountTotal));

  const isCompletedNow =
    (orderInput.status === 'completed' || orderInput.status === 'delivered') &&
    !existing?.completed_at;
  const isDeliveredNow = orderInput.status === 'delivered' && !existing?.delivered_at;

  const trackingToken =
    existing?.tracking_token ||
    orderInput.tracking_token ||
    `OS${orderNumber}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const baseUpdates = orderInput.public_updates ?? existing?.public_updates ?? [];
  const statusChanged = !existing || existing.status !== orderInput.status;
  const publicUpdates = statusChanged
    ? [
        ...baseUpdates,
        {
          id: createId(),
          status: orderInput.status,
          message: `Status atualizado para: ${OS_STATUS_LABELS[orderInput.status] || orderInput.status}`,
          created_at: now,
        },
      ]
    : baseUpdates;

  const order: ServiceOrder = {
    ...orderInput,
    id: existing?.id || orderInput.id || createId(),
    company_id: companyId,
    order_number: orderNumber,
    tracking_token: trackingToken,
    public_updates: publicUpdates,
    photos: orderInput.photos ?? existing?.photos ?? [],
    labor_total: laborTotal,
    parts_total: partsTotal,
    discount_total: discountTotal,
    grand_total: grandTotal,
    opened_at: existing?.opened_at || orderInput.opened_at || now,
    completed_at: isCompletedNow ? now : existing?.completed_at ?? orderInput.completed_at ?? null,
    delivered_at: isDeliveredNow ? now : existing?.delivered_at ?? orderInput.delivered_at ?? null,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction(
    'rw',
    [db.service_orders, db.service_order_items, db.products, db.stock_movements, db.sync_queue],
    async () => {
      const oldItems = await db.service_order_items
        .where('service_order_id')
        .equals(order.id)
        .toArray();

      for (const oldItem of oldItems) {
        await db.service_order_items.delete(oldItem.id);
        await enqueueMutation(companyId, 'service_order_items', oldItem.id, 'delete', {
          id: oldItem.id,
          company_id: companyId,
        });
      }

      await db.service_orders.put(order);
      await enqueueMutation(companyId, 'service_orders', order.id, 'upsert', { ...order });

      for (const rawItem of items) {
        const itemRecord: ServiceOrderItem = {
          id: rawItem.id || createId(),
          company_id: companyId,
          service_order_id: order.id,
          product_id: rawItem.product_id ?? null,
          item_type: rawItem.item_type,
          description: rawItem.description,
          quantity: Number(rawItem.quantity),
          unit_price: roundMoney(rawItem.unit_price),
          total_price: roundMoney(rawItem.total_price),
          created_at: now,
          updated_at: now,
        };
        await db.service_order_items.put(itemRecord);
        await enqueueMutation(companyId, 'service_order_items', itemRecord.id, 'upsert', { ...itemRecord });

        if (options?.deductPartsFromStock && itemRecord.item_type === 'part' && itemRecord.product_id) {
          const alreadyExisted = oldItems.find(
            (oi) => oi.product_id === itemRecord.product_id && oi.item_type === 'part'
          );
          const qtyToDeduct = alreadyExisted
            ? itemRecord.quantity - alreadyExisted.quantity
            : itemRecord.quantity;

          if (qtyToDeduct > 0) {
            const product = await db.products.get(itemRecord.product_id);
            if (product && !product.is_service) {
              const prevQty = Number(product.stock_qty);
              const nextQty = Math.max(0, prevQty - qtyToDeduct);
              const updatedProduct: Product = { ...product, stock_qty: nextQty, updated_at: now };
              const movement: StockMovement = {
                id: createId(),
                company_id: companyId,
                product_id: product.id,
                movement_type: 'service_order',
                quantity: qtyToDeduct,
                previous_qty: prevQty,
                new_qty: nextQty,
                unit_cost: product.cost_price,
                reference_id: order.id,
                reason: `Peça utilizada na OS #${order.order_number}`,
                created_at: now,
                updated_at: now,
              };
              await db.products.put(updatedProduct);
              await db.stock_movements.add(movement);
              await enqueueMutation(companyId, 'products', updatedProduct.id, 'upsert', { ...updatedProduct });
              await enqueueMutation(companyId, 'stock_movements', movement.id, 'upsert', { ...movement });
            }
          }
        }
      }
    }
  );

  return order;
}

export async function settleServiceOrderPayment(
  companyId: UUID,
  orderId: UUID,
  paymentMethod: PaymentMethod
): Promise<ServiceOrder> {
  const now = nowIso();
  const today = todayDateStr();

  return db.transaction(
    'rw',
    [db.service_orders, db.cash_registers, db.financial_transactions, db.sync_queue],
    async () => {
      const order = await db.service_orders.get(orderId);
      if (!order) throw new Error('Ordem de serviço não encontrada.');

      const openCash = await db.cash_registers
        .where('company_id')
        .equals(companyId)
        .and((c) => c.status === 'open')
        .first();

      const updatedOrder: ServiceOrder = {
        ...order,
        payment_status: 'paid',
        payment_method: paymentMethod,
        status: order.status === 'completed' ? 'delivered' : order.status,
        completed_at: order.completed_at || now,
        delivered_at: order.delivered_at || now,
        updated_at: now,
      };

      const tx: FinancialTransaction = {
        id: createId(),
        company_id: companyId,
        cash_register_id: openCash?.id ?? null,
        tx_type: 'income',
        category: 'Ordem de Serviço',
        description: `Recebimento OS #${order.order_number} — ${order.customer_name}`,
        amount: order.grand_total,
        payment_method: paymentMethod,
        status: 'paid',
        due_date: today,
        paid_at: now,
        reference_type: 'service_order',
        reference_id: order.id,
        customer_id: order.customer_id ?? null,
        created_at: now,
        updated_at: now,
      };

      await db.service_orders.put(updatedOrder);
      await db.financial_transactions.add(tx);
      await enqueueMutation(companyId, 'service_orders', updatedOrder.id, 'upsert', { ...updatedOrder });
      await enqueueMutation(companyId, 'financial_transactions', tx.id, 'upsert', { ...tx });

      return updatedOrder;
    }
  );
}

// ----------------------------------------------------------------------------
// VENDAS E PDV
// ----------------------------------------------------------------------------

async function getNextSaleNumber(companyId: UUID): Promise<number> {
  const sales = await db.sales.where('company_id').equals(companyId).toArray();
  const max = sales.reduce((acc, s) => Math.max(acc, s.sale_number), 5000);
  return max + 1;
}

export interface CheckoutCartItem {
  product: Product;
  quantity: number;
  unitPrice: number;
}

export async function finalizePosSale(params: {
  companyId: UUID;
  customer?: Customer | null;
  sellerName?: string;
  items: CheckoutCartItem[];
  discountTotal: number;
  paymentMethod: PaymentMethod;
  amountPaid: number;
  notes?: string;
}): Promise<{ sale: Sale; items: SaleItem[] }> {
  const { companyId, customer, sellerName, items, discountTotal, paymentMethod, amountPaid, notes } = params;
  if (items.length === 0) throw new Error('Adicione ao menos um item ao carrinho.');

  const now = nowIso();
  const today = todayDateStr();
  const saleNumber = await getNextSaleNumber(companyId);

  const subtotal = roundMoney(items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0));
  const cleanDiscount = roundMoney(Math.max(0, Math.min(discountTotal, subtotal)));
  const grandTotal = roundMoney(Math.max(0, subtotal - cleanDiscount));
  const changeAmount =
    paymentMethod === 'cash' ? roundMoney(Math.max(0, amountPaid - grandTotal)) : 0;

  return db.transaction(
    'rw',
    [db.sales, db.sale_items, db.products, db.stock_movements, db.cash_registers, db.financial_transactions, db.sync_queue],
    async () => {
      const openCash = await db.cash_registers
        .where('company_id')
        .equals(companyId)
        .and((c) => c.status === 'open')
        .first();

      const sale: Sale = {
        id: createId(),
        company_id: companyId,
        sale_number: saleNumber,
        customer_id: customer?.id ?? null,
        customer_name: customer?.name || 'Consumidor Final',
        seller_name: sellerName || 'Operador PDV',
        subtotal,
        discount_total: cleanDiscount,
        grand_total: grandTotal,
        payment_method: paymentMethod,
        amount_paid: roundMoney(amountPaid || grandTotal),
        change_amount: changeAmount,
        status: 'completed',
        notes: notes || '',
        sold_at: now,
        created_at: now,
        updated_at: now,
      };

      await db.sales.add(sale);
      await enqueueMutation(companyId, 'sales', sale.id, 'upsert', { ...sale });

      const saleItems: SaleItem[] = [];

      for (const entry of items) {
        const lineTotal = roundMoney(entry.quantity * entry.unitPrice);
        const sItem: SaleItem = {
          id: createId(),
          company_id: companyId,
          sale_id: sale.id,
          product_id: entry.product.id,
          product_name: entry.product.name,
          sku: entry.product.sku,
          quantity: entry.quantity,
          unit_price: roundMoney(entry.unitPrice),
          cost_price: roundMoney(entry.product.cost_price),
          total_price: lineTotal,
          created_at: now,
          updated_at: now,
        };
        saleItems.push(sItem);
        await db.sale_items.add(sItem);
        await enqueueMutation(companyId, 'sale_items', sItem.id, 'upsert', { ...sItem });

        if (!entry.product.is_service) {
          const freshProd = (await db.products.get(entry.product.id)) || entry.product;
          const prevQty = Number(freshProd.stock_qty);
          const nextQty = Math.max(0, prevQty - entry.quantity);
          const updatedProd: Product = { ...freshProd, stock_qty: nextQty, updated_at: now };

          const movement: StockMovement = {
            id: createId(),
            company_id: companyId,
            product_id: freshProd.id,
            movement_type: 'sale',
            quantity: entry.quantity,
            previous_qty: prevQty,
            new_qty: nextQty,
            unit_cost: freshProd.cost_price,
            reference_id: sale.id,
            reason: `Venda PDV #${sale.sale_number}`,
            created_at: now,
            updated_at: now,
          };

          await db.products.put(updatedProd);
          await db.stock_movements.add(movement);
          await enqueueMutation(companyId, 'products', updatedProd.id, 'upsert', { ...updatedProd });
          await enqueueMutation(companyId, 'stock_movements', movement.id, 'upsert', { ...movement });
        }
      }

      const isPaidNow = paymentMethod !== 'credit_account';
      const tx: FinancialTransaction = {
        id: createId(),
        company_id: companyId,
        cash_register_id: openCash?.id ?? null,
        tx_type: 'income',
        category: 'Venda PDV',
        description: `Venda PDV #${sale.sale_number} — ${sale.customer_name}`,
        amount: grandTotal,
        payment_method: paymentMethod,
        status: isPaidNow ? 'paid' : 'pending',
        due_date: today,
        paid_at: isPaidNow ? now : null,
        reference_type: 'sale',
        reference_id: sale.id,
        customer_id: customer?.id ?? null,
        created_at: now,
        updated_at: now,
      };

      await db.financial_transactions.add(tx);
      await enqueueMutation(companyId, 'financial_transactions', tx.id, 'upsert', { ...tx });

      return { sale, items: saleItems };
    }
  );
}

export async function cancelPosSale(companyId: UUID, saleId: UUID): Promise<Sale> {
  const now = nowIso();
  return db.transaction(
    'rw',
    [db.sales, db.sale_items, db.products, db.stock_movements, db.financial_transactions, db.sync_queue],
    async () => {
      const sale = await db.sales.get(saleId);
      if (!sale) throw new Error('Venda não encontrada.');
      if (sale.status === 'canceled') return sale;

      const items = await db.sale_items.where('sale_id').equals(saleId).toArray();
      for (const item of items) {
        if (!item.product_id) continue;
        const product = await db.products.get(item.product_id);
        if (!product || product.is_service) continue;

        const prevQty = Number(product.stock_qty);
        const nextQty = prevQty + item.quantity;
        const updatedProduct: Product = { ...product, stock_qty: nextQty, updated_at: now };
        const movement: StockMovement = {
          id: createId(),
          company_id: companyId,
          product_id: product.id,
          movement_type: 'adjustment',
          quantity: item.quantity,
          previous_qty: prevQty,
          new_qty: nextQty,
          unit_cost: product.cost_price,
          reference_id: sale.id,
          reason: `Estorno Venda PDV #${sale.sale_number}`,
          created_at: now,
          updated_at: now,
        };
        await db.products.put(updatedProduct);
        await db.stock_movements.add(movement);
        await enqueueMutation(companyId, 'products', updatedProduct.id, 'upsert', { ...updatedProduct });
        await enqueueMutation(companyId, 'stock_movements', movement.id, 'upsert', { ...movement });
      }

      const linkedTxs = await db.financial_transactions
        .where('reference_id')
        .equals(saleId)
        .toArray();
      for (const tx of linkedTxs) {
        const canceledTx: FinancialTransaction = {
          ...tx,
          status: 'canceled',
          updated_at: now,
        };
        await db.financial_transactions.put(canceledTx);
        await enqueueMutation(companyId, 'financial_transactions', canceledTx.id, 'upsert', {
          ...canceledTx,
        });
      }

      const canceledSale: Sale = {
        ...sale,
        status: 'canceled',
        updated_at: now,
      };
      await db.sales.put(canceledSale);
      await enqueueMutation(companyId, 'sales', canceledSale.id, 'upsert', { ...canceledSale });
      return canceledSale;
    }
  );
}

// ----------------------------------------------------------------------------
// FINANCEIRO & CAIXA
// ----------------------------------------------------------------------------

export async function openCashRegister(
  companyId: UUID,
  operatorName: string,
  openingBalance: number,
  notes?: string
): Promise<CashRegister> {
  const now = nowIso();
  const record: CashRegister = {
    id: createId(),
    company_id: companyId,
    operator_name: operatorName.trim() || 'Operador',
    opening_balance: roundMoney(openingBalance),
    status: 'open',
    opened_at: now,
    notes: notes || '',
    created_at: now,
    updated_at: now,
  };

  await db.transaction('rw', [db.cash_registers, db.sync_queue], async () => {
    await db.cash_registers.add(record);
    await enqueueMutation(companyId, 'cash_registers', record.id, 'upsert', { ...record });
  });

  return record;
}

export async function closeCashRegister(
  companyId: UUID,
  registerId: UUID,
  closingBalance: number,
  expectedBalance: number,
  notes?: string
): Promise<CashRegister> {
  const now = nowIso();
  return db.transaction('rw', [db.cash_registers, db.sync_queue], async () => {
    const existing = await db.cash_registers.get(registerId);
    if (!existing) throw new Error('Caixa não encontrado.');

    const updated: CashRegister = {
      ...existing,
      closing_balance: roundMoney(closingBalance),
      expected_balance: roundMoney(expectedBalance),
      status: 'closed',
      closed_at: now,
      notes: notes || existing.notes,
      updated_at: now,
    };
    await db.cash_registers.put(updated);
    await enqueueMutation(companyId, 'cash_registers', updated.id, 'upsert', { ...updated });
    return updated;
  });
}

export async function saveFinancialTransaction(
  companyId: UUID,
  input: Omit<FinancialTransaction, 'id' | 'company_id' | 'created_at' | 'updated_at'> & { id?: UUID }
): Promise<FinancialTransaction> {
  const now = nowIso();
  const existing = input.id ? await db.financial_transactions.get(input.id) : undefined;
  const record: FinancialTransaction = {
    ...input,
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    amount: roundMoney(input.amount),
    paid_at: input.status === 'paid' ? input.paid_at || now : null,
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction('rw', [db.financial_transactions, db.sync_queue], async () => {
    await db.financial_transactions.put(record);
    await enqueueMutation(companyId, 'financial_transactions', record.id, 'upsert', { ...record });
  });

  return record;
}

// ----------------------------------------------------------------------------
// ASSINATURAS MENSAIS & COBRANÇA PIX
// ----------------------------------------------------------------------------

export async function saveSubscriptionPlan(
  companyId: UUID,
  input: Omit<SubscriptionPlan, 'id' | 'company_id' | 'created_at' | 'updated_at'> & { id?: UUID }
): Promise<SubscriptionPlan> {
  const now = nowIso();
  const existing = input.id ? await db.subscription_plans.get(input.id) : undefined;
  const plan: SubscriptionPlan = {
    ...input,
    id: existing?.id || input.id || createId(),
    company_id: companyId,
    monthly_price: roundMoney(input.monthly_price),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  await db.transaction('rw', [db.subscription_plans, db.sync_queue], async () => {
    await db.subscription_plans.put(plan);
    await enqueueMutation(companyId, 'subscription_plans', plan.id, 'upsert', { ...plan });
  });

  return plan;
}

export async function createSubscriptionWithPix(params: {
  company: Company;
  customer: Customer;
  plan: SubscriptionPlan;
  billingDay: number;
  notes?: string;
}): Promise<{ subscription: Subscription; charge: PixCharge }> {
  const { company, customer, plan, billingDay, notes } = params;
  const now = nowIso();
  const today = todayDateStr();
  const nextDue = addMonthsToDateStr(today, 0, billingDay);

  const sub: Subscription = {
    id: createId(),
    company_id: company.id,
    plan_id: plan.id,
    customer_id: customer.id,
    customer_name: customer.name,
    plan_name: plan.name,
    monthly_price: roundMoney(plan.monthly_price),
    billing_day: billingDay,
    status: 'active',
    next_due_date: nextDue,
    notes: notes || '',
    created_at: now,
    updated_at: now,
  };

  const pixKey = company.pix_key?.trim() || company.document?.replace(/\D/g, '') || '12345678000190';
  const txid = `SUB${Date.now().toString().slice(-8)}`;
  const brCode = buildPixBrCode({
    pixKey,
    merchantName: company.pix_merchant_name || company.trade_name || company.name,
    merchantCity: company.pix_merchant_city || company.city || 'SAO PAULO',
    amount: sub.monthly_price,
    txid,
    description: `Mensalidade ${plan.name}`.slice(0, 35),
  });

  const charge: PixCharge = {
    id: createId(),
    company_id: company.id,
    subscription_id: sub.id,
    customer_id: customer.id,
    txid,
    description: `Mensalidade ${plan.name} — ${customer.name}`,
    amount: sub.monthly_price,
    pix_key: pixKey,
    brcode_payload: brCode,
    status: 'pending',
    due_date: nextDue,
    created_at: now,
    updated_at: now,
  };

  await db.transaction('rw', [db.subscriptions, db.pix_charges, db.sync_queue], async () => {
    await db.subscriptions.add(sub);
    await db.pix_charges.add(charge);
    await enqueueMutation(company.id, 'subscriptions', sub.id, 'upsert', { ...sub });
    await enqueueMutation(company.id, 'pix_charges', charge.id, 'upsert', { ...charge });
  });

  return { subscription: sub, charge };
}

export async function generatePixChargeForSubscription(
  company: Company,
  sub: Subscription
): Promise<PixCharge> {
  const now = nowIso();
  const pixKey = company.pix_key?.trim() || company.document?.replace(/\D/g, '') || '12345678000190';
  const txid = `PIX${Date.now().toString().slice(-8)}`;
  const brCode = buildPixBrCode({
    pixKey,
    merchantName: company.pix_merchant_name || company.trade_name || company.name,
    merchantCity: company.pix_merchant_city || company.city || 'SAO PAULO',
    amount: sub.monthly_price,
    txid,
    description: `Assinatura ${sub.plan_name}`.slice(0, 35),
  });

  const charge: PixCharge = {
    id: createId(),
    company_id: company.id,
    subscription_id: sub.id,
    customer_id: sub.customer_id,
    txid,
    description: `Mensalidade ${sub.plan_name} — ${sub.customer_name}`,
    amount: sub.monthly_price,
    pix_key: pixKey,
    brcode_payload: brCode,
    status: 'pending',
    due_date: sub.next_due_date,
    created_at: now,
    updated_at: now,
  };

  await db.transaction('rw', [db.pix_charges, db.sync_queue], async () => {
    await db.pix_charges.add(charge);
    await enqueueMutation(company.id, 'pix_charges', charge.id, 'upsert', { ...charge });
  });

  return charge;
}

export async function confirmPixChargePayment(
  companyId: UUID,
  chargeId: UUID
): Promise<PixCharge> {
  const now = nowIso();
  const today = todayDateStr();

  return db.transaction(
    'rw',
    [db.pix_charges, db.subscriptions, db.financial_transactions, db.cash_registers, db.sync_queue],
    async () => {
      const charge = await db.pix_charges.get(chargeId);
      if (!charge) throw new Error('Cobrança PIX não encontrada.');
      if (charge.status === 'paid') return charge;

      const updatedCharge: PixCharge = {
        ...charge,
        status: 'paid',
        paid_at: now,
        updated_at: now,
      };
      await db.pix_charges.put(updatedCharge);
      await enqueueMutation(companyId, 'pix_charges', updatedCharge.id, 'upsert', { ...updatedCharge });

      if (charge.subscription_id) {
        const sub = await db.subscriptions.get(charge.subscription_id);
        if (sub) {
          const updatedSub: Subscription = {
            ...sub,
            status: 'active',
            last_paid_at: now,
            next_due_date: addMonthsToDateStr(sub.next_due_date, 1, sub.billing_day),
            updated_at: now,
          };
          await db.subscriptions.put(updatedSub);
          await enqueueMutation(companyId, 'subscriptions', updatedSub.id, 'upsert', { ...updatedSub });
        }
      }

      const openCash = await db.cash_registers
        .where('company_id')
        .equals(companyId)
        .and((c) => c.status === 'open')
        .first();

      const tx: FinancialTransaction = {
        id: createId(),
        company_id: companyId,
        cash_register_id: openCash?.id ?? null,
        tx_type: 'income',
        category: 'Assinatura Mensal PIX',
        description: `${charge.description} (${charge.txid})`,
        amount: charge.amount,
        payment_method: 'pix',
        status: 'paid',
        due_date: today,
        paid_at: now,
        reference_type: 'subscription',
        reference_id: charge.subscription_id ?? charge.id,
        customer_id: charge.customer_id ?? null,
        created_at: now,
        updated_at: now,
      };
      await db.financial_transactions.add(tx);
      await enqueueMutation(companyId, 'financial_transactions', tx.id, 'upsert', { ...tx });

      return updatedCharge;
    }
  );
}

// ----------------------------------------------------------------------------
// IMPORTAÇÃO DE DADOS DE OUTROS SISTEMAS
// ----------------------------------------------------------------------------

export async function recordImportBatch(
  companyId: UUID,
  batchInput: Omit<ImportBatch, 'id' | 'company_id' | 'created_at' | 'updated_at'>
): Promise<ImportBatch> {
  const now = nowIso();
  const batch: ImportBatch = {
    ...batchInput,
    id: createId(),
    company_id: companyId,
    created_at: now,
    updated_at: now,
  };
  await db.transaction('rw', [db.import_batches, db.sync_queue], async () => {
    await db.import_batches.add(batch);
    await enqueueMutation(companyId, 'import_batches', batch.id, 'upsert', { ...batch });
  });
  return batch;
}

export async function importNormalizedRecords(params: {
  companyId: UUID;
  entityType: ImportEntityType;
  sourceName: string;
  fileName: string;
  records: Record<string, string>[];
}): Promise<ImportBatch> {
  const { companyId, entityType, sourceName, fileName, records } = params;
  const now = nowIso();
  let imported = 0;
  let errors = 0;

  await db.transaction(
    'rw',
    [db.customers, db.suppliers, db.products, db.service_orders, db.import_batches, db.sync_queue],
    async () => {
      let nextOsNum = entityType === 'service_orders' ? await getNextOrderNumber(companyId) : 1000;

      for (const row of records) {
        try {
          if (entityType === 'customers') {
            if (!row.name?.trim()) {
              errors++;
              continue;
            }
            const docClean = row.document || '';
            const personType =
              row.person_type?.toLowerCase().includes('j') || docClean.replace(/\D/g, '').length > 11
                ? 'pj'
                : 'pf';
            const rec: Customer = {
              id: createId(),
              company_id: companyId,
              person_type: personType,
              name: row.name.trim(),
              document: docClean,
              phone: row.phone || '',
              email: row.email || '',
              address: row.address || '',
              city: row.city || '',
              state: row.state || '',
              notes: row.notes || `Importado de ${sourceName}`,
              is_active: true,
              created_at: now,
              updated_at: now,
            };
            await db.customers.add(rec);
            await enqueueMutation(companyId, 'customers', rec.id, 'upsert', { ...rec });
            imported++;
          } else if (entityType === 'suppliers') {
            if (!row.name?.trim()) {
              errors++;
              continue;
            }
            const rec: Supplier = {
              id: createId(),
              company_id: companyId,
              name: row.name.trim(),
              trade_name: row.trade_name || '',
              document: row.document || '',
              phone: row.phone || '',
              email: row.email || '',
              contact_name: row.contact_name || '',
              category: row.category || 'Geral',
              address: row.address || '',
              notes: `Importado de ${sourceName}`,
              is_active: true,
              created_at: now,
              updated_at: now,
            };
            await db.suppliers.add(rec);
            await enqueueMutation(companyId, 'suppliers', rec.id, 'upsert', { ...rec });
            imported++;
          } else if (entityType === 'products') {
            if (!row.name?.trim()) {
              errors++;
              continue;
            }
            const rec: Product = {
              id: createId(),
              company_id: companyId,
              sku: row.sku?.trim() || `IMP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
              barcode: row.barcode || '',
              name: row.name.trim(),
              category: row.category || 'Importados',
              brand: row.brand || '',
              unit: row.unit || 'UN',
              cost_price: roundMoney(parsePtBrNumber(row.cost_price)),
              sale_price: roundMoney(parsePtBrNumber(row.sale_price)),
              stock_qty: parsePtBrNumber(row.stock_qty),
              min_stock_qty: parsePtBrNumber(row.min_stock_qty),
              ncm: row.ncm || '',
              is_service: false,
              is_active: true,
              created_at: now,
              updated_at: now,
            };
            await db.products.add(rec);
            await enqueueMutation(companyId, 'products', rec.id, 'upsert', { ...rec });
            imported++;
          } else if (entityType === 'service_orders') {
            if (!row.customer_name?.trim() || !row.reported_issue?.trim()) {
              errors++;
              continue;
            }
            const total = roundMoney(parsePtBrNumber(row.grand_total));
            const rec: ServiceOrder = {
              id: createId(),
              company_id: companyId,
              order_number: nextOsNum++,
              customer_name: row.customer_name.trim(),
              customer_phone: row.customer_phone || '',
              technician_name: row.technician_name || 'Importado',
              equipment_type: row.equipment_type || 'Equipamento',
              brand_model: row.brand_model || 'Não informado',
              serial_number: row.serial_number || '',
              entry_checklist: {
                powers_on: true,
                screen_intact: true,
                charger_included: false,
                battery_included: false,
                backup_requested: false,
              },
              reported_issue: row.reported_issue.trim(),
              technical_diagnosis: row.technical_diagnosis || '',
              priority: 'normal',
              status: 'open',
              labor_total: total,
              parts_total: 0,
              discount_total: 0,
              grand_total: total,
              warranty_days: 90,
              payment_status: 'pending',
              opened_at: now,
              created_at: now,
              updated_at: now,
            };
            await db.service_orders.add(rec);
            await enqueueMutation(companyId, 'service_orders', rec.id, 'upsert', { ...rec });
            imported++;
          }
        } catch {
          errors++;
        }
      }
    }
  );

  return recordImportBatch(companyId, {
    entity_type: entityType,
    source_name: sourceName,
    file_name: fileName,
    total_rows: records.length,
    imported_rows: imported,
    error_rows: errors,
    status: errors === 0 ? 'completed' : imported > 0 ? 'partial' : 'failed',
  });
}
