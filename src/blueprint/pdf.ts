import type { Sheet } from './sheets';

type PageImage = { bytes: ArrayBuffer; width: number; height: number };
type PdfOptions = {
  compact?: boolean;
  signal?: AbortSignal;
  onPage?: (page: number, total: number) => void;
};
const pointsPerMillimeter = 72 / 25.4;

async function renderSheet(
  sheet: Sheet,
  { compact, signal }: PdfOptions,
): Promise<PageImage> {
  const pixelsPerMillimeter = compact ? 5 : 10;
  const url = URL.createObjectURL(
    new Blob([sheet.svg], { type: 'image/svg+xml;charset=utf-8' }),
  );
  const image = new Image();
  const canvas = document.createElement('canvas');
  try {
    image.src = url;
    await image.decode();
    signal?.throwIfAborted();
    canvas.width = sheet.width * pixelsPerMillimeter;
    canvas.height = sheet.height * pixelsPerMillimeter;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Không thể tạo trang PDF.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(new Error('Không thể mã hóa trang PDF.')),
        'image/jpeg',
        compact ? 0.86 : 0.96,
      ),
    );
    return {
      bytes: await jpeg.arrayBuffer(),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

export async function exportPdf(
  sheets: readonly Sheet[],
  options: PdfOptions = {},
): Promise<Blob> {
  if (!sheets.length || sheets.some(({ fits }) => !fits))
    throw new Error('Bản vẽ vượt khổ giấy ở tỷ lệ đã chọn.');

  // Write one image XObject per page. The media boxes preserve the SVG's
  // physical paper dimensions, and rasterization preserves Vietnamese glyphs.
  const parts: BlobPart[] = [];
  const offsets: number[] = [0];
  let position = 0;
  const append = (part: string | ArrayBuffer) => {
    parts.push(part);
    // All PDF dictionaries and operators below are ASCII.
    position += typeof part === 'string' ? part.length : part.byteLength;
  };
  const object = (body: string, stream?: ArrayBuffer) => {
    offsets.push(position);
    append(`${offsets.length - 1} 0 obj\n${body}\n`);
    if (stream) {
      append('stream\n');
      append(stream);
      append('\nendstream\n');
    }
    append('endobj\n');
  };
  append('%PDF-1.4\n');
  object(
    '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>',
  );
  const kids = sheets.map((_, index) => `${3 + index * 3} 0 R`).join(' ');
  object(`<< /Type /Pages /Kids [${kids}] /Count ${sheets.length} >>`);
  for (const [index, sheet] of sheets.entries()) {
    options.signal?.throwIfAborted();
    options.onPage?.(index + 1, sheets.length);
    const image = await renderSheet(sheet, options);
    options.signal?.throwIfAborted();
    const w = (sheet.width * pointsPerMillimeter).toFixed(6);
    const h = (sheet.height * pointsPerMillimeter).toFixed(6);
    const imageId = 4 + index * 3;
    object(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Sheet ${imageId} 0 R >> >> /Contents ${imageId + 1} 0 R >>`,
    );
    object(
      `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.byteLength} >>`,
      image.bytes,
    );
    const commands = new TextEncoder().encode(
      `q\n${w} 0 0 ${h} 0 0 cm\n/Sheet Do\nQ\n`,
    );
    object(`<< /Length ${commands.byteLength} >>`, commands.buffer);
  }
  const xref = position;
  append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1))
    append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  return new Blob(parts, { type: 'application/pdf' });
}
