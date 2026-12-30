import { describe, expect, it } from 'vitest';
import { exportPdf } from './pdf';
import {
  elevationMark,
  escapeXml,
  fitText,
  label,
  millimeters,
  svg,
} from './svg';

describe('blueprint svg and pdf helpers', () => {
  it('escapes XML special characters in attributes and text labels', () => {
    expect(escapeXml(`A & B <"C">`)).toBe('A &amp; B &lt;&quot;C&quot;&gt;');
    expect(svg('rect', { width: 10.123456, title: '<x>' })).toBe(
      '<rect width="10.12346" title="&lt;x&gt;"/>',
    );
    expect(label('Phòng <1> & "2"', [1, 2], 3)).toBe(
      '<text x="1" y="2" font-size="3">Phòng &lt;1&gt; &amp; &quot;2&quot;</text>',
    );
  });

  it('formats millimeter dimensions, elevation marks, and text fitting', () => {
    expect(millimeters(2.3456)).toBe('2346');
    expect(elevationMark(0)).toBe('+0');
    expect(elevationMark(3.2)).toBe('+3200');
    expect(elevationMark(-3)).toBe('-3000');
    expect(fitText('Ngắn', 3, 50)).toEqual({});
    expect(fitText('Chuỗi tiêu đề rất dài vượt khung bản vẽ', 4, 20)).toEqual({
      textLength: 20,
      lengthAdjust: 'spacingAndGlyphs',
    });
  });

  it('rejects empty or overflowing sheet sets before rasterizing PDFs', async () => {
    await expect(exportPdf([])).rejects.toThrow('vượt khổ giấy');
    await expect(
      exportPdf([
        {
          id: 'plan:1',
          title: 'Plan',
          width: 420,
          height: 297,
          fits: false,
          svg: '<svg/>',
        },
      ]),
    ).rejects.toThrow('vượt khổ giấy');
  });
});
