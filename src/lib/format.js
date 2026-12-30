// Whole amounts are shown without ".00"; paise are kept, as in 1,250.50.
const formatNumber = (value, options) =>
  new Intl.NumberFormat("en-IN", {
    ...options,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    trailingZeroDisplay: "stripIfInteger",
  }).format(Number(value) || 0);

export const formatCurrency = (value) =>
  formatNumber(value, { style: "currency", currency: "INR" });

export const formatAmount = (value) => formatNumber(value);

export const getToday = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

// Day-month-year, as on the printed bill.
export const formatDate = (date) => (date || "").split("-").reverse().join("-");

const toLatinDigits = (value) =>
  String(value ?? "").replace(/[૦-૯]/g, (digit) => "૦૧૨૩૪૫૬૭૮૯".indexOf(digit));

// Splits "2 mt" into its number and unit. Returns null when the text does not
// start with a number, or has a second one ("5x3") that makes it ambiguous.
const parseQuantity = (quantity) => {
  const match = toLatinDigits(quantity)
    .trim()
    .match(/^(\d[\d,]*\.?\d*|\.\d+)\s*(\D*)$/);
  return match
    ? { number: Number(match[1].replaceAll(",", "")) || 0, unit: match[2] }
    : null;
};

export const getQuantityNumber = (quantity) =>
  parseQuantity(quantity)?.number || 0;

// A quantity with a unit is stored as typed, one without as a number.
export const serializeQuantity = (quantity) =>
  parseQuantity(quantity)?.unit
    ? String(quantity).trim()
    : getQuantityNumber(quantity);

export const formatQuantity = (quantity) =>
  parseQuantity(quantity)?.unit
    ? String(quantity).trim()
    : getQuantityNumber(quantity).toLocaleString("en-IN", {
        maximumFractionDigits: 2,
      });

export const calculateItemAmount = (quantity, rate) =>
  Math.round(getQuantityNumber(quantity) * (Number(rate) || 0) * 100) / 100;

export const calculateGrandTotal = (items) =>
  Math.round(
    items.reduce((sum, item) => sum + calculateItemAmount(item.quantity, item.rate), 0) *
      100,
  ) / 100;

export const toAmount = (value) => Math.round((Number(value) || 0) * 100) / 100;

// On a final bill the amounts can be typed, so they are added up as they are.
// On an estimate they always follow from quantity and rate.
export const sumItemAmounts = (items) =>
  toAmount(items.reduce((sum, item) => sum + toAmount(item.amount), 0));

// What is left to pay. Only a final bill has a discount and an advance;
// grandTotal is always the sum of the items.
export const calculatePayable = ({
  grandTotal,
  isFinalBill,
  discount,
  advanceAmount,
}) =>
  isFinalBill
    ? toAmount(toAmount(grandTotal) - toAmount(discount) - toAmount(advanceAmount))
    : toAmount(grandTotal);

// The lines printed above the total, when there is something to deduct.
export const getBillSummary = ({
  grandTotal,
  isFinalBill,
  discount,
  advanceAmount,
  advanceMode,
}) => {
  if (!isFinalBill) return [];
  const deductions = [
    { label: "Advance", amount: -toAmount(advanceAmount), mode: advanceMode },
    { label: "Discount", amount: -toAmount(discount) },
  ].filter(({ amount }) => amount);
  return deductions.length
    ? [{ label: "Sub Total", amount: toAmount(grandTotal) }, ...deductions]
    : [];
};

export const isHeading = (item) => item.type === "heading";

// Splits the flat list at its headings (rooms). Single items, which are in no
// room, form groups without a heading: those before the first room, and those
// after a heading marked as single, which only ends the room above it.
export const groupItems = (items) => {
  const groups = [];
  items.forEach((item) => {
    if (isHeading(item) && !item.isSingle) {
      groups.push({ id: item.id, heading: item, items: [] });
      return;
    }
    if (!groups.length || (item.isSingle && groups.at(-1).heading)) {
      groups.push({ id: item.id, heading: null, items: [] });
    }
    if (!isHeading(item)) groups.at(-1).items.push(item);
  });

  // Each room is numbered from 1. Single items share one series.
  let singleCount = 0;
  return groups.map((group) => {
    const firstNumber = group.heading ? 1 : singleCount + 1;
    if (!group.heading) singleCount += group.items.length;
    return { ...group, firstNumber, total: sumItemAmounts(group.items) };
  });
};

// The printed lines: each room has its name above and its total below.
export const getBillRows = (items) =>
  groupItems(items).flatMap(({ heading, items: groupedItems, firstNumber, total }) => {
    const rows = groupedItems.map((item, index) => ({
      type: "item",
      number: firstNumber + index,
      item,
    }));
    return heading
      ? [
          { type: "heading", name: heading.description },
          ...rows,
          { type: "total", name: heading.description, amount: total },
        ]
      : rows;
  });

const sumPageRows = (rows) =>
  sumItemAmounts(rows.filter(({ type }) => type === "item").map(({ item }) => item));

// After the first page: one line for all the pages before, and one for this page.
// So a long bill has no more lines than a short one.
const PAGE_LINE_COUNT = 2;

const getPageLines = (amounts) => {
  const page = amounts.length;
  if (page < 2) return [];
  return [
    {
      name: page > 2 ? `Page 1 - ${page - 1}` : "Page 1",
      amount: toAmount(amounts.slice(0, -1).reduce((sum, amount) => sum + amount, 0)),
    },
    { name: `Page ${page}`, amount: amounts.at(-1) },
    // A page without items, such as one with only a room total, has no line.
  ].filter(({ amount }) => amount);
};

/**
 * Splits the printed lines into pages of `rowCount` rows. Each page gets its
 * page lines and the total up to and including it. The last page also needs
 * room for the summary lines.
 */
export const getBillPages = (rows, rowCount, summaryLength = 0, showPageTotals = true) => {
  const getReserved = (pageNumber) =>
    showPageTotals && pageNumber > 1 ? PAGE_LINE_COUNT : 0;
  const pages = [[]];
  rows.forEach((row) => {
    let page = pages.at(-1);
    const capacity = rowCount - getReserved(pages.length);
    // A room name never stands alone at the bottom of a page.
    if (page.length >= (row.type === "heading" ? capacity - 1 : capacity)) {
      page = [];
      pages.push(page);
    }
    page.push(row);
  });
  if (pages.at(-1).length + getReserved(pages.length) + summaryLength > rowCount) {
    pages.push([]);
  }

  const amounts = pages.map(sumPageRows);
  return pages.map((pageRows, index) => {
    const soFar = amounts.slice(0, index + 1);
    return {
      rows: pageRows,
      pageLines: showPageTotals ? getPageLines(soFar) : [],
      total: toAmount(soFar.reduce((sum, amount) => sum + amount, 0)),
    };
  });
};

export const createHeading = () => ({
  id: crypto.randomUUID(),
  type: "heading",
  description: "",
});

// Ends the room above it, so that the items below it are in no room.
export const createSingleHeading = () => ({
  ...createHeading(),
  isSingle: true,
});

export const createEmptyItem = () => ({
  id: crypto.randomUUID(),
  description: "",
  quantity: "",
  rate: "",
  amount: 0,
});

const SMALL_NUMBERS =
  "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
    " ",
  );
const TENS = "Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ");

const numberInWords = (number) => {
  if (number < 20) return SMALL_NUMBERS[number];
  if (number < 100) {
    return [TENS[Math.floor(number / 10) - 2], number % 10 && SMALL_NUMBERS[number % 10]]
      .filter(Boolean)
      .join(" ");
  }
  const [size, name] = [
    [10000000, "Crore"],
    [100000, "Lakh"],
    [1000, "Thousand"],
    [100, "Hundred"],
  ].find(([unit]) => number >= unit);
  const rest = number % size;
  return [numberInWords(Math.floor(number / size)), name, rest && numberInWords(rest)]
    .filter(Boolean)
    .join(" ");
};

// 10500.5 is "Rupees Ten Thousand Five Hundred and Fifty Paise Only".
export const amountInWords = (amount) => {
  const totalPaise = Math.round((Number(amount) || 0) * 100);
  const paise = totalPaise % 100;
  return `Rupees ${numberInWords(Math.floor(totalPaise / 100))}${
    paise ? ` and ${numberInWords(paise)} Paise` : ""
  } Only`;
};
