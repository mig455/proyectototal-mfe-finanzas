import type { ImportTable } from './import-data';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 1000;
const MAX_COLUMNS = 100;

export async function readImportFile(file: File): Promise<ImportTable[]> {
  if (file.size > MAX_FILE_BYTES) throw new Error('El archivo supera el límite de 10 MB.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) return readExcel(await file.arrayBuffer());
  if (name.endsWith('.pdf')) return readPdf(await file.arrayBuffer());
  throw new Error('Formato no admitido. Selecciona un archivo .xlsx o .pdf con texto.');
}

async function readExcel(buffer: ArrayBuffer): Promise<ImportTable[]> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  return workbook.worksheets.map(sheet => {
    if (sheet.rowCount > MAX_ROWS || sheet.columnCount > MAX_COLUMNS)
      throw new Error(`La hoja "${sheet.name}" supera el límite de ${MAX_ROWS} filas o ${MAX_COLUMNS} columnas.`);
    const rows: string[][] = [];
    const numericCells: boolean[][] = [];
    for (let i = 1; i <= sheet.rowCount; i++) {
      const row = sheet.getRow(i);
      numericCells.push(Array.from({ length: sheet.columnCount }, (_, column) => typeof row.getCell(column + 1).value === 'number'));
      rows.push(Array.from({ length: sheet.columnCount }, (_, column) => {
        const cell = row.getCell(column + 1);
        if (cell.value instanceof Date) return cell.value.toISOString().slice(0, 10);
        if (typeof cell.value === 'number') return String(cell.value);
        return cell.text.trim();
      }));
    }
    return { name: sheet.name, rows, numericCells };
  }).filter(sheet => sheet.rows.length > 0);
}

async function readPdf(buffer: ArrayBuffer): Promise<ImportTable[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.mjs');
  Object.assign(globalThis, { pdfjsWorker: worker });
  const task = pdfjs.getDocument({ data: buffer });
  const document = await task.promise;
  try {
    if (document.numPages > 100) throw new Error('El PDF supera el límite de 100 páginas.');
    const tables: ImportTable[] = [];
    for (let number = 1; number <= document.numPages; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const items = content.items.filter(item => 'str' in item && item.str.trim());
      const lines: { y: number; cells: { x: number; text: string }[] }[] = [];
      for (const item of items) {
        if (!('str' in item)) continue;
        const x = item.transform[4], y = item.transform[5];
        let line = lines.find(candidate => Math.abs(candidate.y - y) < 3);
        if (!line) { line = { y, cells: [] }; lines.push(line); }
        line.cells.push({ x, text: item.str.trim() });
      }
      lines.sort((a, b) => b.y - a.y);
      if (lines.length > MAX_ROWS) throw new Error(`La página ${number} supera el límite de ${MAX_ROWS} filas.`);
      const xs: number[] = [];
      for (const cell of lines.flatMap(line => line.cells).sort((a, b) => a.x - b.x)) {
        if (!xs.some(x => Math.abs(x - cell.x) < 12)) xs.push(cell.x);
      }
      if (xs.length > MAX_COLUMNS) throw new Error(`La página ${number} contiene demasiadas posiciones de texto para identificar columnas.`);
      const rows = lines.map(line => {
        const row = Array.from({ length: xs.length }, () => '');
        for (const cell of line.cells.sort((a, b) => a.x - b.x)) {
          const index = xs.findIndex(x => Math.abs(x - cell.x) < 12);
          row[index] = [row[index], cell.text].filter(Boolean).join(' ');
        }
        return row;
      });
      if (rows.length) tables.push({ name: `Página ${number}`, rows });
    }
    if (!tables.length) throw new Error('El PDF no contiene texto seleccionable. Los PDF escaneados no son compatibles.');
    return tables;
  } finally { await task.destroy(); }
}
