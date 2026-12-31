// The data and the page breaks of the printed kharcho report of one person.

// Space for the report on an A4 page of 794x1123, between the margins and above
// the page number. A few pixels are left spare.
const PAGE_SPACE = 995;
// The space above a table, as in globals.css.
export const TABLE_GAP = 16;

// The same person, however the spaces and capitals were typed.
export const getPersonKey = (name) =>
  String(name || "")
    .normalize()
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

// Added in paise, so that no fraction is lost.
export const sumExpenses = (expenses) =>
  expenses.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0) / 100;

/**
 * The report of one person's `expenses`, oldest first. `from` and `to` are the
 * chosen dates, which may be empty.
 */
export const createExpenseReport = (expenses, { person, from = "", to = "", today }) => {
  const rows = [...expenses].sort(
    (left, right) =>
      left.date.localeCompare(right.date) ||
      (left.createdAt || 0) - (right.createdAt || 0),
  );
  return {
    person,
    rows,
    from: from || rows[0]?.date || "",
    to: to || rows.at(-1)?.date || "",
    date: today,
    total: sumExpenses(rows),
  };
};

/**
 * Splits the report into pages, from the measured heights. A row is never cut,
 * and the total stays with the last row.
 * Returns [{ rows, isLast }] with indexes into the report.
 */
export const paginateReport = (heights) => {
  const pages = [{ rows: [], isLast: false }];
  let used = heights.firstHead + TABLE_GAP + heights.rowsHead;

  heights.rows.forEach((height, index) => {
    const isLast = index === heights.rows.length - 1;
    const needed = isLast ? height + heights.closing : height;
    if (pages.at(-1).rows.length && used + needed > PAGE_SPACE) {
      pages.push({ rows: [], isLast: false });
      used = heights.nextHead + TABLE_GAP + heights.rowsHead;
    }
    used += needed;
    pages.at(-1).rows.push(index);
  });
  pages.at(-1).isLast = true;
  return pages;
};
