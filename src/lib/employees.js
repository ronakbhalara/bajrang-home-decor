import { formatAmount, formatDate, formatQuantity, getToday, toAmount } from "@/lib/format";

const sum = (records, field) =>
  records.reduce((total, record) => total + Math.round(record[field] * 100), 0) / 100;

// Entries saved before a row could have many lines have one qty and rate.
export const getLines = ({ lines, quantity, rate, amount }) =>
  lines || [{ quantity, rate, amount }];

// A long row is printed in parts, so that each fits on a page. The first part
// also has the drawing and the description.
const FIRST_PART_LINES = 12;
const NEXT_PART_LINES = 24;

const splitLines = (lines) => {
  const parts = [lines.slice(0, FIRST_PART_LINES)];
  for (let start = FIRST_PART_LINES; start < lines.length; start += NEXT_PART_LINES) {
    parts.push(lines.slice(start, start + NEXT_PART_LINES));
  }
  return parts;
};

const oldestFirst = (left, right) =>
  left.date.localeCompare(right.date) ||
  (left.createdAt || 0) - (right.createdAt || 0);

/**
 * The work, upad and total of one employee, with the entries oldest first.
 * The total is work minus upad: below zero, the upad is more than the work.
 */
export const getEmployeeSummary = (data, employeeId) => {
  const own = (records) =>
    records.filter((record) => record.employeeId === employeeId).sort(oldestFirst);
  const work = own(data.work);
  const advances = own(data.advances);
  const workTotal = sum(work, "total");
  const advanceTotal = sum(advances, "amount");
  return {
    work,
    advances,
    workTotal,
    advanceTotal,
    balance: toAmount(workTotal - advanceTotal),
  };
};

// Red when more upad was taken than the work done, green when less.
export const getBalanceClass = (balance) =>
  balance < 0 ? "is-red" : balance > 0 ? "is-green" : "";

const createReport = (employee, entries, { title, fileName, ...content }) => {
  const from = entries[0]?.date;
  const to = entries.at(-1)?.date;
  return {
    title,
    person: employee.name,
    phone: employee.phone,
    details: [
      ["Employee name", employee.name],
      ["Mobile no.", employee.phone || "-"],
      ["Date range", from ? `${formatDate(from)} to ${formatDate(to)}` : "-"],
      ["Report date", formatDate(getToday())],
    ],
    fileName: `${fileName}-${employee.name}-${getToday()}`,
    ...content,
  };
};

// A column is { label, width, isAmount }; the one without a width takes the rest.
// A row of work is printed as a block: the drawing, the description below it,
// then the qty and rate lines and the total of the row.
export const createWorkReport = (employee, work) =>
  createReport(employee, work, {
    title: "Work report",
    fileName: "Work",
    columns: [
      { label: "No.", width: 44 },
      { label: "Qty", isAmount: true },
      { label: "Rate", width: 190, isAmount: true },
      { label: "Amount (₹)", width: 190, isAmount: true },
    ],
    rows: work
      .flatMap((entry) => entry.items.map((item, index) => ({ entry, item, index })))
      .flatMap(({ entry, item, index }, position) => {
        const parts = splitLines(getLines(item));
        return parts.map((lines, part) => ({
          key: `${entry.id}-${index}-${part}`,
          number: position + 1,
          heading: `Bill no. ${entry.billNumber || "-"}   |   ${formatDate(entry.date)}${part ? "   (continued)" : ""}`,
          sketch: part ? [] : item.sketch,
          description: part ? "" : item.description.trim().replace(/\s*\n\s*/g, "; "),
          lines: lines.map((line) => [
            formatQuantity(line.quantity),
            formatAmount(line.rate),
            formatAmount(line.amount),
          ]),
          total: part === parts.length - 1 ? item.amount : null,
        }));
      }),
    totals: [{ label: "Total work", amount: sum(work, "total") }],
  });

export const createUpadReport = (employee, { advances, advanceTotal, workTotal, balance }) =>
  createReport(employee, advances, {
    title: "Upad report",
    fileName: "Upad",
    columns: [
      { label: "No.", width: 40 },
      { label: "Name" },
      { label: "Date", width: 110 },
      { label: "Amount (₹)", width: 140, isAmount: true },
    ],
    rows: advances.map((advance, index) => ({
      key: advance.id,
      cells: [
        index + 1,
        employee.name,
        formatDate(advance.date),
        formatAmount(advance.amount),
      ],
    })),
    totals: [
      { label: "Total upad", amount: advanceTotal },
      { label: "Total work", amount: workTotal },
      { label: "Total (work - upad)", amount: balance, className: getBalanceClass(balance) },
    ],
  });
