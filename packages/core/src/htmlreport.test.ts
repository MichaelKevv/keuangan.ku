import { describe, expect, it } from 'vitest';
import { escapeHtml, htmlReport } from './htmlreport';

describe('htmlReport', () => {
  it('meng-escape semua teks pengguna (tidak ada HTML/skrip lolos)', () => {
    const html = htmlReport('<script>alert(1)</script>', 'a&b', [
      {
        heading: '"x"',
        header: ['<img src=x onerror=1>'],
        rows: [["' onclick='x", '<b>']],
        numeric: [0],
      },
    ]);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&#39; onclick=&#39;x');
  });
  it('kolom numerik rata kanan; tanpa sumber eksternal', () => {
    const html = htmlReport('T', 'S', [
      { heading: 'H', header: ['a', 'b'], rows: [['1', '2']], numeric: [1] },
    ]);
    expect(html).toContain('<td class="n">2</td>');
    expect(html).toContain('<td>1</td>');
    expect(html).not.toMatch(/https?:\/\//);
    expect(escapeHtml('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
