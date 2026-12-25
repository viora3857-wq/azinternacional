import { parseCsv, rosterFromTable } from '@az/shared';

export const MAX_SHEET_BYTES = 2 * 1024 * 1024;
export type SheetCell = string | number | null;

/** Lê a planilha neste navegador: o arquivo não é enviado, só e-mail e turma seguem para a API. */
export async function readRoster(file: File) {
  if (/\.csv$/i.test(file.name)) {
    const bytes = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      // Excel no Windows costuma salvar CSV em Latin-1.
      text = new TextDecoder('windows-1252').decode(bytes);
    }
    return rosterFromTable(parseCsv(text));
  }
  // Versão sem Web Worker: funciona com a política de segurança (CSP) do site.
  const { readSheet } = await import('read-excel-file/universal-single-thread');
  return rosterFromTable(await readSheet(file));
}

export async function downloadWorkbook(
  fileName: string,
  sheets: { name: string; header: string[]; rows: SheetCell[][]; widths: number[] }[],
): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/universal-single-thread');
  const blob = await writeExcelFile(
    sheets.map((s) => ({
      sheet: s.name.slice(0, 31),
      stickyRowsCount: 1,
      columns: s.widths.map((width) => ({ width })),
      data: [
        s.header.map((value) => ({ value, fontWeight: 'bold' as const })),
        // Texto vai sempre como texto: um nome começando com "=" não vira fórmula.
        ...s.rows.map((r) =>
          r.map((value) =>
            typeof value === 'string'
              ? { value, type: String }
              : value === null
                ? null
                : { value, type: Number },
          ),
        ),
      ],
    })),
  ).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
