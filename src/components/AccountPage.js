"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  Edit3,
  Eye,
  Plus,
  Printer,
  Search,
  Send,
  Share2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { PaymentDialog, PurchaseDialog } from "@/components/AccountDialogs";
import ActionMenu from "@/components/ActionMenu";
import AccountDocument from "@/components/AccountDocument";
import PaymentIcon from "@/components/PaymentIcon";
import { useWhatsApp } from "@/context/WhatsAppContext";
import {
  deletePayment,
  deletePurchase,
  loadAccountRecords,
} from "@/lib/account-store";
import {
  buildAccounts,
  getAccountOptions,
} from "@/lib/accounts";
import { formatCurrency, formatDate, getToday, toAmount } from "@/lib/format";
import { downloadAccountPdf, waitForImages } from "@/lib/pdf";
import { printAccount } from "@/lib/print";
import { shareAccountOnWhatsApp } from "@/lib/share";

const PATHS = {
  customer: "/admin/account",
  supplier: "/admin/account/purchase",
};

// What is printed for a line of the statement.
const getRowContent = (account, row) =>
  row.kind === "bill"
    ? {
        type: "purchase",
        party: row.party,
        number: row.billNumber,
        fileName: `Purchase-${row.billNumber}`,
        date: row.date,
        items: row.record.items || [],
        total: row.debit,
        note: row.record.note,
      }
    : {
        type: "receipt",
        side: account.side,
        party: account.party,
        number: row.receiptNumber,
        fileName: `Receipt-${row.receiptNumber}`,
        date: row.date,
        amount: row.credit,
        mode: row.mode,
        isDiscount: Boolean(row.isDiscount),
        billNumber: row.billNumber,
        note: row.note,
        previousBalance: row.previousBalance,
        balance: row.balance,
      };

const getStatementContent = (account) => ({
  ...account,
  type: "statement",
  fileName: `Statement-${account.party.phone || "customer"}`,
  date: getToday(),
});

const downloadContent = async (content) => {
  try {
    await downloadAccountPdf(content);
    toast.success("PDF downloaded successfully.");
  } catch (error) {
    toast.error(error?.message || "The PDF could not be generated.");
  }
};

const getBalanceHint = (side, balance) => {
  const isCustomer = side === "customer";
  if (!balance) return "Nothing left to pay";
  if (balance < 0) return isCustomer ? "Customer paid extra" : "You paid extra";
  return isCustomer ? "Still to receive" : "Still to pay";
};

// The full total, in cards of its own above the list it belongs to.
function Totals({ side, title, billed, paid, balance }) {
  return (
    <section className="account-totals" aria-label={title}>
      <h2>{title}</h2>
      <dl>
        <div>
          <dt>Total amount</dt>
          <dd>{formatCurrency(billed)}</dd>
        </div>
        <div className="is-credit">
          <dt>Credit</dt>
          <dd>{formatCurrency(paid)}</dd>
        </div>
        <div className={`is-balance${balance > 0 ? "" : " is-clear"}`}>
          <dt>{balance < 0 ? "Credit balance" : "Debit balance"}</dt>
          <dd>{formatCurrency(Math.abs(balance))}</dd>
          <dd className="account-totals-hint">{getBalanceHint(side, balance)}</dd>
        </div>
      </dl>
    </section>
  );
}

function AccountList({ side, accounts, search, onSearch }) {
  const query = search.trim().toLowerCase();
  const filtered = accounts.filter(
    ({ key, party }) =>
      !query ||
      party.name.toLowerCase().includes(query) ||
      party.address.toLowerCase().includes(query) ||
      (/^[\d\s+]*\d[\d\s+]*$/.test(query) &&
        key.includes(query.replace(/\D/g, ""))),
  );
  const sum = (field) =>
    toAmount(filtered.reduce((total, account) => total + account[field], 0));
  const noun = side === "customer" ? "customer" : "supplier";
  const countLabel = `${filtered.length} ${noun}${filtered.length === 1 ? "" : "s"}`;

  return (
    <>
      {filtered.length ? (
        <Totals
          side={side}
          title={
            query ? `Total of ${countLabel} found` : `Full total of ${countLabel}`
          }
          billed={sum("billed")}
          paid={sum("paid")}
          balance={sum("balance")}
        />
      ) : null}
      <section className="list-sheet">
        <div className="list-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder={`Search by name, mobile no. or ${side === "customer" ? "address" : "shop name"}`}
              aria-label={`Search ${noun}s`}
            />
          </div>
        </div>
        {filtered.length ? (
          <table className="account-table">
            <thead>
              <tr>
                <th>{side === "customer" ? "Customer" : "Supplier"}</th>
                <th>Last entry</th>
                <th className="is-amount">Amount</th>
                <th className="is-amount">Credit</th>
                <th className="is-amount">Debit</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((account) => (
                <tr key={account.key}>
                  <td className="is-main list-customer">
                    <Link
                      href={`${PATHS[side]}?party=${encodeURIComponent(account.key)}`}
                    >
                      {account.party.name || "No name"}
                    </Link>
                    <span>{account.party.phone || "No mobile no."}</span>
                    <span>{account.party.address}</span>
                  </td>
                  <td data-label="Last entry">
                    {formatDate(account.lastDate)}
                  </td>
                  <td className="is-amount" data-label="Amount">
                    {formatCurrency(account.billed)}
                  </td>
                  <td className="is-amount" data-label="Credit">
                    {formatCurrency(account.paid)}
                  </td>
                  <td className="is-amount is-balance" data-label="Debit">
                    {formatCurrency(account.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty-state">
            <h2>
              {accounts.length ? `No matching ${noun}s` : `No ${noun}s yet`}
            </h2>
            <p>
              {accounts.length
                ? "Change the search."
                : side === "customer"
                  ? "Save a final bill and the customer will show up here."
                  : "Add a purchase and the supplier will show up here."}
            </p>
          </div>
        )}
      </section>
    </>
  );
}

function AccountStatement({ account, onPrint, onEdit, onDelete }) {
  const isCustomer = account.side === "customer";
  const whatsApp = useWhatsApp();

  const renderRow = (row) => {
    const isBill = row.kind === "bill";
    const isPurchase = isBill && !isCustomer;
    const canPrint = row.credit > 0 || isPurchase;
    const canEdit = row.kind === "payment" || isPurchase;
    const noun = isPurchase ? "purchase" : row.label.toLowerCase();

    return (
      <tr key={row.id}>
        <td data-label="Date">{formatDate(row.date)}</td>
        <td className="account-bill-number" data-label="Bill no.">
          {row.billNumber || row.label}
          {row.note ? <span>{row.note}</span> : null}
        </td>
        <td className="is-amount" data-label="Amount">
          {row.debit ? formatCurrency(row.debit) : "—"}
        </td>
        <td className="is-amount" data-label="Credit">
          {row.credit ? (
            <div className="account-credit">
              {row.isDiscount ? (
                <span className="account-discount-tag">Discount</span>
              ) : (
                <PaymentIcon mode={row.mode} height={18} />
              )}
              {formatCurrency(row.credit)}
            </div>
          ) : (
            "—"
          )}
        </td>
        <td className="is-amount is-balance" data-label="Debit">
          {formatCurrency(row.balance)}
        </td>
        <td className="is-actions">
          <div className="table-actions">
            {isCustomer && isBill ? (
              <Link
                href={`/admin/estimate?id=${row.id}&view=1`}
                aria-label="View final bill"
                title="View final bill"
              >
                <Eye size={17} />
              </Link>
            ) : null}
            {canPrint && whatsApp.connected ? (
              <button
                type="button"
                className="whatsapp-send"
                onClick={() => whatsApp.sendAccount(getRowContent(account, row))}
                disabled={whatsApp.sending}
                aria-label={`Send ${noun} on WhatsApp`}
                title={`Send ${noun} on WhatsApp`}
              >
                <Send size={18} />
              </button>
            ) : null}
            <ActionMenu
              label={`More actions for ${noun} of ${formatDate(row.date)}`}
              items={[
                canPrint && {
                  icon: Printer,
                  label: `Print ${noun}`,
                  onClick: () => onPrint(getRowContent(account, row)),
                },
                canPrint && {
                  icon: Download,
                  label: "Download PDF",
                  onClick: () => downloadContent(getRowContent(account, row)),
                },
                canPrint && {
                  icon: Share2,
                  label: "Share on WhatsApp",
                  onClick: () =>
                    shareAccountOnWhatsApp(getRowContent(account, row)),
                },
                canEdit && {
                  icon: Edit3,
                  label: `Edit ${noun}`,
                  onClick: () => onEdit(row),
                },
                canEdit && {
                  icon: Trash2,
                  label: `Delete ${noun}`,
                  danger: true,
                  onClick: () => onDelete(row),
                },
              ]}
            />
          </div>
        </td>
      </tr>
    );
  };

  return (
    <>
      <Totals
        side={account.side}
        title="Full total of this account"
        billed={account.billed}
        paid={account.paid}
        balance={account.balance}
      />
      <section className="list-sheet">
        <table className="account-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Bill no.</th>
              <th className="is-amount">Amount</th>
              <th className="is-amount">Credit</th>
              <th className="is-amount">Debit</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>{account.rows.map(renderRow)}</tbody>
        </table>
      </section>
    </>
  );
}

// The accounts of one side, or with `accountKey` the statement of one of them.
export default function AccountPage({ side, accountKey }) {
  const isCustomer = side === "customer";
  const whatsApp = useWhatsApp();
  const [records, setRecords] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  // { type: "payment" | "purchase", record }
  const [dialog, setDialog] = useState(null);
  const [printContent, setPrintContent] = useState(null);
  const printRef = useRef(null);
  const requestRef = useRef(0);

  const load = useCallback(() => {
    requestRef.current += 1;
    const request = requestRef.current;
    return loadAccountRecords(side)
      .then((data) => {
        // An older, slower request must not replace newer records.
        if (request !== requestRef.current) return;
        setRecords(data);
        setError("");
      })
      .catch((loadError) => {
        if (request !== requestRef.current) return;
        setError(loadError?.message || "Please try again.");
        toast.error("The accounts could not be loaded.");
      });
  }, [side]);

  useEffect(() => {
    load();
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  const handlePrint = (nextContent) =>
    printAccount(nextContent, () => setPrintContent(nextContent));

  useEffect(() => {
    if (!printContent) return;
    let active = true;
    const clear = () => setPrintContent(null);
    window.addEventListener("afterprint", clear);
    waitForImages(printRef.current).then(() => {
      if (active) window.print();
    });
    return () => {
      active = false;
      window.removeEventListener("afterprint", clear);
    };
  }, [printContent]);

  const accounts = useMemo(
    () => (records ? buildAccounts(side, records) : []),
    [records, side],
  );
  const options = useMemo(() => getAccountOptions(accounts), [accounts]);
  const account = accountKey
    ? accounts.find(({ key }) => key === accountKey)
    : null;
  // Entries belong to a mobile number, so an account without one has none.
  const canAdd = accountKey ? Boolean(account?.party.phone) : Boolean(records);

  const handleSaved = () => {
    setDialog(null);
    load();
  };

  const handleDelete = async (row) => {
    const isBill = row.kind === "bill";
    const name = isBill
      ? `purchase ${row.billNumber}`
      : row.label.toLowerCase();
    if (
      !window.confirm(
        `Delete ${name} of ${formatCurrency(row.debit || row.credit)}? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await (isBill ? deletePurchase(row.id) : deletePayment(side, row.id));
      toast.success("Deleted.");
      await load();
    } catch (deleteError) {
      toast.error(deleteError?.message || "The entry could not be deleted.");
    }
  };

  let content;
  if (!records && error) {
    content = (
      <div className="empty-state">
        <h2>Unable to open accounts</h2>
        <p>{error}</p>
        <button type="button" className="button secondary" onClick={load}>
          Try again
        </button>
      </div>
    );
  } else if (!records) {
    content = (
      <div className="page-loading">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  } else if (account) {
    content = (
      <AccountStatement
        account={account}
        onPrint={handlePrint}
        onEdit={({ kind, record }) =>
          setDialog({ type: kind === "bill" ? "purchase" : kind, record })
        }
        onDelete={handleDelete}
      />
    );
  } else if (accountKey) {
    content = (
      <div className="empty-state">
        <h2>No entries in this account</h2>
        <p>The mobile number may have changed. Look in the list.</p>
      </div>
    );
  } else {
    content = (
      <AccountList
        side={side}
        accounts={accounts}
        search={search}
        onSearch={setSearch}
      />
    );
  }

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          {accountKey ? (
            <Link className="account-back" href={PATHS[side]}>
              <ArrowLeft size={18} />
              {isCustomer ? "All customers" : "All suppliers"}
            </Link>
          ) : null}
          <h1>{account ? account.party.name || "No name" : "Account"}</h1>
          {account ? (
            <p className="account-contact">
              {[account.party.phone, account.party.address]
                .filter(Boolean)
                .join(", ")}
            </p>
          ) : null}
        </div>
        <div className="heading-actions">
          {account ? (
            <>
              <button
                type="button"
                className="button secondary"
                onClick={() => downloadContent(getStatementContent(account))}
              >
                <Download size={18} />
                Statement PDF
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() => handlePrint(getStatementContent(account))}
              >
                <Printer size={18} />
                Print
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={() =>
                  shareAccountOnWhatsApp(getStatementContent(account))
                }
              >
                <Share2 size={18} />
                WhatsApp
              </button>
              {whatsApp.connected ? (
                <button
                  type="button"
                  className="button whatsapp-button"
                  onClick={() =>
                    whatsApp.sendAccount(getStatementContent(account))
                  }
                  disabled={whatsApp.sending}
                >
                  <Send size={18} />
                  Send on WhatsApp
                </button>
              ) : null}
            </>
          ) : null}
          {canAdd && !isCustomer ? (
            <button
              type="button"
              className={`button ${account ? "secondary" : "primary"}`}
              onClick={() => setDialog({ type: "purchase" })}
            >
              <Plus size={18} />
              New purchase
            </button>
          ) : null}
          {canAdd && account ? (
            <button
              type="button"
              className="button primary"
              onClick={() => setDialog({ type: "payment" })}
            >
              <Plus size={18} />
              Add payment
            </button>
          ) : null}
        </div>
      </div>

      <nav className="account-tabs" aria-label="Accounts">
        {[
          ["customer", "Customer"],
          ["supplier", "Purchase"],
        ].map(([value, label]) => (
          <Link
            key={value}
            href={PATHS[value]}
            aria-current={value === side ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      {account && !account.party.phone ? (
        <p className="account-warning">
          Add the mobile number to this customer&apos;s final bill to enter
          payments.
        </p>
      ) : null}

      {content}

      {dialog?.type === "purchase" ? (
        <PurchaseDialog
          account={account}
          record={dialog.record}
          options={options}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
        />
      ) : dialog && account ? (
        <PaymentDialog
          side={side}
          account={account}
          record={dialog.record}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
        />
      ) : null}

      <div className="print-only" ref={printRef}>
        {printContent ? <AccountDocument content={printContent} /> : null}
      </div>
    </div>
  );
}
