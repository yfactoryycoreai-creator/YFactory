import type { StoredGeneratedFileRef } from './chatApi';
import { uploadChatAttachmentChunked } from './chatAttachments';

export type GeneratedFileFormat =
  | 'txt'
  | 'md'
  | 'csv'
  | 'json'
  | 'html'
  | 'docx'
  | 'xlsx'
  | 'pdf';

export type GeneratedFileBuildResult = {
  file: File;
  meta: StoredGeneratedFileRef;
  localUrl: string;
};

export const GENERATED_FILE_FORMATS: ReadonlyArray<{
  format: GeneratedFileFormat;
  labelAr: string;
  labelEn: string;
  mimeType: string;
  isTextual: boolean;
}> = [
  { format: 'pdf', labelAr: 'مستند PDF', labelEn: 'PDF Document', mimeType: 'application/pdf', isTextual: false },
  { format: 'docx', labelAr: 'مستند Word (DOCX)', labelEn: 'Word Document (DOCX)', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', isTextual: false },
  { format: 'xlsx', labelAr: 'جدول Excel (XLSX)', labelEn: 'Excel Sheet (XLSX)', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', isTextual: false },
  { format: 'csv', labelAr: 'جدول بيانات CSV', labelEn: 'CSV Spreadsheet', mimeType: 'text/csv; charset=utf-8', isTextual: true },
  { format: 'txt', labelAr: 'ملف نصي TXT', labelEn: 'Plain Text (TXT)', mimeType: 'text/plain; charset=utf-8', isTextual: true },
  { format: 'md', labelAr: 'ملف Markdown (MD)', labelEn: 'Markdown (MD)', mimeType: 'text/markdown; charset=utf-8', isTextual: true },
  { format: 'json', labelAr: 'بيانات JSON', labelEn: 'JSON Data', mimeType: 'application/json; charset=utf-8', isTextual: true },
  { format: 'html', labelAr: 'صفحة HTML', labelEn: 'HTML Document', mimeType: 'text/html; charset=utf-8', isTextual: true },
];

function sanitizeBaseFileName(raw: string): string {
  const clean = String(raw || '')
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || `yfactory-file-${Date.now().toString(36)}`;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ==================== MINIMAL ZERO-DEPENDENCY STORE-ONLY ZIP BUILDER ==================== */

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBytes(
  entries: Array<{ name: string; content: string | Uint8Array }>,
): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const dataBytes =
      typeof entry.content === 'string'
        ? enc.encode(entry.content)
        : entry.content;
    const crc = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const p of centralParts) centralSize += p.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of localParts) {
    out.set(p, pos);
    pos += p.length;
  }
  for (const p of centralParts) {
    out.set(p, pos);
    pos += p.length;
  }
  out.set(eocd, pos);
  return out;
}

/* ==================== FORMAT BUILDERS (REAL VALID BINARY & TEXT FILES) ==================== */

function extractTableRowsFromMarkdown(text: string): string[][] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rows: string[][] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.includes('|')) continue;
    const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
    const cells = stripped.split('|').map((c) => c.trim());
    if (cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c))) {
      continue;
    }
    if (cells.length >= 2) {
      rows.push(cells);
    }
  }
  if (rows.length > 0) return rows;

  // Fallback: line-by-line structured export
  const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
  return [['#', 'Content'], ...nonEmpty.map((line, i) => [String(i + 1), line])];
}

function csvCell(value: string): string {
  const v = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function buildCsvText(text: string): string {
  const rows = extractTableRowsFromMarkdown(text);
  // UTF-8 BOM so Excel opens Arabic CSV cleanly without mojibake
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\n')}`;
}

export function buildJsonText(title: string, text: string): string {
  const fencedJson = /```json\s*([\s\S]*?)```/i.exec(text);
  if (fencedJson?.[1]) {
    try {
      return JSON.stringify(JSON.parse(fencedJson[1].trim()), null, 2);
    } catch {
      // Fall through to structured envelope
    }
  }
  try {
    return JSON.stringify(JSON.parse(text.trim()), null, 2);
  } catch {
    return JSON.stringify(
      {
        title,
        generatedBy: 'YFactory AI',
        createdAt: new Date().toISOString(),
        content: text,
      },
      null,
      2,
    );
  }
}

export function buildDocxBytes(title: string, text: string): Uint8Array {
  const isRtl = /[\u0600-\u06FF]/.test(`${title} ${text}`);
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const bidiXml = isRtl ? '<w:bidi/>' : '';
  const bodyXml = [
    `<w:p><w:pPr>${bidiXml}<w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${escapeXml(title)}</w:t></w:r></w:p>`,
    ...paragraphs.map((line) => {
      const clean = line.replace(/^#{1,4}\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1');
      const isHeading = /^#{1,4}\s+/.test(line.trim());
      return `<w:p><w:pPr>${bidiXml}</w:pPr><w:r>${isHeading ? '<w:rPr><w:b/><w:sz w:val="26"/></w:rPr>' : ''}<w:t xml:space="preserve">${escapeXml(clean)}</w:t></w:r></w:p>`;
    }),
  ].join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}<w:sectPr/></w:body>
</w:document>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  return buildZipBytes([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'word/document.xml', content: documentXml },
  ]);
}

function colLetters(colIdx: number): string {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function buildXlsxBytes(title: string, text: string): Uint8Array {
  const rows = extractTableRowsFromMarkdown(text);
  const rowsXml = rows
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((cell, cIdx) => {
          const ref = `${colLetters(cIdx)}${rowNum}`;
          const trimmed = cell.trim();
          const asNum = Number(trimmed);
          if (trimmed !== '' && Number.isFinite(asNum) && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
            return `<c r="${ref}"><v>${asNum}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(trimmed)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const safeSheetName = escapeXml(title.replace(/[\[\]:*?\/\\]/g, '').slice(0, 28) || 'Sheet1');
  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${safeSheetName}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  return buildZipBytes([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
  ]);
}

async function buildCanvasPdfBytes(title: string, text: string): Promise<Uint8Array> {
  const isRtl = /[\u0600-\u06FF]/.test(`${title} ${text}`);
  const widthPt = 595;
  const heightPt = 842;
  const scale = 2;
  const W = widthPt * scale;
  const H = heightPt * scale;
  const margin = 52 * scale;
  const maxW = W - margin * 2;
  const fontStack = isRtl
    ? "'Cairo', 'Amiri', 'Segoe UI', Tahoma, sans-serif"
    : "'Inter', 'Segoe UI', Georgia, sans-serif";

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = W;
  tempCanvas.height = H;
  const tctx = tempCanvas.getContext('2d');
  if (!tctx) throw new Error('canvas_unavailable');

  const bodyPx = 12 * scale;
  const lineH = 20 * scale;
  tctx.font = `400 ${bodyPx}px ${fontStack}`;

  const wrappedLines: Array<{ text: string; isHeading: boolean }> = [];
  for (const rawLine of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      wrappedLines.push({ text: '', isHeading: false });
      continue;
    }
    const isHeading = /^#{1,4}\s+/.test(trimmed);
    const clean = trimmed.replace(/^#{1,4}\s+/, '').replace(/\*\*(.*?)\*\*/g, '$1');
    tctx.font = `${isHeading ? '700' : '400'} ${isHeading ? 15 * scale : bodyPx}px ${fontStack}`;
    const words = clean.split(/\s+/);
    let cur = words[0] ?? '';
    for (let i = 1; i < words.length; i += 1) {
      const next = `${cur} ${words[i]}`;
      if (tctx.measureText(next).width <= maxW) cur = next;
      else {
        wrappedLines.push({ text: cur, isHeading });
        cur = words[i]!;
      }
    }
    wrappedLines.push({ text: cur, isHeading });
  }

  const linesPerPage = Math.max(18, Math.floor((H - margin * 2.6) / lineH));
  const pagesData: Array<{ jpegBytes: Uint8Array; pixelW: number; pixelH: number }> = [];

  for (let pStart = 0; pStart < Math.max(1, wrappedLines.length); pStart += linesPerPage) {
    const slice = wrappedLines.slice(pStart, pStart + linesPerPage);
    const pageNum = Math.floor(pStart / linesPerPage) + 1;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isRtl ? 'right' : 'left';
    const anchorX = isRtl ? W - margin : margin;

    let y = margin + 12 * scale;
    if (pageNum === 1) {
      ctx.fillStyle = '#18181b';
      ctx.font = `700 ${19 * scale}px ${fontStack}`;
      ctx.fillText(title.slice(0, 70), anchorX, y);
      y += 14 * scale;
      ctx.fillStyle = '#d9941e';
      ctx.fillRect(margin, y, maxW, 2 * scale);
      y += 26 * scale;
    }

    for (const ln of slice) {
      if (!ln.text) {
        y += lineH * 0.6;
        continue;
      }
      ctx.fillStyle = ln.isHeading ? '#9a5d07' : '#1f2430';
      ctx.font = `${ln.isHeading ? '700' : '400'} ${ln.isHeading ? 14.5 * scale : bodyPx}px ${fontStack}`;
      ctx.fillText(ln.text, anchorX, y);
      y += lineH;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#71717a';
    ctx.font = `400 ${9.5 * scale}px ${fontStack}`;
    ctx.fillText(`YFactory AI · ${pageNum}`, W / 2, H - margin * 0.5);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('pdf_encode_failed'))),
        'image/jpeg',
        0.9,
      ),
    );
    pagesData.push({
      jpegBytes: new Uint8Array(await blob.arrayBuffer()),
      pixelW: W,
      pixelH: H,
    });
  }

  // Package into valid PDF 1.4 binary
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;
  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');
  const n = pagesData.length;
  const startObj = (id: number) => {
    offsets[id] = byteLen;
    pushStr(`${id} 0 obj\n`);
  };
  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  startObj(2);
  pushStr(
    `<< /Type /Pages /Count ${n} /Kids [${Array.from({ length: n }, (_, i) => `${6 + i * 3} 0 R`).join(' ')}] >>\nendobj\n`,
  );
  startObj(3);
  pushStr('<< /Producer (YFactory AI Chat File Engine) >>\nendobj\n');

  for (let i = 0; i < n; i += 1) {
    const p = pagesData[i]!;
    const imgId = 4 + i * 3;
    const contentId = 5 + i * 3;
    const pageId = 6 + i * 3;

    startObj(imgId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${p.pixelW} /Height ${p.pixelH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpegBytes.length} >>\nstream\n`,
    );
    pushBytes(p.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const drawCmd = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const drawBytes = enc.encode(drawCmd);
    startObj(contentId);
    pushStr(`<< /Length ${drawBytes.length} >>\nstream\n`);
    pushBytes(drawBytes);
    pushStr('endstream\nendobj\n');

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
  }

  const totalObjs = 3 + n * 3;
  const xrefPos = byteLen;
  pushStr(`xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= totalObjs; id += 1) {
    pushStr(`${String(offsets[id] ?? 0).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`,
  );

  const out = new Uint8Array(byteLen);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function buildRealChatFile(input: {
  title: string;
  content: string;
  format: GeneratedFileFormat;
}): Promise<{ file: File; mimeType: string; textSnapshot?: string }> {
  const base = sanitizeBaseFileName(input.title);
  const fileName = `${base}.${input.format}`;
  const spec =
    GENERATED_FILE_FORMATS.find((f) => f.format === input.format) ??
    GENERATED_FILE_FORMATS[4]!;

  if (input.format === 'txt') {
    const clean = input.content.replace(/\*\*(.*?)\*\*/g, '$1');
    return {
      file: new File([clean], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: clean,
    };
  }
  if (input.format === 'md') {
    const md = `# ${input.title}\n\n${input.content}\n`;
    return {
      file: new File([md], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: md,
    };
  }
  if (input.format === 'csv') {
    const csv = buildCsvText(input.content);
    return {
      file: new File([csv], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: csv,
    };
  }
  if (input.format === 'json') {
    const json = buildJsonText(input.title, input.content);
    return {
      file: new File([json], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: json,
    };
  }
  if (input.format === 'html') {
    const isRtl = /[\u0600-\u06FF]/.test(`${input.title} ${input.content}`);
    const html = `<!DOCTYPE html><html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"/><title>${escapeHtml(input.title)}</title><style>body{font-family:system-ui,sans-serif;max-width:780px;margin:32px auto;padding:0 18px;line-height:1.7;color:#18181b;background:#fafafa}h1{color:#b4730c}pre{white-space:pre-wrap;background:#fff;padding:16px;border-radius:12px;border:1px solid #e4e4e7}</style></head><body><h1>${escapeHtml(input.title)}</h1><pre>${escapeHtml(input.content)}</pre></body></html>`;
    return {
      file: new File([html], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: html,
    };
  }
  if (input.format === 'docx') {
    const bytes = buildDocxBytes(input.title, input.content);
    return {
      file: new File([toArrayBuffer(bytes)], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: input.content,
    };
  }
  if (input.format === 'xlsx') {
    const bytes = buildXlsxBytes(input.title, input.content);
    return {
      file: new File([toArrayBuffer(bytes)], fileName, { type: spec.mimeType }),
      mimeType: spec.mimeType,
      textSnapshot: buildCsvText(input.content),
    };
  }

  // PDF
  const pdfBytes = await buildCanvasPdfBytes(input.title, input.content);
  return {
    file: new File([toArrayBuffer(pdfBytes)], fileName, { type: spec.mimeType }),
    mimeType: spec.mimeType,
    textSnapshot: input.content,
  };
}

/**
 * Generates a real downloadable file, persists it to the user's owner-scoped
 * chat attachment storage when authenticated, and returns a StoredGeneratedFileRef
 * ready to attach to the conversation message.
 */
export async function createAndPersistChatFile(input: {
  title: string;
  content: string;
  format: GeneratedFileFormat;
  conversationId?: string | null;
  getIdToken?: () => Promise<string>;
  onProgress?: (pct: number) => void;
}): Promise<GeneratedFileBuildResult> {
  input.onProgress?.(15);
  const built = await buildRealChatFile({
    title: input.title,
    content: input.content,
    format: input.format,
  });
  input.onProgress?.(45);

  let persistedId = `gen_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let remoteUrl: string | undefined;

  if (input.getIdToken) {
    try {
      const uploaded = await uploadChatAttachmentChunked({
        file: built.file,
        getIdToken: input.getIdToken,
        conversationId: input.conversationId,
        onProgress: (pct) => {
          input.onProgress?.(45 + Math.round(pct * 0.55));
        },
      });
      persistedId = uploaded.id;
      remoteUrl = uploaded.url;
    } catch {
      // Keep local blob + inline text so download & preview still succeed immediately
    }
  }

  const localUrl = URL.createObjectURL(built.file);
  input.onProgress?.(100);

  return {
    file: built.file,
    localUrl,
    meta: {
      id: persistedId,
      name: built.file.name,
      format: input.format,
      mimeType: built.mimeType,
      sizeBytes: built.file.size,
      ...(remoteUrl ? { url: remoteUrl } : {}),
      ...(built.textSnapshot
        ? { contentText: built.textSnapshot.slice(0, 16_000) }
        : {}),
    },
  };
}

export function triggerFileDownload(file: File, _existingUrl?: string): void {
  const extMatch = /\.([a-z0-9]{1,8})$/i.exec(file.name);
  const ext = (extMatch?.[1] || "bin").toLowerCase();
  const base = file.name.replace(/\.[^.]+$/, "") || "yfactory-file";
  const mime = file.type || "application/octet-stream";
  const isTextLike =
    mime.startsWith("text/") ||
    mime === "application/json" ||
    ["md", "txt", "json", "csv", "html", "xml", "js", "ts", "py", "css"].includes(ext);

  void import("./yfactoryExportBus").then(({ openYFactoryExportSheet }) => {
    openYFactoryExportSheet({
      title: file.name,
      baseFilename: base,
      extension: ext,
      formatBadge: ext.toUpperCase().slice(0, 5),
      mimeType: mime,
      prepare: async () => {
        if (isTextLike) {
          const text = await file.text();
          return {
            blob: file,
            mimeType: mime,
            textPreview: text.slice(0, 12000),
            copyableText: text,
          };
        }
        return {
          blob: file,
          mimeType: mime,
        };
      },
    });
  });
}