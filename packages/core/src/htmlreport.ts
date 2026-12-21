/**
 * Laporan siap cetak (dibuka lalu "Simpan sebagai PDF" lewat dialog cetak perangkat). Semua teks
 * di-escape; tidak ada skrip dan tidak ada sumber daya eksternal.
 */

export interface ReportSection {
  heading: string;
  header: string[];
  rows: string[][];
  /** Indeks kolom yang rata kanan (angka). */
  numeric?: number[];
}

export const escapeHtml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

export function htmlReport(title: string, subtitle: string, sections: ReportSection[]): string {
  const table = (s: ReportSection) => {
    const num = new Set(s.numeric ?? []);
    const cell = (tag: string, v: string, i: number) =>
      `<${tag}${num.has(i) ? ' class="n"' : ''}>${escapeHtml(v)}</${tag}>`;
    return `<h2>${escapeHtml(s.heading)}</h2><table><thead><tr>${s.header
      .map((h, i) => cell('th', h, i))
      .join('')}</tr></thead><tbody>${s.rows
      .map((r) => `<tr>${r.map((v, i) => cell('td', v, i)).join('')}</tr>`)
      .join('')}</tbody></table>`;
  };
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
body{font:13px/1.5 system-ui,sans-serif;color:#0a1230;margin:24px}
h1{font-size:20px;margin:0}p{margin:4px 0 16px;color:#555}h2{font-size:15px;margin:20px 0 6px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#f3f5f9}.n{text-align:right;white-space:nowrap}tr{break-inside:avoid}
</style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p>${sections.map(table).join('')}</body></html>`;
}
