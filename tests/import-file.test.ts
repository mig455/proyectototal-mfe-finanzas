import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import { readImportFile } from '../src/app/import-file';

test('reads actual workbook sheets with dates, numeric amounts and cells', async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Movimientos');
  sheet.addRow(['Fecha', 'Monto', 'Descripción']);
  sheet.addRow([new Date('2026-01-02T00:00:00Z'), 12.5, 'Compra']);
  const data = await workbook.xlsx.writeBuffer();
  const file = new File([new Uint8Array(data)], 'movimientos.xlsx');
  const result = await readImportFile(file);
  assert.deepEqual(result[0].rows, [['Fecha', 'Monto', 'Descripción'], ['2026-01-02', '12.5', 'Compra']]);
});
test('rejects unsupported and oversized files without sending them', async () => {
  await assert.rejects(readImportFile(new File(['x'], 'estado.xls')), /Formato no admitido/);
  await assert.rejects(readImportFile(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'estado.pdf')), /10 MB/);
});

test('reads text columns from an actual PDF', async () => {
  const stream = 'BT /F1 12 Tf 40 750 Td (Fecha) Tj 120 0 Td (Monto) Tj 120 0 Td (Detalle) Tj ET\n' +
    'BT /F1 12 Tf 40 730 Td (01/12/2026) Tj 120 0 Td (25.00) Tj 120 0 Td (Compra) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let content = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(content.length); content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = content.length;
  content += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  content += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  content += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const result = await readImportFile(new File([content], 'estado.pdf'));
  assert.deepEqual(result[0].rows, [['Fecha', 'Monto', 'Detalle'], ['01/12/2026', '25.00', 'Compra']]);
});
