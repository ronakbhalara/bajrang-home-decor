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
const paymentMode = oneOf("", "cash", "online");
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
  if (!payment.isDiscount && payment.mode !== "cash" && payment.mode !== "online") {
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
