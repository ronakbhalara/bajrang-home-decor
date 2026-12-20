import { strToU8, zipSync } from "fflate";

// Writes an Excel file with the colours of the bill. A sheet has a title and one
// or more sections, each of them a table:
//   { name, title, subtitle, widths, sections: [{ title, columns, rows, totals }] }
// A column is { title, type }, with one of the types below.
const NAVY = "FF1D1A55";
const RED = "FFBF3617";
const RED_TINT = "FFF6E4DF";
const STRIPE = "FFF7F7FA";
const LINE = "FFD9DBE4";

const FONTS = {
  normal: '<sz val="11"/><color rgb="FF222222"/>',
  title: '<b/><sz val="18"/><color rgb="FFFFFFFF"/>',
  subtitle: '<sz val="11"/><color rgb="FF5C5B7A"/>',
  section: `<b/><sz val="14"/><color rgb="${RED}"/>`,
  header: '<b/><sz val="11"/><color rgb="FFFFFFFF"/>',
  total: `<b/><sz val="11"/><color rgb="${NAVY}"/>`,
  link: '<u/><sz val="11"/><color rgb="FF0C5675"/>',
};
const FONT_NAMES = Object.keys(FONTS);
// The first two fills are fixed by the file format.
const FILLS = [null, null, NAVY, RED, RED_TINT, STRIPE];

// Lakhs and crores, as in 1,23,456.00.
const AMOUNT_FORMAT =
  '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
const FORMATS = { general: 0, count: 1, amount: 164, date: 165 };

const TYPES = {
  text: { align: "left" },
  // Text such as "2 mt", or a plain number.
  quantity: { align: "right" },
  count: { align: "right", format: "count" },
  amount: { align: "right", format: "amount" },
  date: { align: "center", format: "date" },
  link: { align: "left", font: "link" },
};

const styles = [
  { font: "normal" },
  { font: "title", fill: NAVY, align: "left" },
  { font: "subtitle", align: "left" },
  { font: "section", align: "left" },
  { font: "header", fill: RED, align: "center", border: true },
];
const STYLE = { title: 1, subtitle: 2, section: 3, header: 4 };

// The style number of each column type in a plain, striped and total row.
const cellStyle = {};
Object.entries(TYPES).forEach(([type, { align, format, font }]) => {
  ["plain", "stripe", "total"].forEach((kind) => {
    cellStyle[`${type}-${kind}`] =
      styles.push({
        font: kind === "total" ? "total" : font || "normal",
        fill: { stripe: STRIPE, total: RED_TINT }[kind],
        align,
        format,
        border: true,
      }) - 1;
  });
});

// Excel refuses a file with control characters or a very long text.
const escapeXml = (value) =>
  String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .slice(0, 32000)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const CONTENT = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const getStylesXml = () => {
  const fonts = FONT_NAMES.map(
    (name) =>
      `<font>${FONTS[name]}<name val="Calibri"/><family val="2"/></font>`,
  );
  const fills = FILLS.slice(2).map(
    (color) =>
      `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/></patternFill></fill>`,
  );
  const sides = ["left", "right", "top", "bottom"].map(
    (side) => `<${side} style="thin"><color rgb="${LINE}"/></${side}>`,
  );
  const xfs = styles.map(({ font, fill, align, format, border }) => {
    const wrap = align === "left" && border ? ' wrapText="1"' : "";
    return (
      `<xf numFmtId="${FORMATS[format || "general"]}" fontId="${FONT_NAMES.indexOf(font)}"` +
      ` fillId="${fill ? FILLS.indexOf(fill) : 0}" borderId="${border ? 1 : 0}" xfId="0"` +
      ' applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
      `<alignment horizontal="${align || "general"}" vertical="center"${wrap}/></xf>`
    );
  });
  return [
    `${XML}<styleSheet ${MAIN}>`,
    `<numFmts count="2"><numFmt numFmtId="${FORMATS.amount}" formatCode="${escapeXml(AMOUNT_FORMAT)}"/>`,
    `<numFmt numFmtId="${FORMATS.date}" formatCode="dd\\-mm\\-yyyy"/></numFmts>`,
    `<fonts count="${fonts.length}">${fonts.join("")}</fonts>`,
    `<fills count="${FILLS.length}"><fill><patternFill patternType="none"/></fill>`,
    `<fill><patternFill patternType="gray125"/></fill>${fills.join("")}</fills>`,
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border>${sides.join("")}<diagonal/></border></borders>`,
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>`,
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
    "</styleSheet>",
  ].join("");
};

// No sheet here has more than 26 columns, so one letter is enough.
const getRef = (column, row) => `${String.fromCharCode(65 + column)}${row}`;

// Excel counts days from 30 December 1899.
const toExcelDate = (date) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  return match
    ? (Date.UTC(match[1], match[2] - 1, match[3]) - Date.UTC(1899, 11, 30)) /
        86400000
    : date;
};

const getCellXml = (value, style, ref) => {
  const start = `<c r="${ref}" s="${style}"`;
  if (value === "" || value === null || value === undefined) return `${start}/>`;
  return typeof value === "number"
    ? `${start}><v>${value}</v></c>`
    : `${start} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
};

function getSheetXml({ title, subtitle, widths, sections }) {
  const rows = [];
  const merges = [];
  const links = [];
  const lastColumn = widths.length - 1;
  let filter = "";
  let headerRow = 0;

  // A row is a list of [value, style].
  const addRow = (cells, height) => {
    const row = rows.length + 1;
    const size = height ? ` ht="${height}" customHeight="1"` : "";
    const content = cells.map(([value, style], column) =>
      getCellXml(value, style, getRef(column, row)),
    );
    rows.push(`<row r="${row}"${size}>${content.join("")}</row>`);
    return row;
  };
  const addWideRow = (value, style, width, height) => {
    const row = addRow(
      Array.from({ length: width }, (_, column) => [column ? "" : value, style]),
      height,
    );
    if (width > 1) merges.push(`${getRef(0, row)}:${getRef(width - 1, row)}`);
  };

  addWideRow(title, STYLE.title, widths.length, 34);
  addWideRow(subtitle, STYLE.subtitle, widths.length, 20);

  sections.forEach((section) => {
    const { columns, totals } = section;
    addRow([], 10);
    if (section.title) {
      addWideRow(section.title, STYLE.section, widths.length, 26);
    }
    headerRow = addRow(
      columns.map((column) => [column.title, STYLE.header]),
      24,
    );

    section.rows.forEach((values, index) => {
      const kind = index % 2 ? "stripe" : "plain";
      const row = addRow(
        columns.map(({ type }, column) => [
          type === "date" ? toExcelDate(values[column]) : values[column],
          cellStyle[`${type}-${kind}`],
        ]),
      );
      columns.forEach(({ type }, column) => {
        if (type === "link" && /^https:\/\//.test(values[column] || "")) {
          links.push({ ref: getRef(column, row), url: values[column] });
        }
      });
    });

    if (!section.rows.length) {
      addWideRow("No records", cellStyle["text-plain"], columns.length);
      return;
    }
    filter = `${getRef(0, headerRow)}:${getRef(columns.length - 1, rows.length)}`;
    if (totals) {
      addRow(
        columns.map(({ type }, column) => [
          totals[column],
          cellStyle[`${type}-total`],
        ]),
        22,
      );
    }
  });

  // With one table the headings stay in view and the rows can be filtered.
  const isSingle = sections.length === 1;
  const cols = widths.map(
    (width, index) =>
      `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
  );
  const xml = [
    `${XML}<worksheet ${MAIN} xmlns:r="${REL}">`,
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
    '<sheetViews><sheetView showGridLines="0" workbookViewId="0">',
    isSingle
      ? `<pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/>`
      : "",
    '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>',
    `<cols>${cols.join("")}</cols><sheetData>${rows.join("")}</sheetData>`,
    isSingle && filter ? `<autoFilter ref="${filter}"/>` : "",
    `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`,
    links.length
      ? `<hyperlinks>${links.map(({ ref }, index) => `<hyperlink ref="${ref}" r:id="rId${index + 1}"/>`).join("")}</hyperlinks>`
      : "",
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>',
    '<pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/>',
    // Mobile and bill numbers are text on purpose.
    `<ignoredErrors><ignoredError sqref="A1:${getRef(lastColumn, rows.length)}" numberStoredAsText="1"/></ignoredErrors>`,
    "</worksheet>",
  ].join("");

  const rels = links.map(
    ({ url }, index) =>
      `<Relationship Id="rId${index + 1}" Type="${REL}/hyperlink" Target="${escapeXml(url)}" TargetMode="External"/>`,
  );
  return { xml, rels };
}

const getRelationships = (relationships) =>
  `${XML}<Relationships xmlns="${PACKAGE}/relationships">${relationships.join("")}</Relationships>`;

export function createXlsx(sheets) {
  const numbers = sheets.map((_, index) => index + 1);
  const files = {
    "[Content_Types].xml": [
      `${XML}<Types xmlns="${PACKAGE}/content-types">`,
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      `<Override PartName="/xl/workbook.xml" ContentType="${CONTENT}.sheet.main+xml"/>`,
      `<Override PartName="/xl/styles.xml" ContentType="${CONTENT}.styles+xml"/>`,
      ...numbers.map(
        (number) =>
          `<Override PartName="/xl/worksheets/sheet${number}.xml" ContentType="${CONTENT}.worksheet+xml"/>`,
      ),
      "</Types>",
    ].join(""),
    "_rels/.rels": getRelationships([
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>`,
    ]),
    "xl/workbook.xml": [
      `${XML}<workbook ${MAIN} xmlns:r="${REL}"><sheets>`,
      ...numbers.map(
        (number) =>
          `<sheet name="${escapeXml(sheets[number - 1].name)}" sheetId="${number}" r:id="rId${number}"/>`,
      ),
      "</sheets></workbook>",
    ].join(""),
    "xl/_rels/workbook.xml.rels": getRelationships([
      ...numbers.map(
        (number) =>
          `<Relationship Id="rId${number}" Type="${REL}/worksheet" Target="worksheets/sheet${number}.xml"/>`,
      ),
      `<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/>`,
    ]),
    "xl/styles.xml": getStylesXml(),
  };
  sheets.forEach((sheet, index) => {
    const { xml, rels } = getSheetXml(sheet);
    files[`xl/worksheets/sheet${index + 1}.xml`] = xml;
    if (rels.length) {
      files[`xl/worksheets/_rels/sheet${index + 1}.xml.rels`] =
        getRelationships(rels);
    }
  });

  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, text]) => [path, strToU8(text)]),
    ),
  );
}
