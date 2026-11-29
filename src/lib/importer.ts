import type { ImportEntityType } from '@/types/domain';

export interface ParsedDataset {
  headers: string[];
  rows: Record<string, string>[];
  format: 'csv' | 'json' | 'xml';
}

export interface TargetFieldSpec {
  key: string;
  label: string;
  required?: boolean;
  aliases: string[];
}

export const ENTITY_FIELD_SPECS: Record<ImportEntityType, TargetFieldSpec[]> = {
  customers: [
    { key: 'name', label: 'Nome / Razão Social', required: true, aliases: ['nome', 'name', 'cliente', 'razao_social', 'razao'] },
    { key: 'person_type', label: 'Tipo (PF/PJ)', aliases: ['tipo', 'person_type', 'pessoa'] },
    { key: 'document', label: 'CPF / CNPJ', aliases: ['cpf', 'cnpj', 'cpf_cnpj', 'documento', 'document'] },
    { key: 'phone', label: 'Telefone / WhatsApp', aliases: ['telefone', 'celular', 'whatsapp', 'fone', 'phone'] },
    { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'mail'] },
    { key: 'address', label: 'Endereço', aliases: ['endereco', 'address', 'logradouro', 'rua'] },
    { key: 'city', label: 'Cidade', aliases: ['cidade', 'city', 'municipio'] },
    { key: 'state', label: 'UF', aliases: ['uf', 'estado', 'state'] },
    { key: 'notes', label: 'Observações', aliases: ['obs', 'observacoes', 'notes', 'observacao'] },
  ],
  suppliers: [
    { key: 'name', label: 'Razão Social / Nome', required: true, aliases: ['nome', 'name', 'fornecedor', 'razao_social'] },
    { key: 'trade_name', label: 'Nome Fantasia', aliases: ['fantasia', 'nome_fantasia', 'trade_name'] },
    { key: 'document', label: 'CNPJ / CPF', aliases: ['cnpj', 'cpf', 'documento', 'document'] },
    { key: 'phone', label: 'Telefone', aliases: ['telefone', 'fone', 'phone', 'celular'] },
    { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail'] },
    { key: 'contact_name', label: 'Contato', aliases: ['contato', 'vendedor', 'contact_name'] },
    { key: 'category', label: 'Categoria', aliases: ['categoria', 'category', 'segmento'] },
    { key: 'address', label: 'Endereço', aliases: ['endereco', 'address'] },
  ],
  products: [
    { key: 'sku', label: 'Código / SKU', required: true, aliases: ['sku', 'codigo', 'cod', 'code', 'id'] },
    { key: 'barcode', label: 'Código de Barras (EAN)', aliases: ['ean', 'barcode', 'codigo_barras', 'gtin'] },
    { key: 'name', label: 'Nome do Produto', required: true, aliases: ['nome', 'name', 'produto', 'descricao', 'description'] },
    { key: 'category', label: 'Categoria', aliases: ['categoria', 'category', 'grupo'] },
    { key: 'brand', label: 'Marca', aliases: ['marca', 'brand', 'fabricante'] },
    { key: 'unit', label: 'Unidade', aliases: ['unidade', 'un', 'unit'] },
    { key: 'cost_price', label: 'Preço de Custo', aliases: ['custo', 'preco_custo', 'cost_price', 'vlr_custo'] },
    { key: 'sale_price', label: 'Preço de Venda', required: true, aliases: ['venda', 'preco', 'preco_venda', 'sale_price', 'valor'] },
    { key: 'stock_qty', label: 'Estoque Atual', aliases: ['estoque', 'qtd', 'quantidade', 'stock_qty', 'saldo'] },
    { key: 'min_stock_qty', label: 'Estoque Mínimo', aliases: ['estoque_minimo', 'minimo', 'min_stock_qty'] },
    { key: 'ncm', label: 'NCM', aliases: ['ncm'] },
  ],
  service_orders: [
    { key: 'customer_name', label: 'Nome do Cliente', required: true, aliases: ['cliente', 'customer_name', 'nome_cliente'] },
    { key: 'customer_phone', label: 'Telefone do Cliente', aliases: ['telefone', 'celular', 'customer_phone'] },
    { key: 'equipment_type', label: 'Tipo de Equipamento', required: true, aliases: ['equipamento', 'tipo', 'equipment_type'] },
    { key: 'brand_model', label: 'Marca / Modelo', required: true, aliases: ['modelo', 'marca_modelo', 'brand_model'] },
    { key: 'serial_number', label: 'Nº de Série', aliases: ['serie', 'serial', 'serial_number', 'imei'] },
    { key: 'reported_issue', label: 'Defeito Relatado', required: true, aliases: ['defeito', 'problema', 'reported_issue', 'relato'] },
    { key: 'technical_diagnosis', label: 'Diagnóstico / Laudo', aliases: ['laudo', 'diagnostico', 'technical_diagnosis'] },
    { key: 'technician_name', label: 'Técnico', aliases: ['tecnico', 'technician_name'] },
    { key: 'grand_total', label: 'Valor Total', aliases: ['valor', 'total', 'grand_total'] },
    { key: 'status', label: 'Status', aliases: ['status', 'situacao'] },
  ],
};

function detectDelimiter(sampleLine: string): string {
  const candidates = [';', ',', '\t', '|'];
  let best = ',';
  let bestCount = 0;
  for (const d of candidates) {
    const count = sampleLine.split(d).length - 1;
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseImportFileContent(fileName: string, content: string): ParsedDataset {
  const lower = fileName.toLowerCase();
  const cleanContent = content.replace(/^\uFEFF/, '').trim();

  if (lower.endsWith('.json') || cleanContent.startsWith('[') || cleanContent.startsWith('{')) {
    const parsed = JSON.parse(cleanContent);
    const arr: Record<string, unknown>[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.data)
          ? parsed.data
          : [parsed];
    const headerSet = new Set<string>();
    arr.forEach((item) => {
      if (item && typeof item === 'object') {
        Object.keys(item).forEach((k) => headerSet.add(k));
      }
    });
    const headers = Array.from(headerSet);
    const rows = arr.map((item) => {
      const row: Record<string, string> = {};
      headers.forEach((h) => {
        const val = item?.[h];
        row[h] = val === null || val === undefined ? '' : String(val);
      });
      return row;
    });
    return { headers, rows, format: 'json' };
  }

  if (lower.endsWith('.xml') || cleanContent.startsWith('<')) {
    const doc = new DOMParser().parseFromString(cleanContent, 'text/xml');
    const rootChildren = Array.from(doc.documentElement?.children || []);
    const headerSet = new Set<string>();
    const rows: Record<string, string>[] = [];

    for (const node of rootChildren) {
      const row: Record<string, string> = {};
      for (const child of Array.from(node.children)) {
        headerSet.add(child.tagName);
        row[child.tagName] = (child.textContent || '').trim();
      }
      if (Object.keys(row).length > 0) {
        rows.push(row);
      }
    }
    return { headers: Array.from(headerSet), rows, format: 'xml' };
  }

  const lines = cleanContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { headers: [], rows: [], format: 'csv' };
  }
  const delimiter = detectDelimiter(lines[0]);
  const headers = parseCsvLine(lines[0], delimiter).map((h, idx) => h || `coluna_${idx + 1}`);
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i], delimiter);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] ?? '';
    });
    rows.push(row);
  }

  return { headers, rows, format: 'csv' };
}

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function autoMapColumns(entity: ImportEntityType, sourceHeaders: string[]): Record<string, string> {
  const specs = ENTITY_FIELD_SPECS[entity];
  const mapping: Record<string, string> = {};

  for (const spec of specs) {
    const match = sourceHeaders.find((header) => {
      const norm = normalizeHeader(header);
      return spec.aliases.some((alias) => norm === alias || norm.includes(alias));
    });
    if (match) {
      mapping[spec.key] = match;
    }
  }
  return mapping;
}

export function parsePtBrNumber(raw?: string): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/[R$\s]/g, '').trim();
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Formato 1.234,56
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}
