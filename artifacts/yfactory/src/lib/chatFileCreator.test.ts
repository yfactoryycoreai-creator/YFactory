import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCsvText,
  buildDocxBytes,
  buildJsonText,
  buildRealChatFile,
  buildXlsxBytes,
} from './chatFileCreator';

test('builds real TXT, MD, CSV, JSON, and HTML files with valid UTF-8 Arabic content', async () => {
  const sample = '# خطة الإطلاق\n\n| المرحلة | الحالة |\n|---|---|\n| التصميم | مكتمل |\n| الاختبار | ناجح |';

  const txt = await buildRealChatFile({ title: 'خطة العمل', content: sample, format: 'txt' });
  assert.equal(txt.file.name.endsWith('.txt'), true);
  assert.ok(txt.file.size > 20);

  const md = await buildRealChatFile({ title: 'خطة العمل', content: sample, format: 'md' });
  assert.equal(md.file.name.endsWith('.md'), true);
  assert.match(await md.file.text(), /# خطة العمل/);

  const csv = buildCsvText(sample);
  assert.ok(csv.includes('المرحلة,الحالة'));
  assert.ok(csv.includes('التصميم,مكتمل'));

  const json = buildJsonText('بيانات', sample);
  const parsed = JSON.parse(json) as { title: string; content: string };
  assert.equal(parsed.title, 'بيانات');
  assert.ok(parsed.content.includes('خطة الإطلاق'));

  const html = await buildRealChatFile({ title: 'تقرير', content: sample, format: 'html' });
  const htmlStr = await html.file.text();
  assert.ok(htmlStr.includes('dir="rtl"'));
});

test('builds real binary DOCX and XLSX ZIP archives with PK magic header', () => {
  const docx = buildDocxBytes('ملخص YFactory', 'الفقرة الأولى\nالفقرة الثانية');
  assert.equal(docx[0], 0x50); // P
  assert.equal(docx[1], 0x4b); // K
  assert.ok(docx.length > 400);

  const xlsx = buildXlsxBytes(
    'الميزانية',
    '| البند | التكلفة |\n|---|---|\n| الخادم | 20 |\n| التخزين | 10 |',
  );
  assert.equal(xlsx[0], 0x50); // P
  assert.equal(xlsx[1], 0x4b); // K
  assert.ok(xlsx.length > 500);
});