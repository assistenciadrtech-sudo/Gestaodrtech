import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { db } from '@/db/localDb';
import { importNormalizedRecords } from '@/db/repositories';
import { useApp } from '@/context/AppContext';
import { downloadCsv, formatDateTime } from '@/lib/format';
import {
  ENTITY_FIELD_SPECS,
  autoMapColumns,
  parseImportFileContent,
  type ParsedDataset,
} from '@/lib/importer';
import type { ImportBatch, ImportEntityType } from '@/types/domain';

const ENTITY_LABELS: Record<ImportEntityType, string> = {
  customers: 'Clientes',
  suppliers: 'Fornecedores',
  products: 'Produtos e Estoque',
  service_orders: 'Ordens de Serviço',
};

export const ImportPage: React.FC = () => {
  const { activeCompany, dataVersion, reloadData, notify } = useApp();
  const [entityType, setEntityType] = useState<ImportEntityType>('products');
  const [sourceName, setSourceName] = useState('Sistema Anterior (CSV/Planilha)');
  const [fileName, setFileName] = useState('');
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!activeCompany) return;
    db.import_batches
      .where('company_id')
      .equals(activeCompany.id)
      .toArray()
      .then((list) => setBatches(list.sort((a, b) => b.created_at.localeCompare(a.created_at))));
  }, [activeCompany, dataVersion]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportFileContent(file.name, text);
      if (parsed.rows.length === 0) {
        notify('error', 'O arquivo não contém linhas de dados.');
        return;
      }
      setFileName(file.name);
      setDataset(parsed);
      setMapping(autoMapColumns(entityType, parsed.headers));
      notify('info', `${parsed.rows.length} registro(s) detectados (${parsed.format.toUpperCase()}).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Falha ao ler arquivo.');
    }
  };

  const handleEntityChange = (next: ImportEntityType) => {
    setEntityType(next);
    if (dataset) {
      setMapping(autoMapColumns(next, dataset.headers));
    }
  };

  const handleDownloadTemplate = () => {
    const specs = ENTITY_FIELD_SPECS[entityType];
    const headers = specs.map((s) => s.key);
    const sampleRow = specs.map((s) => {
      if (s.key === 'sku') return 'SSD-240-EX';
      if (s.key === 'name' || s.key === 'customer_name') return 'Exemplo Registro';
      if (s.key === 'sale_price' || s.key === 'grand_total') return '199.90';
      if (s.key === 'cost_price') return '120.00';
      if (s.key === 'stock_qty') return '10';
      if (s.key === 'equipment_type') return 'Notebook';
      if (s.key === 'brand_model') return 'Dell Latitude 5420';
      if (s.key === 'reported_issue') return 'Não liga';
      return '';
    });
    downloadCsv(`modelo-importacao-${entityType}.csv`, headers, [sampleRow]);
  };

  const handleExecuteImport = async () => {
    if (!activeCompany || !dataset) return;
    const specs = ENTITY_FIELD_SPECS[entityType];
    const missingRequired = specs.filter((s) => s.required && !mapping[s.key]);
    if (missingRequired.length > 0) {
      notify(
        'error',
        `Mapeie os campos obrigatórios: ${missingRequired.map((m) => m.label).join(', ')}`
      );
      return;
    }

    setImporting(true);
    try {
      const normalizedRows = dataset.rows.map((srcRow) => {
        const out: Record<string, string> = {};
        for (const spec of specs) {
          const sourceCol = mapping[spec.key];
          if (sourceCol) {
            out[spec.key] = srcRow[sourceCol] ?? '';
          }
        }
        return out;
      });

      const batch = await importNormalizedRecords({
        companyId: activeCompany.id,
        entityType,
        sourceName: sourceName.trim() || 'Importação Externa',
        fileName: fileName || 'arquivo',
        records: normalizedRows,
      });

      await reloadData();
      setDataset(null);
      setFileName('');
      notify(
        batch.error_rows > 0 ? 'info' : 'success',
        `Importação concluída: ${batch.imported_rows} importado(s), ${batch.error_rows} erro(s).`
      );
    } finally {
      setImporting(false);
    }
  };

  const specs = ENTITY_FIELD_SPECS[entityType];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <FileSpreadsheet className="h-5 w-5 text-sky-600" /> Importador Universal de Dados
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Migre cadastros de outros ERPs ou planilhas (CSV, TXT, JSON ou XML) com mapeamento
              visual de colunas e validação automática.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" /> Baixar Planilha Modelo ({ENTITY_LABELS[entityType]})
          </button>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              O que deseja importar?
            </label>
            <select
              value={entityType}
              onChange={(e) => handleEntityChange(e.target.value as ImportEntityType)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {Object.entries(ENTITY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Sistema de Origem (identificação)
            </label>
            <input
              type="text"
              value={sourceName}
              onChange={(e) => setSourceName(e.target.value)}
              placeholder="Ex: Bling, Tiny, SHOficina, Excel"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Arquivo (CSV, JSON ou XML)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50/50 px-3 py-2 text-sm font-semibold text-sky-700 hover:bg-sky-50">
              <Upload className="h-4 w-4" />
              <span className="truncate">{fileName || 'Selecionar arquivo...'}</span>
              <input
                type="file"
                accept=".csv,.txt,.json,.xml"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Mapeamento e Pré-visualização */}
      {dataset && (
        <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Mapeamento de Colunas ({dataset.rows.length} linhas detectadas)
              </h3>
              <p className="text-xs text-slate-500">
                Campos marcados com * são obrigatórios. O sistema já sugeriu o vínculo automático.
              </p>
            </div>
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleExecuteImport()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {importing ? 'Importando...' : `Importar ${dataset.rows.length} Registros`}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {specs.map((spec) => (
              <div key={spec.key} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {spec.label} {spec.required && <span className="text-rose-600">*</span>}
                </label>
                <select
                  value={mapping[spec.key] || ''}
                  onChange={(e) =>
                    setMapping((prev) => ({ ...prev, [spec.key]: e.target.value }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">-- Não importar --</option>
                  {dataset.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
              Pré-visualização (5 primeiras linhas do arquivo)
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    {dataset.headers.map((h) => (
                      <th key={h} className="px-3 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.rows.slice(0, 5).map((r, idx) => (
                    <tr key={idx}>
                      {dataset.headers.map((h) => (
                        <td key={h} className="px-3 py-2 text-slate-700">
                          {r[h] || '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Histórico */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h3 className="mb-3 font-semibold text-slate-900">Histórico de Importações</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2">Data/Hora</th>
                <th className="py-2">Módulo</th>
                <th className="py-2">Origem</th>
                <th className="py-2">Arquivo</th>
                <th className="py-2 text-center">Importados / Total</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 text-slate-500">{formatDateTime(b.created_at)}</td>
                  <td className="py-2.5 font-medium text-slate-800">
                    {ENTITY_LABELS[b.entity_type]}
                  </td>
                  <td className="py-2.5 text-slate-600">{b.source_name}</td>
                  <td className="py-2.5 font-mono text-slate-600">{b.file_name}</td>
                  <td className="py-2.5 text-center font-semibold">
                    {b.imported_rows} / {b.total_rows}
                  </td>
                  <td className="py-2.5">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                      {b.status}
                    </span>
                  </td>
                </tr>
              ))}
              {batches.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Nenhuma importação realizada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
