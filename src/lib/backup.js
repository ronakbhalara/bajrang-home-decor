import { buildAccounts, getPaymentMode, getPurchaseNumber } from "@/lib/accounts";
import { callApi } from "@/lib/api";
import { expandBill, expandPurchase } from "@/lib/compact";
import {
  calculatePayable,
  formatDate,
  getBillSummary,
  groupItems,
  isHeading,
  toAmount,
} from "@/lib/format";
import { getLines } from "@/lib/employees";
import { groupPhotos, splitPhotoGroups } from "@/lib/photo-groups";
import { createXlsx } from "@/lib/xlsx";

export const BACKUP_FOLDER = "bajrang backup";

const two = (number) => String(number).padStart(2, "0");

const getDateAndTime = (date, separator) => {
  const day = [two(date.getDate()), two(date.getMonth() + 1), date.getFullYear()];
  const time = [
    two(date.getHours() % 12 || 12),
    two(date.getMinutes()),
    two(date.getSeconds()),
  ];
  return `${day.join("-")} ${time.join(separator)} ${date.getHours() < 12 ? "AM" : "PM"}`;
};

const sum = (records, getValue) =>
  toAmount(records.reduce((total, record) => total + (getValue(record) || 0), 0));

const getModeLabel = (mode) => getPaymentMode(mode)?.label || "";

const byDate = (a, b) =>
  (a.date || "").localeCompare(b.date || "") ||
  (a.createdAt || 0) - (b.createdAt || 0);

/**
 * A table for the Excel file. A column is [title, type, width, getValue], and
 * with "total" after that its sum is shown below the table.
 */
const createTable = (name, records, columns) => ({
  name,
  widths: columns.map(([, , width]) => width),
  columns: columns.map(([title, type]) => ({ title, type })),
  rows: records.map((record) =>
    columns.map(([, , , getValue]) => getValue(record)),
  ),
  totals: columns.map(([, , , getValue, total], index) =>
    total ? sum(records, getValue) : index ? "" : "TOTAL",
  ),
});

const BILL_COLUMNS = [
  ["Bill no.", "text", 12, (bill) => bill.estimateNumber],
  ["Date", "date", 14, (bill) => bill.date],
  ["Customer", "text", 28, (bill) => bill.customerName],
];
const CONTACT_COLUMNS = [
  ["Mobile no.", "text", 18, (bill) => bill.customerPhone],
  ["Address", "text", 46, (bill) => bill.address],
  [
    "Items",
    "count",
    10,
    (bill) => bill.items.filter((item) => !isHeading(item)).length,
    "total",
  ],
];
const PURCHASE_COLUMNS = [
  ["Purchase no.", "text", 14, (purchase) => getPurchaseNumber(purchase)],
  ["Date", "date", 14, (purchase) => purchase.date],
  ["Supplier", "text", 28, (purchase) => purchase.name],
];

// One table per bill or account, with its name above it, as it is opened in the
// software. `getTable` gives the title, rows and totals of one record.
const createGroupedSheet = (name, columns, records, getTable) => {
  const table = {
    columns: columns.map(([title, type]) => ({ title, type })),
  };
  return {
    name,
    widths: columns.map(([, , width]) => width),
    sections: records.length
      ? records.map((record) => ({ ...table, ...getTable(record) }))
      : [{ ...table, rows: [] }],
  };
};

// The same columns for a list of { [key]: record, ... }.
const ofRecord = (key, columns) =>
  columns.map(([title, type, width, getValue]) => [
    title,
    type,
    width,
    (row) => getValue(row[key]),
  ]);

const joinDetails = (...details) => details.filter(Boolean).join("  |  ");

const ITEM_COLUMNS = [
  ["No.", "count", 8],
  ["Group", "text", 22],
  ["Description", "text", 48],
  ["Qty / Unit", "quantity", 14],
  ["Rate", "amount", 16],
  ["Amount", "amount", 18],
];

const getItemRows = (items) =>
  groupItems(items).flatMap(({ heading, items: groupedItems, firstNumber }) =>
    groupedItems.map((item, index) => [
      firstNumber + index,
      heading?.description || "",
      item.description,
      item.quantity,
      item.rate,
      item.amount,
    ]),
  );

const createBillItemsSheet = (name, bills) =>
  createGroupedSheet(name, ITEM_COLUMNS, bills, (bill) => ({
    title: joinDetails(
      `Bill no. ${bill.estimateNumber}`,
      bill.customerName,
      bill.customerPhone,
      formatDate(bill.date),
      bill.address,
    ),
    rows: [
      ...getItemRows(bill.items),
      // Sub total, advance and discount, as at the foot of the bill.
      ...getBillSummary(bill).map(({ label, amount }) => [
        "", "", label, "", "", amount,
      ]),
    ],
    totals: ["TOTAL", "", "", "", "", calculatePayable(bill)],
  }));

const createPurchaseItemsSheet = (purchases) =>
  createGroupedSheet("Purchase items", ITEM_COLUMNS, purchases, (purchase) => ({
    title: joinDetails(
      getPurchaseNumber(purchase),
      purchase.name,
      purchase.phone,
      formatDate(purchase.date),
      purchase.address,
    ),
    rows: getItemRows(purchase.items),
    totals: ["TOTAL", "", "", "", "", purchase.total],
  }));

const createStatementSheet = (name, accounts) =>
  createGroupedSheet(
    name,
    [
      ["Date", "date", 14],
      ["Entry", "text", 20],
      ["Bill / Receipt no.", "text", 20],
      ["Paid by", "text", 14],
      ["Note", "text", 36],
      ["Amount", "amount", 18],
      ["Credit", "amount", 18],
      ["Balance", "amount", 18],
    ],
    accounts,
    ({ party, rows, billed, paid, balance }) => ({
      title: joinDetails(party.name || "No name", party.phone, party.address),
      rows: rows.map((row) => [
        row.date,
        row.label,
        row.kind === "bill" ? row.billNumber : row.receiptNumber,
        getModeLabel(row.mode),
        row.note || "",
        row.debit || "",
        row.credit || "",
        row.balance,
      ]),
      totals: ["TOTAL", "", "", "", "", billed, paid, balance],
    }),
  );

const createFollowUpTable = (name, followUps) =>
  createTable(name, followUps, [
    ["Customer", "text", 28, ({ customerName }) => customerName],
    ["Mobile no.", "text", 18, ({ customerPhone }) => customerPhone],
    ["Date", "date", 14, ({ date }) => date],
    ["Follow Up date", "date", 18, ({ followUpDate }) => followUpDate],
    ["Address", "text", 46, ({ address }) => address],
    [
      "Products",
      "text",
      60,
      ({ products }) =>
        products.map((product, index) => `${index + 1}. ${product}`).join(", "),
    ],
    ["Total products", "count", 16, ({ products }) => products.length, "total"],
    // The drawing itself is in the JSON file.
    ["Sketch", "text", 10, ({ sketch }) => (sketch.length ? "Yes" : "")],
  ]);

const createAccountsTable = (name, partyLabel, addressLabel, accounts) =>
  createTable(name, accounts, [
    [partyLabel, "text", 28, ({ party }) => party.name],
    ["Mobile no.", "text", 18, ({ party }) => party.phone],
    [addressLabel, "text", 40, ({ party }) => party.address],
    ["Last entry", "date", 14, ({ lastDate }) => lastDate],
    ["Bills", "count", 10, ({ billCount }) => billCount, "total"],
    ["Total amount", "amount", 18, ({ billed }) => billed, "total"],
    ["Credit", "amount", 18, ({ paid }) => paid, "total"],
    ["Debit balance", "amount", 18, ({ balance }) => balance, "total"],
  ]);

const createPaymentsTable = (name, side, payments) => {
  const isCustomer = side === "customer";
  return createTable(name, payments, [
    [
      isCustomer ? "Receipt no." : "Voucher no.",
      "text",
      14,
      ({ seriesNumber }) => `${isCustomer ? "R" : "V"}-${seriesNumber}`,
    ],
    ["Date", "date", 14, ({ date }) => date],
    [isCustomer ? "Customer" : "Supplier", "text", 28, (payment) => payment.name],
    ["Mobile no.", "text", 18, ({ phone }) => phone],
    // Money paid to a supplier is for the whole account, not for one purchase.
    ...(isCustomer
      ? [["Bill no.", "text", 14, ({ billNumber }) => billNumber]]
      : []),
    ["Paid by", "text", 14, ({ mode, isDiscount }) => isDiscount ? "Discount" : getModeLabel(mode)],
    ["Note", "text", 40, ({ note }) => note],
    ["Amount", "amount", 18, ({ amount }) => amount, "total"],
  ]);
};

function getSheets(data, date) {
  const bills = data.estimates.map(expandBill).sort(byDate);
  const purchases = data.purchases.map(expandPurchase).sort(byDate);
  const customerPayments = [...data.customerPayments].sort(byDate);
  const supplierPayments = [...data.supplierPayments].sort(byDate);
  const estimates = bills.filter(({ isFinalBill }) => !isFinalBill);
  const finalBills = bills.filter(({ isFinalBill }) => isFinalBill);
  const customers = buildAccounts("customer", {
    bills,
    payments: customerPayments,
  });
  const suppliers = buildAccounts("supplier", {
    bills: purchases,
    payments: supplierPayments,
  });
  const photos = bills.flatMap((bill) => {
    const { photoGroups, images } = splitPhotoGroups(bill);
    return groupPhotos(photoGroups, images).map(({ note, images: [image] }) => ({
      bill,
      note,
      url: image?.imageUrl || "",
    }));
  });

  const followUps = [...data.followUps].sort((a, b) =>
    a.followUpDate.localeCompare(b.followUpDate),
  );
  const shopFollowUps = followUps.filter(({ type }) => type === "shop");
  const onlineFollowUps = followUps.filter(({ type }) => type === "online");

  const expenses = [...data.expenses].sort(byDate);

  // In the order of the menu of the software.
  const tables = [
    createTable("Estimates", estimates, [
      ...BILL_COLUMNS,
      ...CONTACT_COLUMNS,
      ["Total", "amount", 18, calculatePayable, "total"],
    ]),
    createBillItemsSheet("Estimate items", estimates),
    createTable("Final bills", finalBills, [
      ...BILL_COLUMNS,
      ...CONTACT_COLUMNS,
      ["Sub total", "amount", 18, ({ grandTotal }) => grandTotal, "total"],
      ["Discount", "amount", 16, ({ discount }) => discount || 0, "total"],
      ["Advance", "amount", 16, (bill) => bill.advanceAmount || 0, "total"],
      ["Advance by", "text", 14, ({ advanceMode }) => getModeLabel(advanceMode)],
      ["Total", "amount", 18, calculatePayable, "total"],
    ]),
    createBillItemsSheet("Final bill items", finalBills),
    {
      ...createTable("Photos and notes", photos, [
        ...ofRecord("bill", BILL_COLUMNS),
        ["Note", "text", 60, ({ note }) => note],
        ["Photo", "link", 90, ({ url }) => url],
      ]),
      totals: null,
    },
    createAccountsTable("Customer accounts", "Customer", "Address", customers),
    createStatementSheet("Customer statement", customers),
    createPaymentsTable("Customer payments", "customer", customerPayments),
    createTable("Purchases", purchases, [
      ...PURCHASE_COLUMNS,
      ["Mobile no.", "text", 18, ({ phone }) => phone],
      ["Shop name", "text", 36, ({ address }) => address],
      ["Items", "count", 10, ({ items }) => items.length, "total"],
      ["Total", "amount", 18, ({ total }) => total, "total"],
      ["Paid now", "amount", 16, ({ paidAmount }) => paidAmount || 0, "total"],
      ["Paid by", "text", 14, ({ paidMode }) => getModeLabel(paidMode)],
      ["Note", "text", 34, ({ note }) => note],
    ]),
    createPurchaseItemsSheet(purchases),
    createAccountsTable("Supplier accounts", "Supplier", "Shop name", suppliers),
    createStatementSheet("Supplier statement", suppliers),
    createPaymentsTable("Supplier payments", "supplier", supplierPayments),
    createFollowUpTable("Follow up Shop", shopFollowUps),
    createFollowUpTable("Follow up Online", onlineFollowUps),
    createTable("Kharcho", expenses, [
      ["Date", "date", 14, ({ date }) => date],
      ["Name", "text", 36, ({ name }) => name],
      ["Description", "text", 60, ({ note }) => note],
      ["Amount", "amount", 18, ({ amount }) => amount, "total"],
    ]),
  ];

  const names = new Map(data.employees.map(({ id, name }) => [id, name]));
  const employeeWork = [...data.employeeWork].sort(byDate);
  const employeeAdvances = [...data.employeeAdvances].sort(byDate);
  tables.push(
    createTable(
      "Employee work",
      employeeWork.flatMap((entry) =>
        entry.items.flatMap((item, index) =>
          getLines(item).map((line) => ({ entry, item, line, row: index + 1 })),
        ),
      ),
      [
        ["Date", "date", 14, ({ entry }) => entry.date],
        ["Employee", "text", 30, ({ entry }) => names.get(entry.employeeId) || ""],
        ["Bill no.", "text", 12, ({ entry }) => entry.billNumber],
        ["Row", "count", 8, ({ row }) => row],
        ["Description", "text", 50, ({ item }) => item.description],
        ["Qty / Unit", "quantity", 14, ({ line }) => line.quantity],
        ["Rate", "amount", 16, ({ line }) => line.rate],
        ["Amount", "amount", 18, ({ line }) => line.amount, "total"],
        // The drawing itself is in the JSON file.
        ["Drawing", "text", 10, ({ item }) => (item.sketch.length ? "Yes" : "")],
      ],
    ),
    createTable("Upad", employeeAdvances, [
      ["Date", "date", 14, ({ date }) => date],
      ["Employee", "text", 36, ({ employeeId }) => names.get(employeeId) || ""],
      ["Amount", "amount", 18, ({ amount }) => amount, "total"],
    ]),
  );

  const takenAt = `Backup of ${getDateAndTime(date, ":")}`;
  const summary = {
    name: "Summary",
    title: "BAJARANG HOME DECORE - FULL BACKUP",
    subtitle: takenAt,
    widths: [30, 14, 20, 20, 20],
    sections: [
      {
        title: "What is in this backup",
        columns: [
          { title: "Section", type: "text" },
          { title: "Records", type: "count" },
          { title: "Total amount", type: "amount" },
        ],
        rows: [
          ["Estimates", estimates, calculatePayable],
          ["Final bills", finalBills, calculatePayable],
          ["Purchases", purchases, ({ total }) => total],
          ["Customer payments", customerPayments, ({ amount }) => amount],
          ["Supplier payments", supplierPayments, ({ amount }) => amount],
          ["Follow up Shop", shopFollowUps, null],
          ["Follow up Online", onlineFollowUps, null],
          ["Kharcho", expenses, ({ amount }) => amount],
          ["Employee work", employeeWork, ({ total }) => total],
          ["Upad", employeeAdvances, ({ amount }) => amount],
          ["Photos", photos.filter(({ url }) => url), null],
        ].map(([label, records, getValue]) => [
          label,
          records.length,
          getValue ? sum(records, getValue) : "",
        ]),
      },
      {
        title: "Accounts",
        columns: [
          { title: "Side", type: "text" },
          { title: "Accounts", type: "count" },
          { title: "Total amount", type: "amount" },
          { title: "Credit", type: "amount" },
          { title: "Debit balance", type: "amount" },
        ],
        rows: [
          ["Customers (to receive)", customers],
          ["Suppliers (to pay)", suppliers],
        ].map(([label, accounts]) => [
          label,
          accounts.length,
          sum(accounts, ({ billed }) => billed),
          sum(accounts, ({ paid }) => paid),
          sum(accounts, ({ balance }) => balance),
        ]),
      },
    ],
  };

  return [
    summary,
    ...tables.map(({ name, widths, sections, ...table }) => ({
      name,
      title: name.toUpperCase(),
      subtitle: takenAt,
      widths,
      sections: sections || [table],
    })),
  ];
}

/**
 * Reads everything from the database and makes the two files of a backup. The
 * JSON has the records exactly as they are stored; the Excel file is to read.
 */
export async function createBackup() {
  const [estimates, purchases, customerPayments, supplierPayments, followUps, kharcho, staff] =
    await Promise.all([
      callApi("listBills"),
      callApi("listPurchases"),
      callApi("listPayments", { side: "customer" }),
      callApi("listPayments", { side: "supplier" }),
      callApi("listFollowUps"),
      callApi("loadExpenses"),
      callApi("loadEmployees"),
    ]);
  const data = {
    estimates,
    purchases,
    customerPayments,
    supplierPayments,
    followUps,
    expenses: kharcho.expenses,
    expenseAccounts: kharcho.accounts,
    employees: staff.employees,
    employeeWork: staff.work,
    employeeAdvances: staff.advances,
  };
  const date = new Date();
  const json = JSON.stringify(
    {
      app: "bajrang-home-decor",
      version: 1,
      createdAt: date.toISOString(),
      counts: Object.fromEntries(
        Object.entries(data).map(([name, records]) => [name, records.length]),
      ),
      data,
    },
    null,
    2,
  );

  return {
    // A folder name cannot have a colon.
    folder: getDateAndTime(date, "-"),
    files: [
      {
        name: "bajrang-backup.json",
        type: "application/json",
        content: new TextEncoder().encode(json),
      },
      {
        name: "bajrang-backup.xlsx",
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        content: createXlsx(getSheets(data, date)),
      },
    ],
  };
}

// For browsers that cannot write to a folder: the files one by one, with the
// date and time in their names.
export const getBackupDownloads = ({ folder, files }) =>
  files.map(({ name, type, content }) => ({
    name: `${BACKUP_FOLDER} ${folder}${name.slice(name.lastIndexOf("."))}`,
    blob: new Blob([content], { type }),
  }));
