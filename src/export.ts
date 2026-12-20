import { strToU8, zipSync } from 'fflate';
import { download, dateKey } from './utils';

/** One neutral report structure → PDF, Excel, CSV or print. */
export interface ReportSection { heading: string; columns: string[]; rows: (string | number)[][]; note?: string; foot?: (string | number)[] }
export interface AnnexImage { caption: string; dataUrl: string; w: number; h: number }
export interface Report {
  title: string;
  subtitle?: string;
  sections: ReportSection[];
  summary?: [string, string | number][];
  signatures?: string[]; // signature boxes at the end (PDF / print)
  annex?: AnnexImage[]; // photos of receipts (PDF / print)
  annexTitle?: string;
}

const fileBase = (title: string) =>
  title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) + '_' + dateKey();

/* ------------------------------ CSV ------------------------------ */
export function exportCSV(r: Report, sep = ';') {
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/[\u2066-\u2069]/g, '');
    return /[";\n,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines: string[] = [];
  lines.push(esc(r.title));
  if (r.subtitle) lines.push(esc(r.subtitle));
  for (const [k, v] of r.summary || []) lines.push(esc(k) + sep + esc(v));
  for (const s of r.sections) {
    lines.push('');
    if (r.sections.length > 1) lines.push(esc(s.heading));
    lines.push(s.columns.map(esc).join(sep));
    for (const row of s.rows) lines.push(row.map(esc).join(sep));
    if (s.foot) lines.push(s.foot.map(esc).join(sep));
  }
  return download(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileBase(r.title) + '.csv');
}

/* ----------------------------- Excel ----------------------------- */
const xmlEsc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u2066-\u2069]/g, '');
function colName(i: number) {
  let s = '';
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
function sheetXml(rows: { v: (string | number)[]; bold?: boolean }[], widths: number[]) {
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(10, w + 2))}" customWidth="1"/>`).join('');
  const body = rows
    .map((r, ri) =>
      `<row r="${ri + 1}">` +
      r.v
        .map((v, ci) => {
          const ref = colName(ci) + (ri + 1);
          const st = r.bold ? ' s="1"' : '';
          return typeof v === 'number' && isFinite(v)
            ? `<c r="${ref}"${st}><v>${v}</v></c>`
            : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
        })
        .join('') +
      '</row>'
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${body}</sheetData></worksheet>`;
}
export function exportXLSX(r: Report) {
  const sheets = r.sections.map((s, i) => {
    const rows: { v: (string | number)[]; bold?: boolean }[] = [];
    if (i === 0) {
      rows.push({ v: [r.title], bold: true });
      if (r.subtitle) rows.push({ v: [r.subtitle] });
      for (const [k, v] of r.summary || []) rows.push({ v: [k, v] });
      rows.push({ v: [] });
    }
    rows.push({ v: s.columns, bold: true });
    for (const row of s.rows) rows.push({ v: row });
    if (s.foot) rows.push({ v: s.foot, bold: true });
    const widths = s.columns.map((c, ci) => Math.max(String(c).length, ...s.rows.map((rw) => String(rw[ci] ?? '').length).slice(0, 300)));
    const name = (s.heading || 'Feuille ' + (i + 1)).replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Feuille ' + (i + 1);
    return { name, xml: sheetXml(rows, widths) };
  });
  // unique sheet names
  const seen = new Set<string>();
  sheets.forEach((s, i) => { let n = s.name; while (seen.has(n)) n = (s.name.slice(0, 27) + ' ' + (i + 1)); seen.add(n); s.name = n; });
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`)
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(s.xml)));
  const zip = zipSync(files, { level: 6 });
  return download(new Blob([zip as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileBase(r.title) + '.xlsx');
}

/* ------------------------------ PDF ------------------------------ */
/** jsPDF standard fonts only cover Latin characters: other scripts are replaced (use Print for Arabic). */
const latin = (v: unknown) =>
  String(v ?? '')
    .replace(/[\u2066-\u2069]/g, '')
    .replace(/[→⇒]/g, '->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\u0000-\u00FF\u2013\u2014\u2026\u20AC\u0152\u0153]/g, '?');

export async function exportPDF(r: Report, footer: string) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const wide = r.sections.some((s) => s.columns.length > 6);
  const doc = new jsPDF({ orientation: wide ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255);
  doc.setFontSize(15);
  doc.text(latin(r.title), 12, 10);
  doc.setFontSize(9);
  doc.text(latin(r.subtitle || ''), 12, 16);
  doc.setTextColor(20);
  let y = 30;
  if (r.summary?.length) {
    autoTable(doc, {
      startY: y,
      body: r.summary.map(([k, v]) => [latin(k), latin(v)]),
      theme: 'plain',
      styles: { fontSize: 9, cellPadding: 1.2 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 70 } },
      margin: { left: 12, right: 12 }
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }
  for (const s of r.sections) {
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16; }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(latin(s.heading) + `  (${s.rows.length})`, 12, y);
    doc.setFont('helvetica', 'normal');
    autoTable(doc, {
      startY: y + 2,
      head: [s.columns.map(latin)],
      body: s.rows.length ? s.rows.map((r) => r.map(latin)) : [[{ content: '—', colSpan: s.columns.length }]],
      foot: s.foot ? [s.foot.map(latin)] : undefined,
      footStyles: { fillColor: [226, 232, 240], textColor: 20, fontStyle: 'bold' },
      showFoot: 'lastPage',
      styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak' },
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      alternateRowStyles: { fillColor: [241, 245, 249] },
      margin: { left: 12, right: 12 }
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  if (r.signatures?.length) {
    const H = doc.internal.pageSize.getHeight();
    if (y > H - 45) { doc.addPage(); y = 20; }
    const gap = 6, bw = (W - 24 - gap * (r.signatures.length - 1)) / r.signatures.length;
    r.signatures.forEach((label, i) => {
      const x = 12 + i * (bw + gap);
      doc.setDrawColor(150); doc.rect(x, y, bw, 30);
      doc.setFontSize(8); doc.setTextColor(60); doc.text(latin(label), x + 2, y + 5);
    });
    y += 36;
  }
  if (r.annex?.length) {
    // two receipts per page, each fitted in half a page
    const H = doc.internal.pageSize.getHeight();
    const boxW = W - 24, boxH = (H - 30) / 2 - 10;
    r.annex.forEach((im, i) => {
      if (i % 2 === 0) {
        doc.addPage();
        doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(20);
        doc.text(latin(r.annexTitle || 'Annexe'), 12, 12);
        doc.setFont('helvetica', 'normal');
      }
      const top = 18 + (i % 2) * (boxH + 10);
      doc.setFontSize(8); doc.setTextColor(60);
      doc.text(latin(im.caption), 12, top + 3);
      const k = Math.min(boxW / im.w, (boxH - 6) / im.h);
      const w = im.w * k, h = im.h * k;
      try {
        doc.addImage(im.dataUrl, im.dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG', 12 + (boxW - w) / 2, top + 5, w, h);
      } catch { doc.text('(image illisible)', 12, top + 12); }
    });
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text(latin(footer) + `  —  ${i}/${n}`, 12, doc.internal.pageSize.getHeight() - 6);
  }
  return download(doc.output('blob'), fileBase(r.title) + '.pdf');
}

/* ----------------------------- Print ----------------------------- */
const htmlEsc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export function printReport(r: Report, footer: string) {
  let root = document.getElementById('print-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'print-root';
    document.body.appendChild(root);
  }
  root.innerHTML =
    `<h1>${htmlEsc(r.title)}</h1>${r.subtitle ? `<p class="sub">${htmlEsc(r.subtitle)}</p>` : ''}` +
    (r.summary?.length ? `<table class="sum">${r.summary.map(([k, v]) => `<tr><th>${htmlEsc(k)}</th><td>${htmlEsc(v)}</td></tr>`).join('')}</table>` : '') +
    r.sections
      .map(
        (s) =>
          `<h2>${htmlEsc(s.heading)} (${s.rows.length})</h2><table><thead><tr>${s.columns.map((c) => `<th>${htmlEsc(c)}</th>`).join('')}</tr></thead><tbody>${
            s.rows.length ? s.rows.map((r) => `<tr>${r.map((c) => `<td>${htmlEsc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${s.columns.length}">—</td></tr>`
          }</tbody>${s.foot ? `<tfoot><tr>${s.foot.map((c) => `<th>${htmlEsc(c)}</th>`).join('')}</tr></tfoot>` : ''}</table>`
      )
      .join('') +
    (r.signatures?.length ? `<table class="sig"><tr>${r.signatures.map((x) => `<td>${htmlEsc(x)}</td>`).join('')}</tr></table>` : '') +
    (r.annex?.length ? `<h2 class="annex">${htmlEsc(r.annexTitle || 'Annexe')}</h2>` + r.annex.map((im) => `<figure><figcaption>${htmlEsc(im.caption)}</figcaption><img src="${im.dataUrl}" alt=""></figure>`).join('') : '') +
    `<p class="foot">${htmlEsc(footer)}</p>`;
  setTimeout(() => window.print(), 50);
}

export type ExportFormat = 'pdf' | 'xlsx' | 'csv' | 'print';
export async function runExport(r: Report, f: ExportFormat, footer: string, sep: string) {
  if (f === 'pdf') return exportPDF(r, footer);
  if (f === 'xlsx') return exportXLSX(r);
  if (f === 'csv') return exportCSV(r, sep);
  return printReport(r, footer);
}
