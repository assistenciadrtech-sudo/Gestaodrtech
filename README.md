# GestãoTech ERP — Assistência Técnica & Loja de Informática

Sistema profissional de gestão comercial preparado para **operação multi-empresa (SaaS / multi-tenant)** com arquitetura **Offline-First (PWA + IndexedDB + Supabase/PostgreSQL)**.

## Stack Tecnológica

- **Frontend:** React + TypeScript + Vite + Tailwind CSS
- **Banco Local (Offline-First):** IndexedDB via `dexie` + fila de mutações (`sync_queue`)
- **Backend & Nuvem:** Supabase + PostgreSQL com isolamento multi-tenant via `company_id` e Row Level Security (RLS)
- **PWA:** `vite-plugin-pwa` (Workbox cache para ativos e modo offline)
- **Cobrança PIX:** Gerador oficial de BR Code EMV (Padrão BACEN + CRC16-CCITT) + QR Code offline

## Módulos Implementados

1. **Visão Geral (`DashboardPage`)**: KPIs em tempo real de receitas, OS abertas, MRR de assinaturas PIX e alertas de estoque baixo.
2. **Ordens de Serviço (`ServiceOrdersPage`)**: Abertura, checklist de entrada, diagnóstico técnico, adição de peças (com baixa automática de estoque) e serviços, recebimento no caixa e impressão.
3. **Vendas e PDV (`PosPage`)**: Busca por nome/SKU/código de barras, carrinho, descontos, pagamento em Dinheiro (com cálculo de troco), Cartão e PIX (QR Code gerado na hora), baixa automática de estoque e cupom imprimível.
4. **Produtos e Estoque (`ProductsPage`)**: Catálogo completo com margem de lucro, estoque mínimo e histórico auditável de movimentações.
5. **Clientes e Fornecedores (`CustomersPage`, `SuppliersPage`)**: Cadastros PF/PJ completos com histórico de OS.
6. **Financeiro e Fluxo de Caixa (`FinancePage`)**: Abertura e fechamento de caixa diário, contas a pagar/receber, baixa de títulos e lançamentos manuais.
7. **Assinaturas Mensais PIX (`SubscriptionsPixPage`)**: Planos recorrentes, contratos ativos, geração de QR Code PIX mensal e baixa automática no fluxo de caixa.
8. **Relatórios (`ReportsPage`)**: DRE simplificada por período, receitas por categoria/forma de pagamento, ranking de produtos mais vendidos com lucro bruto, OS por status e exportação CSV.
9. **Importador de Dados (`ImportPage`)**: Importação de planilhas/arquivos CSV, JSON ou XML de outros sistemas com auto-mapeamento de colunas, pré-visualização e histórico de lotes.
10. **Empresa & Sync (`SettingsPage`)**: Gerenciamento multi-empresa (troca/criação de empresas), configuração da chave PIX, credenciais Supabase e monitoramento da fila de sincronização.

## Como Executar

1. Instale o **Node.js LTS (v20+)** caso ainda não possua na máquina.
2. Instale as dependências:
   ```bash
   npm install
   ```
3. (Opcional) Para conectar à nuvem:
   - Crie um projeto no [Supabase](https://supabase.com).
   - Execute o script SQL em `supabase/migrations/0001_initial_schema.sql` no SQL Editor do Supabase.
   - Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (ou configure diretamente na tela **Empresa & Sync**).
4. Inicie em modo desenvolvimento:
   ```bash
   npm run dev
   ```
5. Para gerar o build PWA de produção:
   ```bash
   npm run build
   ```
