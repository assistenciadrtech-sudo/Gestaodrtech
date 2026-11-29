-- ============================================================================
-- GestãoTech ERP — PostgreSQL / Supabase Multi-Tenant Schema
-- Arquitetura preparada para múltiplas empresas (SaaS / Multi-tenant)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. FUNÇÕES UTILITÁRIAS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. NÚCLEO MULTI-EMPRESA (TENANTS & MEMBROS)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  trade_name TEXT,
  document TEXT, -- CNPJ / CPF
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pix_key TEXT,
  pix_key_type TEXT CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'evp')),
  pix_merchant_name TEXT,
  pix_merchant_city TEXT,
  os_warranty_days INTEGER NOT NULL DEFAULT 90,
  receipt_footer TEXT DEFAULT 'Obrigado pela preferência!',
  saas_plan TEXT NOT NULL DEFAULT 'starter',
  saas_status TEXT NOT NULL DEFAULT 'active' CHECK (saas_status IN ('trial', 'active', 'past_due', 'canceled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.company_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'technician' CHECK (role IN ('owner', 'admin', 'technician', 'cashier', 'viewer')),
  display_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, user_id)
);

CREATE OR REPLACE FUNCTION public.is_company_member(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_members cm
    WHERE cm.company_id = target_company_id
      AND cm.user_id = auth.uid()
      AND cm.is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_company_role(target_company_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.company_members cm
    WHERE cm.company_id = target_company_id
      AND cm.user_id = auth.uid()
      AND cm.is_active = TRUE
      AND cm.role = ANY(allowed_roles)
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. CLIENTES E FORNECEDORES
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  person_type TEXT NOT NULL DEFAULT 'pf' CHECK (person_type IN ('pf', 'pj')),
  name TEXT NOT NULL,
  document TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trade_name TEXT,
  document TEXT,
  phone TEXT,
  email TEXT,
  contact_name TEXT,
  address TEXT,
  category TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. PRODUTOS E ESTOQUE
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  sku TEXT NOT NULL,
  barcode TEXT,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  brand TEXT,
  unit TEXT NOT NULL DEFAULT 'UN',
  cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sale_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  stock_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  min_stock_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  location TEXT,
  ncm TEXT,
  image_url TEXT,
  is_service BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, sku)
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out', 'adjustment', 'sale', 'service_order', 'import')),
  quantity NUMERIC(12, 3) NOT NULL,
  previous_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  new_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  unit_cost NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reference_id UUID,
  reason TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. ORDENS DE SERVIÇO (ASSISTÊNCIA TÉCNICA)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.service_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_number INTEGER NOT NULL,
  tracking_token TEXT UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  technician_name TEXT,
  equipment_type TEXT NOT NULL,
  brand_model TEXT NOT NULL,
  serial_number TEXT,
  accessories TEXT,
  entry_checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  public_updates JSONB NOT NULL DEFAULT '[]'::jsonb,
  reported_issue TEXT NOT NULL,
  technical_diagnosis TEXT,
  solution_applied TEXT,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'diagnosing', 'waiting_approval', 'waiting_parts', 'approved', 'in_progress', 'completed', 'delivered', 'canceled')
  ),
  labor_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  parts_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  warranty_days INTEGER NOT NULL DEFAULT 90,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'partial')),
  payment_method TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, order_number)
);

CREATE TABLE IF NOT EXISTS public.service_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  service_order_id UUID NOT NULL REFERENCES public.service_orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('part', 'service')),
  description TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 1,
  unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. VENDAS E PDV
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_number INTEGER NOT NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT 'Consumidor Final',
  seller_name TEXT,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'pix', 'credit_card', 'debit_card', 'credit_account', 'mixed')),
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0,
  change_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'canceled', 'pending')),
  notes TEXT,
  sold_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, sale_number)
);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  sku TEXT,
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 1,
  unit_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cost_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_price NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. FINANCEIRO E FLUXO DE CAIXA
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.cash_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  operator_name TEXT NOT NULL,
  opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  closing_balance NUMERIC(12, 2),
  expected_balance NUMERIC(12, 2),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  cash_register_id UUID REFERENCES public.cash_registers(id) ON DELETE SET NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('income', 'expense')),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'pix',
  status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending', 'paid', 'overdue', 'canceled')),
  due_date DATE NOT NULL DEFAULT CURRENT_DATE,
  paid_at TIMESTAMPTZ,
  reference_type TEXT CHECK (reference_type IN ('sale', 'service_order', 'subscription', 'manual', 'purchase')),
  reference_id UUID,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. ASSINATURAS MENSAIS & COBRANÇA PIX
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  monthly_price NUMERIC(12, 2) NOT NULL,
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'quarterly', 'yearly')),
  included_visits INTEGER NOT NULL DEFAULT 1,
  sla_hours INTEGER NOT NULL DEFAULT 24,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  plan_name TEXT NOT NULL,
  monthly_price NUMERIC(12, 2) NOT NULL,
  billing_day INTEGER NOT NULL DEFAULT 10 CHECK (billing_day BETWEEN 1 AND 28),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'paused', 'canceled')),
  next_due_date DATE NOT NULL,
  last_paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.pix_charges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  txid TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  pix_key TEXT NOT NULL,
  brcode_payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'expired', 'canceled')),
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (company_id, txid)
);

-- ----------------------------------------------------------------------------
-- 9. HISTÓRICO DE IMPORTAÇÕES DE OUTROS SISTEMAS
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('customers', 'suppliers', 'products', 'service_orders')),
  source_name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  imported_rows INTEGER NOT NULL DEFAULT 0,
  error_rows INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'partial', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 10. ÍNDICES DE PERFORMANCE & SINCRONIZAÇÃO OFFLINE
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_company_members_user ON public.company_members(user_id);
CREATE INDEX IF NOT EXISTS idx_customers_company_updated ON public.customers(company_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_suppliers_company_updated ON public.suppliers(company_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_products_company_updated ON public.products(company_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_products_barcode ON public.products(company_id, barcode);
CREATE INDEX IF NOT EXISTS idx_stock_movements_company_product ON public.stock_movements(company_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_orders_company_status ON public.service_orders(company_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_company_sold_at ON public.sales(company_id, sold_at DESC);
CREATE INDEX IF NOT EXISTS idx_financial_company_due ON public.financial_transactions(company_id, due_date DESC, status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_company_status ON public.subscriptions(company_id, status, next_due_date);
CREATE INDEX IF NOT EXISTS idx_pix_charges_company_status ON public.pix_charges(company_id, status, due_date);

-- ----------------------------------------------------------------------------
-- 11. TRIGGERS DE UPDATED_AT
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'companies', 'company_members', 'customers', 'suppliers', 'products',
    'stock_movements', 'service_orders', 'service_order_items', 'sales',
    'sale_items', 'cash_registers', 'financial_transactions',
    'subscription_plans', 'subscriptions', 'pix_charges', 'import_batches'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 12. ROW LEVEL SECURITY (RLS) MULTI-EMPRESA
-- ----------------------------------------------------------------------------

ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pix_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_batches ENABLE ROW LEVEL SECURITY;

-- Companies policies
CREATE POLICY "companies_select_member" ON public.companies
  FOR SELECT USING (public.is_company_member(id));
CREATE POLICY "companies_insert_authenticated" ON public.companies
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "companies_update_admin" ON public.companies
  FOR UPDATE USING (public.has_company_role(id, ARRAY['owner', 'admin']));

-- Company members policies
CREATE POLICY "members_select_own_or_company" ON public.company_members
  FOR SELECT USING (user_id = auth.uid() OR public.is_company_member(company_id));
CREATE POLICY "members_insert_first_owner_or_admin" ON public.company_members
  FOR INSERT WITH CHECK (
    public.has_company_role(company_id, ARRAY['owner', 'admin'])
    OR (
      user_id = auth.uid()
      AND role = 'owner'
      AND NOT EXISTS (
        SELECT 1 FROM public.company_members cm WHERE cm.company_id = company_members.company_id
      )
    )
  );
CREATE POLICY "members_update_admin" ON public.company_members
  FOR UPDATE USING (public.has_company_role(company_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_company_role(company_id, ARRAY['owner', 'admin']));
CREATE POLICY "members_delete_admin" ON public.company_members
  FOR DELETE USING (public.has_company_role(company_id, ARRAY['owner', 'admin']));

-- Operational tables: accessible to active company members (technician/cashier/admin/owner)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'customers', 'products', 'stock_movements',
    'service_orders', 'service_order_items', 'sales', 'sale_items'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_company_member(company_id));',
      tbl || '_tenant_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.has_company_role(company_id, ARRAY[''owner'', ''admin'', ''technician'', ''cashier'']));',
      tbl || '_tenant_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.has_company_role(company_id, ARRAY[''owner'', ''admin'', ''technician'', ''cashier''])) WITH CHECK (public.has_company_role(company_id, ARRAY[''owner'', ''admin'', ''technician'', ''cashier'']));',
      tbl || '_tenant_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (public.has_company_role(company_id, ARRAY[''owner'', ''admin'']));',
      tbl || '_tenant_delete', tbl
    );
  END LOOP;
END;
$$;

-- Financial & administrative tables: restricted to owner & admin
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'suppliers', 'cash_registers', 'subscription_plans',
    'subscriptions', 'pix_charges', 'import_batches'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (public.has_company_role(company_id, ARRAY[''owner'', ''admin'']));',
      tbl || '_admin_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.has_company_role(company_id, ARRAY[''owner'', ''admin'']));',
      tbl || '_admin_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.has_company_role(company_id, ARRAY[''owner'', ''admin''])) WITH CHECK (public.has_company_role(company_id, ARRAY[''owner'', ''admin'']));',
      tbl || '_admin_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (public.has_company_role(company_id, ARRAY[''owner'', ''admin'']));',
      tbl || '_admin_delete', tbl
    );
  END LOOP;
END;
$$;

-- Financial transactions: only owner/admin can read/update/delete; cashier/technician can append POS/OS settlements
CREATE POLICY "financial_transactions_admin_select" ON public.financial_transactions
  FOR SELECT USING (public.has_company_role(company_id, ARRAY['owner', 'admin']));
CREATE POLICY "financial_transactions_role_insert" ON public.financial_transactions
  FOR INSERT WITH CHECK (
    public.has_company_role(company_id, ARRAY['owner', 'admin'])
    OR (
      public.has_company_role(company_id, ARRAY['cashier', 'technician'])
      AND reference_type IN ('sale', 'service_order')
    )
  );
CREATE POLICY "financial_transactions_admin_update" ON public.financial_transactions
  FOR UPDATE USING (public.has_company_role(company_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_company_role(company_id, ARRAY['owner', 'admin']));
CREATE POLICY "financial_transactions_admin_delete" ON public.financial_transactions
  FOR DELETE USING (public.has_company_role(company_id, ARRAY['owner', 'admin']));

-- ----------------------------------------------------------------------------
-- 13. PORTAL PÚBLICO DE ACOMPANHAMENTO DE OS PELO CLIENTE (POR TOKEN)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_service_order_tracking(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_company RECORD;
  v_items JSONB;
BEGIN
  SELECT * INTO v_order
  FROM public.service_orders
  WHERE tracking_token = p_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT name, trade_name, phone, address, city, state, pix_key, pix_merchant_name, pix_merchant_city
  INTO v_company
  FROM public.companies
  WHERE id = v_order.company_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'item_type', item_type,
    'description', description,
    'quantity', quantity,
    'unit_price', unit_price,
    'total_price', total_price
  )), '[]'::jsonb)
  INTO v_items
  FROM public.service_order_items
  WHERE service_order_id = v_order.id;

  RETURN jsonb_build_object(
    'company', jsonb_build_object(
      'name', COALESCE(v_company.trade_name, v_company.name),
      'phone', v_company.phone,
      'address', v_company.address,
      'city', v_company.city,
      'state', v_company.state,
      'pix_key', v_company.pix_key,
      'pix_merchant_name', v_company.pix_merchant_name,
      'pix_merchant_city', v_company.pix_merchant_city
    ),
    'order', jsonb_build_object(
      'order_number', v_order.order_number,
      'tracking_token', v_order.tracking_token,
      'customer_name', v_order.customer_name,
      'equipment_type', v_order.equipment_type,
      'brand_model', v_order.brand_model,
      'serial_number', v_order.serial_number,
      'reported_issue', v_order.reported_issue,
      'technical_diagnosis', v_order.technical_diagnosis,
      'solution_applied', v_order.solution_applied,
      'status', v_order.status,
      'grand_total', v_order.grand_total,
      'warranty_days', v_order.warranty_days,
      'payment_status', v_order.payment_status,
      'opened_at', v_order.opened_at,
      'completed_at', v_order.completed_at,
      'delivered_at', v_order.delivered_at,
      'photos', v_order.photos,
      'public_updates', v_order.public_updates
    ),
    'items', v_items
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_service_order_tracking(TEXT) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 14. ONBOARDING MULTI-EMPRESA (CRIA EMPRESA + VINCULA PROPRIETÁRIO ATOMICAMENTE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_company_with_owner(
  p_name TEXT,
  p_trade_name TEXT DEFAULT NULL,
  p_document TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_display_name TEXT DEFAULT 'Proprietário'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_company public.companies%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  INSERT INTO public.companies (
    name,
    trade_name,
    document,
    city,
    pix_merchant_name,
    pix_merchant_city
  )
  VALUES (
    TRIM(p_name),
    COALESCE(NULLIF(TRIM(p_trade_name), ''), TRIM(p_name)),
    NULLIF(TRIM(p_document), ''),
    NULLIF(TRIM(p_city), ''),
    LEFT(UPPER(REGEXP_REPLACE(COALESCE(NULLIF(TRIM(p_trade_name), ''), TRIM(p_name)), '[^a-zA-Z0-9 ]', '', 'g')), 25),
    LEFT(UPPER(COALESCE(NULLIF(TRIM(p_city), ''), 'SAO PAULO')), 15)
  )
  RETURNING * INTO v_company;

  INSERT INTO public.company_members (
    company_id,
    user_id,
    role,
    display_name,
    is_active
  )
  VALUES (
    v_company.id,
    v_uid,
    'owner',
    COALESCE(NULLIF(TRIM(p_display_name), ''), 'Proprietário'),
    TRUE
  );

  RETURN to_jsonb(v_company);
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_company_with_owner(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
