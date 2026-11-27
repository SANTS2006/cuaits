/** CSV, Excel and PDF downloads. `fields` is [{ label, get(row) }]. Heavy libraries load only when used. */
const text = (value) => String(value ?? "").trim();
const table = (fields, rows) => ({
  head: fields.map((f) => f.label),
  body: rows.map((row) => fields.map((f) => (typeof f.get(row) === "number" ? f.get(row) : text(f.get(row))))),
});

function save(blob, filename) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

function csv(name, head, body) {
  // A leading quote stops spreadsheet apps from running a value as a formula.
  const cell = (v) => `"${(typeof v === "number" ? String(v) : v.replace(/^[=+\-@\t\r]/, "'$&")).replaceAll('"', '""')}"`;
  const lines = [head, ...body].map((row) => row.map(cell).join(","));
  save(new Blob([`﻿${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" }), `${name}-${stamp()}.csv`);
}

const xml = (value) => String(value)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
  .replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));

const column = (index) => (index >= 26 ? column(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

async function excel(name, head, body) {
  const { zipSync, strToU8 } = await import("fflate");
  const cell = (value, c, r, style) => (typeof value === "number" && Number.isFinite(value)
    ? `<c r="${column(c)}${r}"><v>${value}</v></c>`
    // Inline strings are always shown as text, never run as formulas.
    : `<c r="${column(c)}${r}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(value).slice(0, 32000)}</t></is></c>`);
  const rows = [head, ...body].map((row, i) => `<row r="${i + 1}">${row.map((v, c) => cell(v, c, i + 1, i === 0 ? ' s="1"' : "")).join("")}</row>`).join("");
  const widths = head.map((h, c) => Math.min(60, Math.max(h.length, ...body.slice(0, 500).map((row) => String(row[c]).length)) + 3));
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const types = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const files = {
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${types}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${types}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${types}.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Export" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`,
  };
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([path, content]) => [path, strToU8(header + content)])));
  save(new Blob([zipped], { type: `${types}.sheet` }), `${name}-${stamp()}.xlsx`);
}

async function pdf(name, head, body, title) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const wide = head.length > 8;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: wide ? "a3" : "a4" });
  doc.setFontSize(14);
  doc.text(`CUAITS: ${title}`, 12, 14);
  doc.setFontSize(9);
  doc.text(`${body.length} records. Exported ${new Date().toLocaleString()}`, 12, 20);
  autoTable(doc, {
    startY: 24, head: [head], body: body.map((row) => row.map(String)), margin: { left: 12, right: 12, bottom: 14 },
    styles: { fontSize: wide ? 7 : 9, cellPadding: 2, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [40, 28, 89], textColor: 255 }, alternateRowStyles: { fillColor: [245, 244, 250] },
    didDrawPage: () => doc.text(`Page ${doc.getNumberOfPages()}`, 12, doc.internal.pageSize.getHeight() - 7),
  });
  doc.save(`${name}-${stamp()}.pdf`);
}

const WRITERS = { csv, excel, pdf };

export async function exportTable(format, { name, title, fields, rows }) {
  const { head, body } = table(fields, rows);
  await WRITERS[format](name, head, body, title || name.replaceAll("-", " "));
}
