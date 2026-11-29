export type UUID = string;

export type CompanyRole = 'owner' | 'admin' | 'technician' | 'cashier' | 'viewer';
export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'evp';

export interface Company {
  id: UUID;
  name: string;
  trade_name?: string;
  document?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pix_key?: string;
  pix_key_type?: PixKeyType;
  pix_merchant_name?: string;
  pix_merchant_city?: string;
  os_warranty_days: number;
  receipt_footer?: string;
  saas_plan: string;
  saas_status: 'trial' | 'active' | 'past_due' | 'canceled';
  created_at: string;
  updated_at: string;
}

export interface CompanyMember {
  id: UUID;
  company_id: UUID;
  user_id?: UUID | null;
  role: CompanyRole;
  display_name: string;
  email?: string;
  phone?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: UUID;
  company_id: UUID;
  person_type: 'pf' | 'pj';
  name: string;
  document?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Supplier {
  id: UUID;
  company_id: UUID;
  name: string;
  trade_name?: string;
  document?: string;
  phone?: string;
  email?: string;
  contact_name?: string;
  address?: string;
  category?: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: UUID;
  company_id: UUID;
  supplier_id?: UUID | null;
  sku: string;
  barcode?: string;
  name: string;
  category: string;
  brand?: string;
  unit: string;
  cost_price: number;
  sale_price: number;
  stock_qty: number;
  min_stock_qty: number;
  location?: string;
  ncm?: string;
  image_url?: string;
  is_service: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type StockMovementType = 'in' | 'out' | 'adjustment' | 'sale' | 'service_order' | 'import';

export interface StockMovement {
  id: UUID;
  company_id: UUID;
  product_id: UUID;
  movement_type: StockMovementType;
  quantity: number;
  previous_qty: number;
  new_qty: number;
  unit_cost: number;
  reference_id?: UUID | null;
  reason?: string;
  created_at: string;
  updated_at: string;
}

export type ServiceOrderStatus =
  | 'open'
  | 'diagnosing'
  | 'waiting_approval'
  | 'waiting_parts'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'delivered'
  | 'canceled';

export type ServiceOrderPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface EntryChecklist {
  powers_on: boolean;
  screen_intact: boolean;
  charger_included: boolean;
  battery_included: boolean;
  backup_requested: boolean;
}

export interface EquipmentPhoto {
  id: UUID;
  data_url: string;
  caption?: string;
  taken_at: string;
}

export interface ServiceOrderUpdate {
  id: UUID;
  status: ServiceOrderStatus;
  message: string;
  created_at: string;
}

export interface ServiceOrder {
  id: UUID;
  company_id: UUID;
  order_number: number;
  tracking_token?: string;
  customer_id?: UUID | null;
  customer_name: string;
  customer_phone?: string;
  technician_name?: string;
  equipment_type: string;
  brand_model: string;
  serial_number?: string;
  accessories?: string;
  entry_checklist: EntryChecklist;
  photos?: EquipmentPhoto[];
  public_updates?: ServiceOrderUpdate[];
  reported_issue: string;
  technical_diagnosis?: string;
  solution_applied?: string;
  priority: ServiceOrderPriority;
  status: ServiceOrderStatus;
  labor_total: number;
  parts_total: number;
  discount_total: number;
  grand_total: number;
  warranty_days: number;
  payment_status: 'pending' | 'paid' | 'partial';
  payment_method?: PaymentMethod;
  opened_at: string;
  completed_at?: string | null;
  delivered_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServiceOrderItem {
  id: UUID;
  company_id: UUID;
  service_order_id: UUID;
  product_id?: UUID | null;
  item_type: 'part' | 'service';
  description: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  created_at: string;
  updated_at: string;
}

export type PaymentMethod = 'cash' | 'pix' | 'credit_card' | 'debit_card' | 'credit_account' | 'mixed';

export interface Sale {
  id: UUID;
  company_id: UUID;
  sale_number: number;
  customer_id?: UUID | null;
  customer_name: string;
  seller_name?: string;
  subtotal: number;
  discount_total: number;
  grand_total: number;
  payment_method: PaymentMethod;
  amount_paid: number;
  change_amount: number;
  status: 'completed' | 'canceled' | 'pending';
  notes?: string;
  sold_at: string;
  created_at: string;
  updated_at: string;
}

export interface SaleItem {
  id: UUID;
  company_id: UUID;
  sale_id: UUID;
  product_id?: UUID | null;
  product_name: string;
  sku?: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  total_price: number;
  created_at: string;
  updated_at: string;
}

export interface CashRegister {
  id: UUID;
  company_id: UUID;
  operator_name: string;
  opening_balance: number;
  closing_balance?: number | null;
  expected_balance?: number | null;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at?: string | null;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface FinancialTransaction {
  id: UUID;
  company_id: UUID;
  cash_register_id?: UUID | null;
  tx_type: 'income' | 'expense';
  category: string;
  description: string;
  amount: number;
  payment_method: PaymentMethod | string;
  status: 'pending' | 'paid' | 'overdue' | 'canceled';
  due_date: string;
  paid_at?: string | null;
  reference_type?: 'sale' | 'service_order' | 'subscription' | 'manual' | 'purchase';
  reference_id?: UUID | null;
  customer_id?: UUID | null;
  supplier_id?: UUID | null;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionPlan {
  id: UUID;
  company_id: UUID;
  name: string;
  description?: string;
  monthly_price: number;
  billing_cycle: 'monthly' | 'quarterly' | 'yearly';
  included_visits: number;
  sla_hours: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subscription {
  id: UUID;
  company_id: UUID;
  plan_id: UUID;
  customer_id: UUID;
  customer_name: string;
  plan_name: string;
  monthly_price: number;
  billing_day: number;
  status: 'active' | 'past_due' | 'paused' | 'canceled';
  next_due_date: string;
  last_paid_at?: string | null;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface PixCharge {
  id: UUID;
  company_id: UUID;
  subscription_id?: UUID | null;
  customer_id?: UUID | null;
  txid: string;
  description: string;
  amount: number;
  pix_key: string;
  brcode_payload: string;
  status: 'pending' | 'paid' | 'expired' | 'canceled';
  due_date: string;
  paid_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type ImportEntityType = 'customers' | 'suppliers' | 'products' | 'service_orders';

export interface ImportBatch {
  id: UUID;
  company_id: UUID;
  entity_type: ImportEntityType;
  source_name: string;
  file_name: string;
  total_rows: number;
  imported_rows: number;
  error_rows: number;
  status: 'completed' | 'partial' | 'failed';
  created_at: string;
  updated_at: string;
}

export type SyncTableName =
  | 'companies'
  | 'customers'
  | 'suppliers'
  | 'products'
  | 'stock_movements'
  | 'service_orders'
  | 'service_order_items'
  | 'sales'
  | 'sale_items'
  | 'cash_registers'
  | 'financial_transactions'
  | 'subscription_plans'
  | 'subscriptions'
  | 'pix_charges'
  | 'import_batches';

export interface SyncQueueItem {
  id?: number;
  company_id: UUID;
  table_name: SyncTableName;
  record_id: UUID;
  operation: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  status: 'pending' | 'syncing' | 'error';
  retry_count: number;
  last_error?: string;
  created_at: string;
}

export interface SyncMeta {
  key: string;
  value: string;
}

export type AppRoute =
  | 'dashboard'
  | 'service-orders'
  | 'pos'
  | 'products'
  | 'customers'
  | 'suppliers'
  | 'finance'
  | 'reports'
  | 'subscriptions'
  | 'import'
  | 'settings';
