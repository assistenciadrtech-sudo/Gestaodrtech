import Dexie, { type Table } from 'dexie';
import type {
  CashRegister,
  Company,
  CompanyMember,
  Customer,
  FinancialTransaction,
  ImportBatch,
  PixCharge,
  Product,
  Sale,
  SaleItem,
  ServiceOrder,
  ServiceOrderItem,
  StockMovement,
  Subscription,
  SubscriptionPlan,
  Supplier,
  SyncMeta,
  SyncQueueItem,
} from '@/types/domain';

export class GestaoTechDB extends Dexie {
  companies!: Table<Company, string>;
  company_members!: Table<CompanyMember, string>;
  customers!: Table<Customer, string>;
  suppliers!: Table<Supplier, string>;
  products!: Table<Product, string>;
  stock_movements!: Table<StockMovement, string>;
  service_orders!: Table<ServiceOrder, string>;
  service_order_items!: Table<ServiceOrderItem, string>;
  sales!: Table<Sale, string>;
  sale_items!: Table<SaleItem, string>;
  cash_registers!: Table<CashRegister, string>;
  financial_transactions!: Table<FinancialTransaction, string>;
  subscription_plans!: Table<SubscriptionPlan, string>;
  subscriptions!: Table<Subscription, string>;
  pix_charges!: Table<PixCharge, string>;
  import_batches!: Table<ImportBatch, string>;
  sync_queue!: Table<SyncQueueItem, number>;
  sync_meta!: Table<SyncMeta, string>;

  constructor() {
    super('gestaotech_erp_db');

    this.version(1).stores({
      companies: 'id, name, document, updated_at',
      customers: 'id, company_id, name, document, phone, is_active, updated_at',
      suppliers: 'id, company_id, name, document, is_active, updated_at',
      products: 'id, company_id, sku, barcode, name, category, is_active, updated_at',
      stock_movements: 'id, company_id, product_id, movement_type, created_at',
      service_orders: 'id, company_id, order_number, customer_id, status, priority, opened_at, updated_at',
      service_order_items: 'id, company_id, service_order_id, product_id',
      sales: 'id, company_id, sale_number, customer_id, status, sold_at, updated_at',
      sale_items: 'id, company_id, sale_id, product_id',
      cash_registers: 'id, company_id, status, opened_at',
      financial_transactions: 'id, company_id, tx_type, status, due_date, reference_id, updated_at',
      subscription_plans: 'id, company_id, name, is_active',
      subscriptions: 'id, company_id, plan_id, customer_id, status, next_due_date',
      pix_charges: 'id, company_id, subscription_id, txid, status, due_date',
      import_batches: 'id, company_id, entity_type, created_at',
      sync_queue: '++id, company_id, table_name, record_id, status, created_at',
      sync_meta: 'key',
    });

    this.version(2).stores({
      company_members: 'id, company_id, user_id, role, is_active, updated_at',
    });

    this.version(3).stores({
      service_orders:
        'id, company_id, order_number, tracking_token, customer_id, status, priority, opened_at, updated_at',
    });
  }
}

export const db = new GestaoTechDB();
