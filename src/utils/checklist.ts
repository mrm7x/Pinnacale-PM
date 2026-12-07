import ExcelJS from 'exceljs';
import type { ChecklistItem, Project } from '../types';
import { parseDate } from './scheduler';
import { BRAND, FONT, applySheetChrome, line, metaPairs, solid, writeBrandHeader } from './excelBrand';
import { excelValue, parseDateCell } from './importTasks';

export const STANDARD_CHECKLIST = [
  'Enable External Access',
  'Register for Sage University',
  'Complete Config Review Document',
  'Complete Import Workbook Template',
  'Complete Sage University Courses',
  'Provide Stationary / Layouts and Logos',
  'Provide Financial Reports layouts with COA mapping',
];

/** The project's checklist, or the standard items if it was never edited. */
export const projectChecklist = (p: Project): ChecklistItem[] =>
  p.checklist ?? STANDARD_CHECKLIST.map((text, i) => ({ id: `std-${i + 1}`, text, done: false, dueDate: null, responsible: '' }));

export type ChecklistRag = 'done' | 'green' | 'amber' | 'red';

/** Red on or after the due date, amber 1–5 days before it, green otherwise. */
export function checklistRag(item: ChecklistItem, today = new Date()): ChecklistRag {
  if (item.done) return 'done';
  if (!item.dueDate) return 'green';
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((parseDate(item.dueDate).getTime() - midnight.getTime()) / 86_400_000);
  if (days <= 0) return 'red';
  return days <= 5 ? 'amber' : 'green';
}

export const RAG_LABEL: Record<ChecklistRag, string> = { done: 'Done', green: 'On track', amber: 'Due soon', red: 'Overdue' };

// ---------------------------------------------------------------------------
// Excel: "Checklist" sheet of the project export, and reading it back.
// ---------------------------------------------------------------------------

export const CHECKLIST_SHEET_NAME = 'Checklist';
const HEADERS = ['#', 'Done', 'Item', 'Responsible', 'Due date', 'Status'];
const RAG_STYLE: Record<ChecklistRag, { fill: string; ink: string }> = {
  done:  { fill: 'FFECEDF0', ink: 'FF676C77' },
  green: { fill: 'FFE8F2EC', ink: 'FF15803D' },
  amber: { fill: 'FFF8EEE6', ink: 'FFB45309' },
  red:   { fill: 'FFF9E9E9', ink: 'FFC62828' },
};

export function addChecklistSheet(workbook: ExcelJS.Workbook, project: Project, logoId?: number): void {
  const items = projectChecklist(project);
  const sheet = workbook.addWorksheet(CHECKLIST_SHEET_NAME);
  sheet.columns = [{ width: 6 }, { width: 9 }, { width: 52 }, { width: 24 }, { width: 14 }, { width: 13 }];

  const done = items.filter(i => i.done).length;
  const HEADER_ROW = writeBrandHeader(sheet, {
    lastCol: HEADERS.length,
    sheetLabel: 'Checklist',
    project,
    logoId,
    meta: metaPairs([['Complete', `${done} of ${items.length}`, BRAND.orangeInk],
      ['Exported', new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })]]),
  });
  const hRow = sheet.getRow(HEADER_ROW);
  hRow.height = 26;
  HEADERS.forEach((h, i) => {
    const c = hRow.getCell(i + 1);
    c.value = h;
    c.font = { bold: true, size: 10, color: { argb: BRAND.white }, name: FONT };
    c.fill = solid(BRAND.navy);
    c.alignment = { vertical: 'middle', horizontal: i === 2 || i === 3 ? 'left' : 'center', indent: i === 2 || i === 3 ? 1 : 0 };
    c.border = { bottom: line('medium', BRAND.orange) };
  });

  // Spare rows so items can be added in Excel and imported back.
  const FIRST = HEADER_ROW + 1;
  const LAST = FIRST + Math.max(15, items.length + 10) - 1;
  for (let r = FIRST; r <= LAST; r++) {
    const item = items[r - FIRST];
    const row = sheet.getRow(r);
    row.height = 21;
    const due = item?.dueDate ? parseDate(item.dueDate) : null;
    const values: ExcelJS.CellValue[] = [
      item ? r - FIRST + 1 : '',
      item ? (item.done ? 'Yes' : 'No') : '',
      item?.text ?? '',
      item?.responsible ?? '',
      due ? new Date(Date.UTC(due.getFullYear(), due.getMonth(), due.getDate())) : null,
      // Live in Excel, so the colour stays right as the days pass and as cells are edited.
      { formula: `IF(C${r}="","",IF(B${r}="Yes","Done",IF(E${r}="","On track",IF(E${r}-TODAY()<=0,"Overdue",IF(E${r}-TODAY()<=5,"Due soon","On track")))))`,
        result: item ? RAG_LABEL[checklistRag(item)] : '' },
    ];
    values.forEach((v, ci) => {
      const cell = row.getCell(ci + 1);
      cell.value = v;
      cell.font = { size: 10, name: FONT, color: { argb: ci === 0 ? BRAND.faint : BRAND.text }, bold: ci === 5 };
      cell.alignment = { vertical: 'middle', horizontal: ci === 2 || ci === 3 ? 'left' : 'center', indent: ci === 2 || ci === 3 ? 1 : 0 };
      cell.border = { bottom: line('thin', BRAND.border) };
    });
    row.getCell(2).dataValidation = { type: 'list', allowBlank: true, formulae: ['"Yes,No"'] };
    row.getCell(5).numFmt = 'd mmm yyyy';
  }

  const statusRules = (['red', 'amber', 'green', 'done'] as ChecklistRag[]).map((rag, i) => ({
    type: 'cellIs' as const, operator: 'equal' as const, formulae: [`"${RAG_LABEL[rag]}"`], priority: i + 1,
    style: {
      fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: RAG_STYLE[rag].fill }, fgColor: { argb: RAG_STYLE[rag].fill } },
      font: { bold: true, color: { argb: RAG_STYLE[rag].ink } },
    },
  }));
  sheet.addConditionalFormatting({ ref: `F${FIRST}:F${LAST}`, rules: statusRules });

  sheet.views = [{ state: 'frozen', xSplit: 0, ySplit: HEADER_ROW, topLeftCell: `A${FIRST}`, activeCell: `C${FIRST}` }];
  applySheetChrome(sheet, { printTitleRows: `${HEADER_ROW}:${HEADER_ROW}`, landscape: false });
}

const norm = (v: unknown) => String(excelValue(v) ?? '').trim().toLowerCase();
const DONE_WORDS = new Set(['yes', 'y', 'true', 'done', 'x', '✓', '✔', '1', 'complete', 'completed']);

/**
 * Items from a workbook's "Checklist" sheet (or the first sheet with an "Item" column).
 * Throws with a readable message when there is nothing usable.
 */
export async function readChecklistWorkbook(file: File): Promise<ChecklistItem[]> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Please choose an Excel (.xlsx) file.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const named = wb.worksheets.find(ws => ws.name.trim().toLowerCase() === 'checklist');

  for (const ws of named ? [named] : wb.worksheets) {
    const rows: unknown[][] = [];
    ws.eachRow((row, n) => { rows[n] = (row.values as unknown[]).slice(1); });
    const headerIdx = rows.findIndex(r => r?.some(v => norm(v) === 'item'));
    if (headerIdx < 0) continue;
    const head = rows[headerIdx].map(norm);
    const col = (...names: string[]) => head.findIndex(h => names.includes(h));
    const cItem = col('item'), cDone = col('done', 'complete', 'completed'),
      cResp = col('responsible', 'owner', 'responsible person'), cDue = col('due date', 'due');

    const items: ChecklistItem[] = [];
    rows.slice(headerIdx + 1).forEach(r => {
      const text = r ? String(excelValue(r[cItem]) ?? '').trim() : '';
      if (!text) return;
      const due = cDue >= 0 ? parseDateCell(excelValue(r[cDue])) : undefined;
      items.push({
        id: `cl-${crypto.randomUUID()}`,
        text,
        done: cDone >= 0 && DONE_WORDS.has(norm(r[cDone])),
        dueDate: due || null, // an unreadable date is dropped, not fatal
        responsible: cResp >= 0 ? String(excelValue(r[cResp]) ?? '').trim() : '',
      });
    });
    if (items.length) return items;
  }
  throw new Error('No checklist found. Use the "Checklist" sheet of the project export (it needs an "Item" column).');
}
