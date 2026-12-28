import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
  Database,
} from 'lucide-react';
import { InventoryMovementItem, ProductMasterItem } from '../../types';
import {
  commitDbProductsImport,
  DbProductsDryRunResult,
  downloadDbProductsTemplate,
  parseDbProductsFile,
  runDbProductsDryRun,
} from '../../services/dbProductsImportService';

interface DbProductsImportPanelProps {
  roleLabel: string;
  products: ProductMasterItem[];
  onApplyProductsUpdate: (nextProducts: ProductMasterItem[]) => void;
  onApplyMovements?: (movements: InventoryMovementItem[]) => void;
  onNotify?: (msg: string) => void;
  onImportSuccess?: () => void;
}

export const DbProductsImportPanel: React.FC<DbProductsImportPanelProps> = ({
  roleLabel,
  products,
  onApplyProductsUpdate,
  onApplyMovements,
  onNotify,
  onImportSuccess,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dryRunResult, setDryRunResult] = useState<DbProductsDryRunResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setIsProcessing(true);
    setStatusMessage(null);
    try {
      const parsed = await parseDbProductsFile(file);
      const preview = runDbProductsDryRun({
        fileName: file.name,
        format: parsed.format,
        rawRows: parsed.rows,
        existingProducts: products,
      });
      setDryRunResult(preview);
      onNotify?.(
        `✓ Dry-Run selesai (${preview.totalRows} baris): ${preview.insertCount} Baru, ${preview.updateCount} Update, ${preview.errorCount} Error.`
      );
    } catch (err: any) {
      setStatusMessage(`Gagal membaca file: ${err?.message || 'Format tidak didukung'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCommitImport = async () => {
    if (!dryRunResult || !dryRunResult.canCommit) return;
    setIsProcessing(true);
    try {
      const res = await commitDbProductsImport({
        dryRun: dryRunResult,
        existingProducts: products,
        actor: roleLabel,
      });
      if (res.ok) {
        onApplyProductsUpdate(res.updatedProducts);
        if (res.createdMovements.length > 0) {
          onApplyMovements?.(res.createdMovements);
        }
        setStatusMessage(res.message);
        setDryRunResult(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        onNotify?.(`✓ ${res.message}`);
        onImportSuccess?.();
      } else {
        setStatusMessage(res.message);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900/95 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-cyan-200 p-4 space-y-3 shadow-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                Impor Master DB_Products (.xlsx / .csv / .json) • Dry-Run &amp; Inject
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 [body.light-theme_&]:text-cyan-800">
                {products.length} SKU Aktif
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Dukungan kode_sku &amp; barcode_id berdampingan — sinkron langsung ke Master SKU, Batch FEFO, dan Log Mutasi
            </p>
          </div>
        </div>

        {/* Download Templates */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-400 font-bold mr-1">Unduh Template:</span>
          {(['xlsx', 'csv', 'json'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => downloadDbProductsTemplate(fmt, products)}
              className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-mono font-bold flex items-center gap-1 cursor-pointer [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-cyan-700"
            >
              <Download className="w-3 h-3" />
              <span>.{fmt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Upload Dropzone & Action */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-dashed border-cyan-500/50">
        <div className="flex items-center gap-3 text-xs">
          <Upload className="w-5 h-5 text-cyan-400 shrink-0" />
          <div>
            <strong className="text-white [body.light-theme_&]:text-slate-900 block">
              Pilih File Master Produk (.xlsx, .csv, atau .json)
            </strong>
            <span className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Header: kode_sku, barcode_id, nama_produk_detail, brand, variant, size_kemasan, satuan, kategori, stok_masuk, harga_beli, harga_jual, total_harga, tgl_expired
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.json"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isProcessing ? 'Memvalidasi...' : 'Pilih File & Uji Dry-Run'}</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 [body.light-theme_&]:text-emerald-800 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Dry-Run Preview Results */}
      {dryRunResult && (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 [body.light-theme_&]:bg-slate-50">
              <span className="text-[10px] text-slate-400 block">Total Baris ({dryRunResult.format})</span>
              <strong className="font-mono text-sm text-white [body.light-theme_&]:text-slate-900">
                {dryRunResult.totalRows}
              </strong>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/40">
              <span className="text-[10px] text-emerald-300 [body.light-theme_&]:text-emerald-800 block">SKU Baru (INSERT)</span>
              <strong className="font-mono text-sm text-emerald-400 [body.light-theme_&]:text-emerald-700">
                +{dryRunResult.insertCount}
              </strong>
            </div>
            <div className="p-2.5 rounded-lg bg-cyan-950/30 border border-cyan-500/40">
              <span className="text-[10px] text-cyan-300 [body.light-theme_&]:text-cyan-800 block">Diperbarui (UPDATE)</span>
              <strong className="font-mono text-sm text-cyan-400 [body.light-theme_&]:text-cyan-700">
                {dryRunResult.updateCount}
              </strong>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-950/30 border border-amber-500/40">
              <span className="text-[10px] text-amber-300 [body.light-theme_&]:text-amber-800 block">Warning Margin</span>
              <strong className="font-mono text-sm text-amber-400 [body.light-theme_&]:text-amber-700">
                {dryRunResult.warningCount}
              </strong>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/40">
              <span className="text-[10px] text-rose-300 [body.light-theme_&]:text-rose-800 block">Error Diblokir</span>
              <strong className="font-mono text-sm text-rose-400 [body.light-theme_&]:text-rose-700">
                {dryRunResult.errorCount}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200 max-h-60">
            <table className="w-full text-[11px] text-left">
              <thead className="sticky top-0 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-black uppercase text-slate-400 [body.light-theme_&]:text-slate-700">
                <tr>
                  <th className="py-2 px-2.5">#</th>
                  <th className="py-2 px-2.5">Kode SKU &amp; Barcode ID</th>
                  <th className="py-2 px-2.5">Nama Produk</th>
                  <th className="py-2 px-2.5 text-right">HPP</th>
                  <th className="py-2 px-2.5 text-right">Harga Grosir</th>
                  <th className="py-2 px-2.5 text-right">Stok</th>
                  <th className="py-2 px-2.5">Status Dry-Run &amp; Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono">
                {dryRunResult.rows.map((r) => (
                  <tr key={r.rowNumber} className="hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50">
                    <td className="py-2 px-2.5 text-slate-500">{r.rowNumber}</td>
                    <td className="py-2 px-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-500/40 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800 font-mono font-bold text-[10px]">
                          {r.sku}
                        </span>
                        {r.barcode ? (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/50 text-emerald-300 border border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 font-mono text-[10px]">
                            ||| {r.barcode}
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] font-sans">
                            Non-Barcode • Pakai SKU
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 font-sans">
                      <strong className="text-white [body.light-theme_&]:text-slate-900 block">
                        {r.name}
                      </strong>
                      <span className="text-[10px] text-slate-400">
                        {r.brand} • {r.unit}
                        {r.expiredDate ? ` • ED: ${r.expiredDate}` : ''}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-right text-slate-300 [body.light-theme_&]:text-slate-700">
                      Rp {r.hpp.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 px-2.5 text-right text-emerald-400 [body.light-theme_&]:text-emerald-700 font-bold">
                      Rp {r.pricePangkalan.toLocaleString('id-ID')}
                    </td>
                    <td className="py-2 px-2.5 text-right text-white [body.light-theme_&]:text-slate-900 font-bold">
                      {r.stock}
                    </td>
                    <td className="py-2 px-2.5 font-sans space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[9.5px] font-black ${
                          r.action === 'ERROR'
                            ? 'bg-rose-600 text-white'
                            : r.action === 'INSERT'
                            ? 'bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:text-emerald-800 border border-emerald-500/40'
                            : 'bg-cyan-500/20 text-cyan-300 [body.light-theme_&]:text-cyan-800 border border-cyan-500/40'
                        }`}
                      >
                        {r.action}
                      </span>
                      {r.errors.map((e, idx) => (
                        <div key={idx} className="text-[10px] text-rose-400 flex items-center gap-1">
                          <XCircle className="w-3 h-3 shrink-0" />
                          <span>{e}</span>
                        </div>
                      ))}
                      {r.warnings.map((w, idx) => (
                        <div key={idx} className="text-[10px] text-amber-300 [body.light-theme_&]:text-amber-700 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-400">
              {dryRunResult.canCommit
                ? '✓ Seluruh baris lolos validasi skema. Siap dikomit ke Master DB_Products.'
                : '⛔ Perbaiki baris berstatus ERROR pada file Anda sebelum melakukan commit.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDryRunResult(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
              >
                Reset Preview
              </button>
              <button
                type="button"
                disabled={!dryRunResult.canCommit || isProcessing}
                onClick={handleCommitImport}
                className={`px-4 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 ${
                  dryRunResult.canCommit
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shadow-md'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>
                  Konfirmasi &amp; Impor ({dryRunResult.insertCount + dryRunResult.updateCount} SKU)
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
