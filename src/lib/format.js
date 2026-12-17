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

const toAmount = (value) => Math.round((Number(value) || 0) * 100) / 100;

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
}) => {
  if (!isFinalBill) return [];
  const deductions = [
    { label: "Advance", amount: -toAmount(advanceAmount) },
    { label: "Discount", amount: -toAmount(discount) },
  ].filter(({ amount }) => amount);
  return deductions.length
    ? [{ label: "Sub Total", amount: toAmount(grandTotal) }, ...deductions]
    : [];
};

export const isHeading = (item) => item.type === "heading";

// A final bill is one plain list. The rooms stay saved but are not shown.
export const getVisibleItems = (items, isFinalBill) =>
  isFinalBill ? items.filter((item) => !isHeading(item)) : items;

// Splits the flat list at its headings (rooms). Items before the first
// heading form a group without one.
export const groupItems = (items) => {
  const groups = [];
  items.forEach((item) => {
    if (isHeading(item)) {
      groups.push({ heading: item, items: [] });
    } else {
      if (!groups.length) groups.push({ heading: null, items: [] });
      groups.at(-1).items.push(item);
    }
  });
  return groups.map((group) => ({
    ...group,
    total: calculateGrandTotal(group.items),
  }));
};

// The printed lines: each room has its name above and its total below.
export const getBillRows = (items) =>
  groupItems(items).flatMap(({ heading, items: groupedItems, total }) => {
    const rows = groupedItems.map((item, index) => ({
      type: "item",
      number: index + 1,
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

export const createHeading = () => ({
  id: crypto.randomUUID(),
  type: "heading",
  description: "",
});

export const createEmptyItem = () => ({
  id: crypto.randomUUID(),
  description: "",
  quantity: "",
  rate: "",
  amount: 0,
});
