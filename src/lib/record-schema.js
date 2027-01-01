// Checks what the browser sends before it is stored: only known fields, of the
// right type and a sensible size.
export class InvalidRecordError extends Error {}

const fail = (field) => {
  throw new InvalidRecordError(`The value of "${field}" is not valid.`);
};

const text = (maxLength) => (value, field) =>
  typeof value === "string" && value.length <= maxLength ? value : fail(field);

const amount = (value, field) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : fail(field);

const flag = (value, field) =>
  typeof value === "boolean" ? value : fail(field);

const matching = (pattern) => (value, field) =>
  typeof value === "string" && pattern.test(value) ? value : fail(field);

const oneOf = (...options) => (value, field) =>
  options.includes(value) ? value : fail(field);

const listOf = (check, maxLength) => (value, field) =>
  Array.isArray(value) && value.length <= maxLength
    ? value.map((entry) => check(entry, field))
    : fail(field);

const object = (fields, required = []) => (value, field = "record") => {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(field);
  required.forEach((name) => {
    if (value[name] === undefined) fail(name);
  });
  // Fields that are not listed are dropped.
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([name]) => value[name] !== undefined)
      .map(([name, check]) => [name, check(value[name], name)]),
  );
};

const date = matching(/^\d{4}-\d{2}-\d{2}$/);
const paymentMode = oneOf("", "cash", "online", "cheque");
const quantity = (value, field) =>
  typeof value === "number" ? amount(value, field) : text(50)(value, field);

const heading = object(
  { type: oneOf("heading"), description: text(2000), isSingle: flag },
  ["description"],
);
const item = object(
  { description: text(2000), quantity, rate: amount, amount },
  ["description", "quantity", "rate", "amount"],
);
const items = listOf(
  (value, field) =>
    value?.type === "heading" ? heading(value, field) : item(value, field),
  1000,
);

export const PHOTO_PATH = /^estimates\/admin\/[\w-]{1,64}\/[\w-]{1,100}$/;
const image = object(
  {
    imageUrl: matching(/^https:\/\/res\.cloudinary\.com\/[^\s"'<>]{1,500}$/),
    storagePath: matching(PHOTO_PATH),
    groupId: text(64),
  },
  ["imageUrl"],
);

export const checkId = matching(/^[\w-]{1,64}$/);
export const checkSide = oneOf("customer", "supplier");
export const checkPhone = text(40);

export const checkBill = object(
  {
    customerName: text(500),
    customerPhone: checkPhone,
    address: text(2000),
    estimateNumber: text(100),
    date,
    items,
    grandTotal: amount,
    isFinalBill: flag,
    discount: amount,
    advanceAmount: amount,
    advanceMode: paymentMode,
    photoGroups: listOf(
      object({ id: text(64), note: text(5000) }, ["id", "note"]),
      500,
    ),
    images: listOf(image, 500),
  },
  ["customerName", "address", "date", "items", "grandTotal"],
);

const checkPaymentFields = object(
  {
    name: text(500),
    phone: checkPhone,
    address: text(2000),
    amount,
    date,
    note: text(2000),
    mode: paymentMode,
    isDiscount: flag,
    billId: text(64),
    billNumber: text(100),
  },
  ["phone", "amount", "date"],
);

export const checkPayment = (value, field = "record") => {
  const payment = checkPaymentFields(value, field);
  if (!payment.isDiscount && !payment.mode) {
    fail("mode");
  }
  return payment;
};

export const checkPurchase = object(
  {
    name: text(500),
    phone: checkPhone,
    address: text(2000),
    date,
    items,
    total: amount,
    paidAmount: amount,
    paidMode: paymentMode,
    note: text(2000),
  },
  ["name", "phone", "date", "items", "total"],
);

const stroke = object(
  {
    d: matching(/^M[0-9 LZM]{1,6100}$/),
    color: matching(/^#[0-9a-f]{6}$/),
    width: amount,
  },
  ["d", "color", "width"],
);
const strokes = listOf(stroke, 1500);

export const checkFollowUp = (value, field = "record") => {
  const followUp = object(
    {
      type: oneOf("shop", "online"),
      customerName: text(500),
      customerPhone: checkPhone,
      address: text(1000),
      date,
      followUpDate: date,
      products: listOf(text(500), 40),
      sketch: strokes,
    },
    ["type", "customerName", "date", "followUpDate", "products", "sketch"],
  )(value, field);
  // One database document holds at most 1 MiB.
  if (JSON.stringify(followUp).length > 700000) {
    throw new InvalidRecordError("The sketch is too big. Clear a part of it.");
  }
  return followUp;
};

export const checkExpense = object(
  {
    accountId: checkId,
    date,
    amount,
    note: text(2000),
  },
  ["accountId", "date", "amount", "note"],
);

export const checkFlag = flag;

export const checkExpenseAccount = object(
  {
    name: (value, field) =>
      text(200)(value, field).trim() ? value : fail(field),
  },
  ["name"],
);

export const MAX_WORK_ITEMS = 50;
// Qty and rate lines in one row.
export const MAX_WORK_LINES = 30;

export const checkEmployee = object(
  {
    name: (value, field) =>
      text(200)(value, field).trim() ? value : fail(field),
    phone: checkPhone,
  },
  ["name", "phone"],
);

const workLine = object({ quantity, rate: amount, amount }, [
  "quantity",
  "rate",
  "amount",
]);

// One row of a work entry: what was done, and its qty and rate lines.
const workItem = object(
  {
    description: text(500),
    sketch: strokes,
    lines: listOf(workLine, MAX_WORK_LINES),
  },
  ["description", "sketch", "lines"],
);

export const checkWork = (value, field = "record") => {
  const work = object(
    {
      employeeId: checkId,
      date,
      billNumber: text(100),
      items: listOf(workItem, MAX_WORK_ITEMS),
    },
    ["employeeId", "date", "billNumber", "items"],
  )(value, field);
  if (!work.items.length || work.items.some((entry) => !entry.lines.length)) {
    fail("items");
  }
  // One database document holds at most 1 MiB.
  if (JSON.stringify(work).length > 700000) {
    throw new InvalidRecordError(
      "The drawings are too big. Save some rows as a second entry.",
    );
  }
  return work;
};

export const checkAdvance = object(
  { employeeId: checkId, date, amount },
  ["employeeId", "date", "amount"],
);
