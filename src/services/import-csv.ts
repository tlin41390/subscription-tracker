export interface ParsedRow {
  date: Date;
  description: string;
  amount: number;
}

/** A data row that could not be parsed — the user gets a chance to fix it. */
export interface CsvRowIssue {
  rowNumber: number;
  fields: { date: string; description: string; amount: string };
  message: string;
}

export class CsvParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvParseError";
  }
}

const DATE_COLUMNS = ["date", "transaction date", "posted date", "posting date", "post date"];
const DESCRIPTION_COLUMNS = ["description", "name", "merchant", "payee", "details", "transaction"];
const AMOUNT_COLUMNS = ["amount", "value", "charge", "debit", "withdrawal"];

/** Splits CSV text into rows, honoring double-quoted fields. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else if (char === "\n" || char === "\r") {
        // Lenient recovery: an unclosed quote ends at the line break
        // (Excel-style) so one bad row doesn't discard the rest of the file.
        if (char === "\r" && text[i + 1] === "\n") i++;
        inQuotes = false;
        row.push(field);
        field = "";
        if (row.some((f) => f.trim() !== "")) rows.push(row);
        row = [];
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);

  return rows;
}

function parseAmount(raw: string, rowNumber: number): number {
  let value = raw.trim().replace(/^\$/, "").replace(/,/g, "");
  if (/\(.*\)/.test(value)) value = `-${value.slice(1, -1)}`; // (45.00) = negative
  const parsed = Number(value);
  if (value === "" || Number.isNaN(parsed)) {
    throw new CsvParseError(`Row ${rowNumber}: amount "${raw}" is not a number`);
  }
  if (Math.abs(parsed) > 1_000_000) {
    throw new CsvParseError(`Row ${rowNumber}: amount "${raw}" is unreasonably large (max 1,000,000)`);
  }
  return Math.abs(parsed); // debits are money out; subscriptions cost positive amounts
}

function parseDate(raw: string, rowNumber: number): Date {
  const trimmed = raw.trim();
  const parsed = new Date(trimmed);
  if (trimmed === "" || Number.isNaN(parsed.getTime())) {
    throw new CsvParseError(`Row ${rowNumber}: date "${raw}" is not a valid date`);
  }
  return parsed;
}

const MAX_DATA_ROWS = 2000;

/**
 * Parses a bank-statement CSV (date, description, amount) into rows.
 * The first non-empty line must be a header naming those columns.
 * Fatal problems (bad header, empty file, unterminated quote, too many
 * rows) throw CsvParseError; per-row problems (bad date/amount, missing
 * description) are collected as issues so the user can fix or skip them.
 */
export function parseStatementCsv(text: string): {
  rows: ParsedRow[];
  issues: CsvRowIssue[];
} {
  if (text.trim() === "") throw new CsvParseError("The file is empty");

  const table = splitCsv(text);
  const headers = table[0].map((h) => h.trim().toLowerCase());
  const dateIndex = headers.findIndex((h) => DATE_COLUMNS.includes(h));
  const descriptionIndex = headers.findIndex((h) => DESCRIPTION_COLUMNS.includes(h));
  const amountIndex = headers.findIndex((h) => AMOUNT_COLUMNS.includes(h));

  const missing = [
    dateIndex === -1 && `one of: ${DATE_COLUMNS.join(", ")}`,
    descriptionIndex === -1 && `one of: ${DESCRIPTION_COLUMNS.join(", ")}`,
    amountIndex === -1 && `one of: ${AMOUNT_COLUMNS.join(", ")}`,
  ].filter(Boolean) as string[];
  if (missing.length > 0) {
    throw new CsvParseError(`Unrecognized CSV header — expected ${missing.join(" and ")}`);
  }
  if (table.length - 1 > MAX_DATA_ROWS) {
    throw new CsvParseError(
      `Files with more than ${MAX_DATA_ROWS} data rows are not supported — split the file`,
    );
  }

  const rows: ParsedRow[] = [];
  const issues: CsvRowIssue[] = [];
  for (let i = 1; i < table.length; i++) {
    const cells = table[i];
    const rowNumber = i + 1;
    // Semicolon-delimited rows arrive as one giant cell — split them back
    // into fields positionally.
    const rawCells =
      cells.length === 1 && cells[0].includes(";")
        ? cells[0].split(";").map((c) => c.trim())
        : cells;
    const fields = {
      date: (rawCells[dateIndex] ?? "").trim(),
      description: (rawCells[descriptionIndex] ?? "").trim(),
      amount: (rawCells[amountIndex] ?? "").trim(),
    };
    // Exporters sometimes repeat the header row mid-file — skip it silently.
    if (
      fields.date.toLowerCase() === "date" &&
      fields.amount.toLowerCase() === "amount"
    ) {
      continue;
    }
    try {
      const date = parseDate(fields.date, rowNumber);
      const amount = parseAmount(fields.amount, rowNumber);
      if (fields.description === "") {
        issues.push({
          rowNumber,
          fields,
          message: `Row ${rowNumber}: description is empty`,
        });
        continue;
      }
      rows.push({ date, description: fields.description, amount });
    } catch (error) {
      if (!(error instanceof CsvParseError)) throw error;
      issues.push({ rowNumber, fields, message: error.message });
    }
  }
  return { rows, issues };
}

/** Drops exact duplicates (same date + description + amount), e.g. repeated exports. */
export function deduplicateRows(rows: ParsedRow[]): {
  unique: ParsedRow[];
  duplicatesRemoved: number;
} {
  const seen = new Set<string>();
  const unique: ParsedRow[] = [];
  for (const row of rows) {
    const key = `${row.date.getTime()}|${row.description.toLowerCase()}|${row.amount}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(row);
  }
  return { unique, duplicatesRemoved: rows.length - unique.length };
}
