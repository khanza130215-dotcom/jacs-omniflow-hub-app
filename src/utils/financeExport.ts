import { getCompanyLogoUrl, getDepoProfile } from './depoProfile';

export const DEFAULT_COMPANY_NAME = 'PT CAKRAWALA HALILINTAR — PUSAT OPERASIONAL & DISTRIBUSI';
export const DEFAULT_MAKER_LABEL = 'Dibuat Oleh (Finance & Akuntansi)';
export const DEFAULT_APPROVER_LABEL = 'Disetujui Oleh (Executive Manager)';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function formatMonthId(ym: string): string {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '-';
  const [yStr, mStr] = ym.split('-');
  const mIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES_ID[mIdx] || mStr;
  return `${monthName} ${yStr}`;
}

export function formatPrintDateWita(date: Date = new Date()): string {
  const formatted = date.toLocaleString('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${formatted} WITA`;
}

export function formatPrintDateId(date: Date = new Date()): string {
  return formatPrintDateWita(date);
}

export function buildYearOptionsId(anchorYear: number = new Date().getFullYear()): number[] {
  const years: number[] = [];
  for (let y = anchorYear - 3; y <= anchorYear + 2; y += 1) {
    years.push(y);
  }
  return years;
}

export function formatCurrencyId(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return `${safe < 0 ? '-Rp ' : 'Rp '}${Math.abs(safe).toLocaleString('id-ID')}`;
}

export type CsvCell = string | number | boolean | null | undefined;

function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/_+/g, '_');
}

/**
 * Shared CSV exporter with UTF-8 BOM so Microsoft Excel reads Indonesian text & columns cleanly.
 */
export function exportCsv(filename: string, headers: string[], rows: CsvCell[][]): void {
  const lines: string[] = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName = sanitizeFilename(filename.endsWith('.csv') ? filename : `${filename}.csv`);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export type PdfOrientation = 'portrait' | 'landscape';

export interface PdfReportColumn {
  label: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
}

export interface PdfReportSummaryItem {
  label: string;
  value: string;
}

export interface PdfReportSection {
  title: string;
  columns: PdfReportColumn[];
  rows: Array<Array<string | number>>;
  emptyText?: string;
  footerRow?: Array<string | number>;
}

export interface PdfReportPayload {
  title: string;
  subtitle?: string;
  periodLabel: string;
  orientation?: PdfOrientation;
  printDate?: string;
  companyName?: string;
  companyAddress?: string;
  companyLogo?: string;
  summaryItems?: PdfReportSummaryItem[];
  sections: PdfReportSection[];
  notes?: string;
  makerLabel?: string;
  approverLabel?: string;
}

function isSafeLogoSrc(src?: string): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\/[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

/**
 * Prepares a normalized print-ready A4 report payload for FinancePrintPreview & isolated iframe printing.
 */
export function createPdfReportPayload(payload: PdfReportPayload): PdfReportPayload {
  const profile = getDepoProfile();
  return {
    ...payload,
    orientation: payload.orientation || 'portrait',
    companyName: payload.companyName || profile.name || DEFAULT_COMPANY_NAME,
    companyAddress: payload.companyAddress || profile.address,
    companyLogo: payload.companyLogo !== undefined ? payload.companyLogo : getCompanyLogoUrl(),
    printDate: payload.printDate || formatPrintDateWita(),
    makerLabel: payload.makerLabel || DEFAULT_MAKER_LABEL,
    approverLabel: payload.approverLabel || DEFAULT_APPROVER_LABEL,
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPrintableHtml(report: PdfReportPayload): string {
  const orientation: PdfOrientation = report.orientation === 'landscape' ? 'landscape' : 'portrait';
  const pageMargin = orientation === 'landscape' ? '10mm' : '12mm';
  const companyName = report.companyName || DEFAULT_COMPANY_NAME;
  const printDate = report.printDate || formatPrintDateWita();
  const makerLabel = report.makerLabel || DEFAULT_MAKER_LABEL;
  const approverLabel = report.approverLabel || DEFAULT_APPROVER_LABEL;

  const summaryHtml =
    report.summaryItems && report.summaryItems.length > 0
      ? `<div class="summary-grid" style="grid-template-columns: repeat(${Math.min(
          report.summaryItems.length,
          4
        )}, minmax(0, 1fr));">
          ${report.summaryItems
            .map(
              (item) => `
              <div class="summary-card">
                <div class="summary-label">${escapeHtml(item.label)}</div>
                <div class="summary-value">${escapeHtml(item.value)}</div>
              </div>`
            )
            .join('')}
        </div>`
      : '';

  const sectionsHtml = report.sections
    .map((sec) => {
      const thHtml = sec.columns
        .map((col) => {
          const align = col.align || 'left';
          const widthStyle = col.width ? `width:${escapeHtml(col.width)};` : '';
          return `<th style="text-align:${align};${widthStyle}">${escapeHtml(col.label)}</th>`;
        })
        .join('');

      const rowsHtml =
        sec.rows.length === 0
          ? `<tr><td colspan="${sec.columns.length}" class="empty-cell">${escapeHtml(
              sec.emptyText || 'Tidak ada data pada periode/filter yang dipilih (Rp 0).'
            )}</td></tr>`
          : sec.rows
              .map(
                (row) =>
                  `<tr>${row
                    .map((cell, cIdx) => {
                      const align = sec.columns[cIdx]?.align || 'left';
                      const numCls = align === 'right' ? ' num-cell' : '';
                      const content = escapeHtml(cell).replace(/\n/g, '<br/>');
                      return `<td class="${numCls}" style="text-align:${align};">${content}</td>`;
                    })
                    .join('')}</tr>`
              )
              .join('');

      const footerHtml = sec.footerRow
        ? `<tfoot><tr class="footer-row">${sec.footerRow
            .map((cell, cIdx) => {
              const align = sec.columns[cIdx]?.align || 'left';
              const numCls = align === 'right' ? ' num-cell' : '';
              return `<td class="${numCls}" style="text-align:${align};">${escapeHtml(cell)}</td>`;
            })
            .join('')}</tr></tfoot>`
        : '';

      return `
        <section class="report-section">
          ${sec.title ? `<h3 class="section-title">${escapeHtml(sec.title)}</h3>` : ''}
          <table>
            <thead><tr>${thHtml}</tr></thead>
            <tbody>${rowsHtml}</tbody>
            ${footerHtml}
          </table>
        </section>`;
    })
    .join('');

  const notesHtml = report.notes
    ? `<div class="notes-box"><strong>Catatan:</strong><p>${escapeHtml(report.notes).replace(/\n/g, '<br/>')}</p></div>`
    : '';

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(report.title)} - ${escapeHtml(companyName)}</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: ${pageMargin};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      font-size: ${orientation === 'landscape' ? '9px' : '9.5px'};
      line-height: 1.35;
    }
    .page-wrap {
      width: 100%;
      background: #ffffff;
      color: #000000;
    }
    .letterhead {
      border-bottom: 2pt solid #111827;
      padding-bottom: 8px;
      margin-bottom: 10px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .letterhead img.company-logo {
      max-height: 40px;
      max-width: 120px;
      object-fit: contain;
      margin-bottom: 4px;
    }
    .letterhead h1 {
      margin: 0;
      font-size: ${orientation === 'landscape' ? '14px' : '15px'};
      font-weight: 800;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #000000;
    }
    .letterhead .sub-brand {
      margin: 3px 0 0;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: #374151;
      font-weight: 700;
    }
    .report-meta {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 0.75pt solid #374151;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .report-meta h2 {
      margin: 0;
      font-size: 12px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: #000000;
    }
    .report-subtitle {
      margin: 2px 0 0;
      font-size: 9.5px;
      color: #374151;
    }
    .meta-right {
      text-align: right;
      font-family: "Courier New", monospace;
      font-size: 9px;
      white-space: nowrap;
      color: #111827;
    }
    .summary-grid {
      display: grid;
      gap: 8px;
      margin-bottom: 12px;
    }
    .summary-card {
      border: 0.75pt solid #374151;
      padding: 6px 8px;
      background: #f9fafb;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .summary-label {
      font-size: 8px;
      font-weight: 700;
      text-transform: uppercase;
      color: #4b5563;
    }
    .summary-value {
      margin-top: 2px;
      font-family: "Courier New", monospace;
      font-size: 10.5px;
      font-weight: 800;
      color: #000000;
    }
    .report-section {
      margin-bottom: 14px;
    }
    .section-title {
      margin: 0 0 5px;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      border-left: 3pt solid #111827;
      padding-left: 6px;
      color: #000000;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: auto;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-row-group;
    }
    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th {
      border: 0.75pt solid #374151;
      background: #f3f4f6;
      color: #000000;
      font-weight: 800;
      font-size: 8.5px;
      text-transform: uppercase;
      padding: 5px 6px;
      vertical-align: middle;
    }
    td {
      border: 0.75pt solid #6b7280;
      color: #000000;
      padding: 4.5px 6px;
      vertical-align: top;
      word-break: break-word;
    }
    td.num-cell {
      font-family: "Courier New", monospace;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      text-align: right;
    }
    .footer-row td {
      background: #f3f4f6;
      font-weight: 800;
      border-top: 1.25pt solid #111827;
      border-bottom: 1.25pt solid #111827;
    }
    .empty-cell {
      text-align: center;
      color: #4b5563;
      font-style: italic;
      padding: 12px 8px;
    }
    .notes-box {
      border: 0.75pt solid #374151;
      padding: 7px 9px;
      margin-top: 10px;
      font-size: 9px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .notes-box p {
      margin: 2px 0 0;
      color: #1f2937;
    }
    .signatures {
      margin-top: 26px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 48px;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sig-col {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .sig-title {
      font-weight: 700;
      font-size: 9.5px;
      color: #000000;
    }
    .sig-space {
      height: 54px;
    }
    .sig-line {
      width: 190px;
      border-bottom: 0.75pt solid #111827;
      margin-bottom: 4px;
    }
    .sig-sub {
      font-size: 8.5px;
      color: #374151;
    }
  </style>
</head>
<body>
  <div class="page-wrap">
    <div class="letterhead">
      ${isSafeLogoSrc(report.companyLogo) ? `<img src="${escapeHtml(isSafeLogoSrc(report.companyLogo))}" alt="${escapeHtml(companyName)}" class="company-logo" />` : ''}
      <h1>${escapeHtml(companyName)}</h1>
      ${report.companyAddress ? `<p class="report-subtitle">${escapeHtml(report.companyAddress)}</p>` : ''}
      <p class="sub-brand">Divisi Finance &amp; Akuntansi • Dokumen Resmi Distribusi B2B</p>
    </div>

    <div class="report-meta">
      <div>
        <h2>${escapeHtml(report.title)}</h2>
        ${report.subtitle ? `<p class="report-subtitle">${escapeHtml(report.subtitle)}</p>` : ''}
      </div>
      <div class="meta-right">
        <div><strong>Periode Aktif:</strong> ${escapeHtml(report.periodLabel)}</div>
        <div><strong>Dicetak:</strong> ${escapeHtml(printDate)}</div>
      </div>
    </div>

    ${summaryHtml}
    ${sectionsHtml}
    ${notesHtml}

    <div class="signatures">
      <div class="sig-col">
        <span class="sig-title">${escapeHtml(makerLabel)}</span>
        <div class="sig-space"></div>
        <div class="sig-line"></div>
        <span class="sig-sub">PT Cakrawala Halilintar</span>
      </div>
      <div class="sig-col">
        <span class="sig-title">${escapeHtml(approverLabel)}</span>
        <div class="sig-space"></div>
        <div class="sig-line"></div>
        <span class="sig-sub">PT Cakrawala Halilintar</span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Isolated hidden-iframe A4 print engine.
 * Prints ONLY the clean white-background HTML document — never the dark dashboard UI.
 */
export function printPdfReport(payload: PdfReportPayload): boolean {
  try {
    const normalized = createPdfReportPayload(payload);
    const html = buildPrintableHtml(normalized);

    const existing = document.getElementById('omniflow-isolated-print-frame');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'omniflow-isolated-print-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const frameWin = iframe.contentWindow;
    if (!frameDoc || !frameWin) {
      iframe.parentNode?.removeChild(iframe);
      return false;
    }

    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();

    window.setTimeout(() => {
      try {
        frameWin.focus();
        frameWin.print();
      } catch {
        // Keep silent if sandbox blocks auto-print
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 2500);
      }
    }, 180);

    return true;
  } catch {
    return false;
  }
}
