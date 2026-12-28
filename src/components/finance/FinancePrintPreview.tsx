import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileText } from 'lucide-react';
import {
  DEFAULT_COMPANY_NAME,
  DEFAULT_MAKER_LABEL,
  DEFAULT_APPROVER_LABEL,
  PdfReportPayload,
  formatPrintDateWita,
  printPdfReport,
} from '../../utils/financeExport';

interface FinancePrintPreviewProps {
  report: PdfReportPayload | null;
  onClose: () => void;
}

export const FinancePrintPreview: React.FC<FinancePrintPreviewProps> = ({ report, onClose }) => {
  useEffect(() => {
    if (!report) return;
    document.body.classList.add('finance-printing-active');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('finance-printing-active');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [report, onClose]);

  if (!report) return null;

  const isLandscape = report.orientation === 'landscape';
  const companyName = report.companyName || DEFAULT_COMPANY_NAME;
  const printDate = report.printDate || formatPrintDateWita();
  const makerLabel = report.makerLabel || DEFAULT_MAKER_LABEL;
  const approverLabel = report.approverLabel || DEFAULT_APPROVER_LABEL;

  const handlePrintNow = () => {
    const ok = printPdfReport(report);
    if (!ok) {
      window.print();
    }
  };

  const alignClass = (align?: 'left' | 'right' | 'center') => {
    if (align === 'right') return 'text-right';
    if (align === 'center') return 'text-center';
    return 'text-left';
  };

  return createPortal(
    <div
      id="finance-print-portal"
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex justify-center items-start print:static print:inset-auto print:bg-white print:p-0 print:overflow-visible print:block"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`finance-print-sheet w-full ${
          isLandscape ? 'max-w-[297mm]' : 'max-w-[210mm]'
        } bg-white text-black rounded-xl shadow-2xl border border-slate-300 overflow-hidden my-auto print:my-0 print:max-w-none print:rounded-none print:shadow-none print:border-0`}
      >
        {/* Screen-only toolbar */}
        <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-black tracking-wide truncate">
                  PRATINJAU CETAK PDF
                </span>
                <span className="px-1.5 py-0.5 rounded bg-cyan-600/30 border border-cyan-400/50 text-[9.5px] font-mono font-bold text-cyan-200 uppercase">
                  A4 {isLandscape ? 'Landscape' : 'Portrait'}
                </span>
              </div>
              <div className="text-[10px] text-slate-300 truncate">{report.title}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrintNow}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / Simpan sebagai PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white font-bold force-text-white text-xs flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tutup</span>
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet Preview */}
        <div className="p-6 sm:p-8 print:p-0 space-y-4 text-black bg-white">
          {/* Kop Resmi */}
          <div className="border-b-2 border-neutral-900 pb-3 text-center space-y-0.5 flex flex-col items-center">
            {report.companyLogo && (
              <img
                src={report.companyLogo}
                alt={companyName}
                onError={(ev) => {
                  (ev.currentTarget as HTMLImageElement).style.display = 'none';
                }}
                className="h-10 max-w-[120px] w-auto object-contain mb-1"
              />
            )}
            <h1 className="text-base sm:text-lg font-black uppercase tracking-wider text-black">
              {companyName}
            </h1>
            {report.companyAddress && (
              <p className="text-[10.5px] text-neutral-700">{report.companyAddress}</p>
            )}
            <p className="text-[10px] uppercase tracking-widest text-neutral-600 font-semibold">
              Divisi Finance &amp; Akuntansi • Dokumen Resmi Distribusi B2B
            </p>
          </div>

          {/* Judul Laporan & Meta */}
          <div className="flex flex-wrap items-start justify-between gap-2 text-[11px] border-b border-neutral-700 pb-2.5">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wide text-black">
                {report.title}
              </h2>
              {report.subtitle && (
                <p className="text-[10.5px] text-neutral-700 mt-0.5">{report.subtitle}</p>
              )}
            </div>
            <div className="text-right font-mono text-[10px] leading-relaxed text-black">
              <div>
                <strong>Periode Aktif:</strong> {report.periodLabel}
              </div>
              <div>
                <strong>Dicetak:</strong> {printDate}
              </div>
            </div>
          </div>

          {/* Ringkasan KPI (opsional) */}
          {report.summaryItems && report.summaryItems.length > 0 && (
            <div
              className="grid gap-2"
              style={{
                gridTemplateColumns: `repeat(${Math.min(report.summaryItems.length, 4)}, minmax(0, 1fr))`,
              }}
            >
              {report.summaryItems.map((item, idx) => (
                <div
                  key={idx}
                  className="border border-neutral-700 p-2 bg-neutral-50 break-inside-avoid"
                >
                  <div className="text-[9px] uppercase font-bold text-neutral-600">
                    {item.label}
                  </div>
                  <div className="text-[11px] font-black font-mono text-black mt-0.5">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Sections & Tables */}
          <div className="space-y-4">
            {report.sections.map((section, sIdx) => (
              <div key={sIdx} className="space-y-1.5 overflow-x-auto">
                {section.title && (
                  <h3 className="text-[11px] font-black uppercase tracking-wide text-black border-l-2 border-neutral-900 pl-2">
                    {section.title}
                  </h3>
                )}
                <table className="w-full border-collapse text-[10px] text-black">
                  <thead>
                    <tr className="bg-neutral-100">
                      {section.columns.map((col, cIdx) => (
                        <th
                          key={cIdx}
                          style={col.width ? { width: col.width } : undefined}
                          className={`border border-neutral-700 px-2 py-1.5 font-black uppercase text-black ${alignClass(col.align)}`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {section.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={section.columns.length}
                          className="border border-neutral-500 px-2 py-4 text-center text-neutral-600 italic"
                        >
                          {section.emptyText || 'Tidak ada data pada periode/filter yang dipilih (Rp 0).'}
                        </td>
                      </tr>
                    ) : (
                      section.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="break-inside-avoid">
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className={`border border-neutral-500 px-2 py-1 align-top text-black whitespace-pre-line ${alignClass(
                                section.columns[cIdx]?.align
                              )} ${section.columns[cIdx]?.align === 'right' ? 'font-mono whitespace-nowrap tabular-nums' : ''}`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                    {section.footerRow && (
                      <tr className="bg-neutral-100 font-black break-inside-avoid">
                        {section.footerRow.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`border border-neutral-800 px-2 py-1.5 text-black ${alignClass(
                              section.columns[cIdx]?.align
                            )} ${section.columns[cIdx]?.align === 'right' ? 'font-mono whitespace-nowrap tabular-nums' : ''}`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ))}
          </div>

          {/* Notes */}
          {report.notes && (
            <div className="border border-neutral-700 p-2.5 text-[10px] break-inside-avoid">
              <strong className="uppercase block mb-0.5">Catatan:</strong>
              <p className="text-neutral-800 whitespace-pre-line">{report.notes}</p>
            </div>
          )}

          {/* Blok Tanda Tangan */}
          <div className="pt-8 grid grid-cols-2 gap-12 text-center text-[10.5px] break-inside-avoid">
            <div className="flex flex-col items-center">
              <span className="font-bold text-black">{makerLabel}</span>
              <div className="h-16" />
              <div className="w-48 border-b border-neutral-900 mb-1" />
              <span className="text-[9.5px] text-neutral-700">PT Cakrawala Halilintar</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="font-bold text-black">{approverLabel}</span>
              <div className="h-16" />
              <div className="w-48 border-b border-neutral-900 mb-1" />
              <span className="text-[9.5px] text-neutral-700">PT Cakrawala Halilintar</span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
