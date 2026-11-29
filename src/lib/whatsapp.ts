import {
  OS_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatCurrency,
  formatDate,
} from './format';
import { buildPixBrCode } from './pix';
import type {
  Company,
  PixCharge,
  Sale,
  SaleItem,
  ServiceOrder,
  ServiceOrderItem,
} from '@/types/domain';

export function normalizeBrPhone(phone?: string | null): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function openWhatsAppMessage(phone: string | undefined | null, text: string): void {
  const normalized = normalizeBrPhone(phone);
  const encoded = encodeURIComponent(text);
  const url = normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function buildServiceOrderWhatsAppText(params: {
  company: Company;
  order: ServiceOrder;
  items: ServiceOrderItem[];
}): string {
  const { company, order, items } = params;
  const companyLabel = company.trade_name || company.name;
  const statusLabel = OS_STATUS_LABELS[order.status] || order.status;

  const lines: string[] = [
    `*${companyLabel}*`,
    `*Ordem de Serviço #${order.order_number}*`,
    `Status: *${statusLabel}*`,
    '',
    `Cliente: ${order.customer_name}`,
    `Equipamento: ${order.equipment_type} — ${order.brand_model}`,
  ];

  if (order.serial_number) {
    lines.push(`Nº de Série: ${order.serial_number}`);
  }
  lines.push(`Defeito relatado: ${order.reported_issue}`);
  if (order.technical_diagnosis) {
    lines.push(`Diagnóstico: ${order.technical_diagnosis}`);
  }
  if (order.solution_applied) {
    lines.push(`Serviço executado: ${order.solution_applied}`);
  }

  if (items.length > 0) {
    lines.push('', '*Itens e Serviços:*');
    items.forEach((it) => {
      lines.push(`- ${it.quantity}x ${it.description}: ${formatCurrency(it.total_price)}`);
    });
  }

  lines.push('', `*Total: ${formatCurrency(order.grand_total)}*`);
  lines.push(`Garantia: ${order.warranty_days} dias`);

  if (order.tracking_token && typeof window !== 'undefined') {
    const trackingUrl = `${window.location.origin}/?acompanhar=${encodeURIComponent(order.tracking_token)}`;
    lines.push('', `Acompanhe sua OS em tempo real: ${trackingUrl}`);
  }

  if (order.payment_status !== 'paid' && order.grand_total > 0 && company.pix_key) {
    const brCode = buildPixBrCode({
      pixKey: company.pix_key,
      merchantName: company.pix_merchant_name || companyLabel,
      merchantCity: company.pix_merchant_city || company.city || 'SAO PAULO',
      amount: order.grand_total,
      txid: `OS${order.order_number}`,
      description: `OS ${order.order_number}`,
    });
    lines.push('', '*Pagamento via PIX Copia e Cola:*', brCode);
  }

  return lines.join('\n');
}

export function buildPixChargeWhatsAppText(params: {
  company: Company;
  charge: PixCharge;
  customerName?: string;
}): string {
  const { company, charge, customerName } = params;
  const companyLabel = company.trade_name || company.name;
  return [
    `*${companyLabel}*`,
    customerName ? `Olá, *${customerName}*!` : 'Olá!',
    '',
    `Segue a cobrança PIX referente a: *${charge.description}*`,
    `Vencimento: *${formatDate(charge.due_date)}*`,
    `Valor: *${formatCurrency(charge.amount)}*`,
    `Identificador: ${charge.txid}`,
    '',
    '*PIX Copia e Cola:*',
    charge.brcode_payload,
    '',
    'Basta copiar o código acima e colar na opção *PIX Copia e Cola* do seu banco.',
  ].join('\n');
}

export function buildSaleWhatsAppText(params: {
  company: Company;
  sale: Sale;
  items: SaleItem[];
}): string {
  const { company, sale, items } = params;
  const companyLabel = company.trade_name || company.name;
  const lines: string[] = [
    `*${companyLabel}*`,
    `*Comprovante de Venda #${sale.sale_number}*`,
    `Cliente: ${sale.customer_name}`,
    '',
    '*Itens:*',
    ...items.map((it) => `- ${it.quantity}x ${it.product_name}: ${formatCurrency(it.total_price)}`),
    '',
    `Pagamento: ${PAYMENT_METHOD_LABELS[sale.payment_method] || sale.payment_method}`,
    `*Total Pago: ${formatCurrency(sale.grand_total)}*`,
  ];
  if (company.receipt_footer) {
    lines.push('', company.receipt_footer);
  }
  return lines.join('\n');
}
