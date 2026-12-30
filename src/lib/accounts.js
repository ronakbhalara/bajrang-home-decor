import { toAmount } from "@/lib/format";
import { toWhatsAppNumber } from "@/lib/phone";

// "customer" accounts come from the final bills, "supplier" accounts from the
// purchases. The debit balance is what the customer owes the shop, or the shop the supplier.
export const PAYMENT_MODES = [
  { value: "cash", label: "Cash", icon: "/cash.svg" },
  { value: "online", label: "Google Pay", icon: "/google-pay.svg" },
  { value: "cheque", label: "Cheque", icon: "/cheque.svg" },
];

export const getPaymentMode = (mode) =>
  PAYMENT_MODES.find(({ value }) => value === mode) || null;

// The same number gives the same key, however it was typed.
export const getPhoneKey = (phone) =>
  toWhatsAppNumber(phone) || String(phone || "").replace(/\D/g, "");

// Bills without a mobile number are still listed, by name.
const getPartyKey = ({ name, phone }) =>
  getPhoneKey(phone) || `name:${String(name || "").trim().toLowerCase()}`;

const ENTRY_ORDER = { bill: 0, advance: 1, payment: 2 };

const compareEntries = (a, b) =>
  (a.date || "").localeCompare(b.date || "") ||
  ENTRY_ORDER[a.kind] - ENTRY_ORDER[b.kind] ||
  (a.record.createdAt || 0) - (b.record.createdAt || 0);

const getBillEntries = (bill) => {
  const party = {
    name: bill.customerName || "",
    phone: bill.customerPhone || "",
    address: bill.address || "",
  };
  const shared = { party, date: bill.date, billNumber: bill.estimateNumber };
  const advance = toAmount(bill.advanceAmount);
  return [
    {
      ...shared,
      id: bill.id,
      kind: "bill",
      label: "Final bill",
      debit: toAmount(toAmount(bill.grandTotal) - toAmount(bill.discount)),
      credit: 0,
      record: bill,
    },
    ...(advance
      ? [
          {
            ...shared,
            id: `${bill.id}-advance`,
            kind: "advance",
            label: "Advance",
            debit: 0,
            credit: advance,
            mode: bill.advanceMode || "",
            receiptNumber: `ADV-${bill.estimateNumber}`,
            record: bill,
          },
        ]
      : []),
  ];
};

export const getPurchaseNumber = (purchase) => `P-${purchase.seriesNumber}`;

const getPurchaseEntries = (purchase) => {
  const billNumber = getPurchaseNumber(purchase);
  const party = {
    name: purchase.name || "",
    phone: purchase.phone || "",
    address: purchase.address || "",
  };
  const shared = { party, date: purchase.date };
  const paid = toAmount(purchase.paidAmount);
  return [
    {
      ...shared,
      billNumber,
      id: purchase.id,
      kind: "bill",
      label: "Purchase",
      debit: toAmount(purchase.total),
      credit: 0,
      record: purchase,
    },
    ...(paid
      ? [
          {
            ...shared,
            id: `${purchase.id}-advance`,
            kind: "advance",
            label: "Paid with purchase",
            debit: 0,
            credit: paid,
            mode: purchase.paidMode || "",
            receiptNumber: `ADV-${billNumber}`,
            record: purchase,
          },
        ]
      : []),
  ];
};

const getPaymentEntry = (side, payment, billNumbers) => ({
  id: payment.id,
  kind: "payment",
  label: payment.isDiscount ? "Discount" : "Payment",
  party: {
    name: payment.name || "",
    phone: payment.phone || "",
    address: payment.address || "",
  },
  date: payment.date,
  // Money paid to a supplier is for the whole account, not for one purchase.
  // The number on a customer's bill may have been changed since the payment.
  billNumber:
    side === "customer"
      ? billNumbers.get(payment.billId) || payment.billNumber || ""
      : "",
  debit: 0,
  credit: toAmount(payment.amount),
  mode: payment.isDiscount ? "" : payment.mode,
  isDiscount: Boolean(payment.isDiscount),
  note: payment.note || "",
  // A receipt for the customer, a voucher for the supplier.
  receiptNumber: `${side === "customer" ? "R" : "V"}-${payment.seriesNumber}`,
  record: payment,
});

/**
 * Groups the records of one side into an account per mobile number. Payments
 * reduce the whole balance; their bill number is only shown.
 */
export function buildAccounts(side, { bills, payments }) {
  const billEntries =
    side === "customer"
      ? bills.filter((bill) => bill.isFinalBill).flatMap(getBillEntries)
      : bills.flatMap(getPurchaseEntries);
  const billNumbers = new Map(
    billEntries
      .filter(({ kind }) => kind === "bill")
      .map(({ id, billNumber }) => [id, billNumber]),
  );
  const entries = [
    ...billEntries,
    ...payments.map((payment) => getPaymentEntry(side, payment, billNumbers)),
  ];

  const groups = new Map();
  entries.forEach((entry) => {
    const key = getPartyKey(entry.party);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  });

  return [...groups]
    .map(([key, group]) => {
      const party = { name: "", phone: "", address: "" };
      let billed = 0;
      let paid = 0;
      const rows = group.sort(compareEntries).map((entry) => {
        // The latest bill has the right details. Those of a payment are a copy,
        // used only when there is no bill.
        Object.keys(party).forEach((field) => {
          party[field] =
            entry.kind === "payment"
              ? party[field] || entry.party[field]
              : entry.party[field] || party[field];
        });
        const previousBalance = toAmount(billed - paid);
        billed = toAmount(billed + entry.debit);
        paid = toAmount(paid + entry.credit);
        return {
          ...entry,
          previousBalance,
          balance: toAmount(billed - paid),
        };
      });
      return {
        key,
        side,
        party,
        rows,
        billCount: rows.filter(({ kind }) => kind === "bill").length,
        billed,
        paid,
        balance: toAmount(billed - paid),
        lastDate: rows.reduce(
          (latest, { date }) => (date > latest ? date : latest),
          "",
        ),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

// People who already have a bill, for the suggestions under a mobile number.
export function getCustomerOptions(estimates) {
  const options = new Map();
  // The list starts with the newest bill, so its details are used.
  estimates.forEach(({ customerName, customerPhone, address }) => {
    const key = getPhoneKey(customerPhone);
    if (key && !options.has(key)) {
      options.set(key, {
        key,
        name: customerName || "",
        phone: customerPhone,
        address: address || "",
      });
    }
  });
  return [...options.values()];
}

export const getAccountOptions = (accounts) =>
  accounts
    .filter(({ party }) => party.phone)
    .map(({ key, party, balance }) => ({ key, ...party, balance }));

export const matchPhoneOptions = (options, typed) => {
  const digits = String(typed).replace(/^\s*(\+\s*91|0)/, "").replace(/\D/g, "");
  if (digits.length < 3) return [];
  return options
    .filter(
      ({ key }) =>
        key.startsWith(`91${digits}`) || key.startsWith(digits),
    )
    .slice(0, 8);
};
