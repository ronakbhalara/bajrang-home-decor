"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Edit3,
  Plus,
  Printer,
  Search,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/AccountDialogs";
import ExpenseReportPreview from "@/components/ExpenseReport";
import GujaratiInput from "@/components/GujaratiInput";
import { callApi } from "@/lib/api";
import {
  createExpenseReport,
  sumExpenses,
} from "@/lib/expense-report";
import { formatCurrency, formatDate, getToday, toAmount } from "@/lib/format";
import { deleteExpenseAccount, useExpenses } from "@/lib/use-expenses";

// Adds an expense to the account, or with `expense` changes it.
function ExpenseDialog({ accountId, expense, onClose, onSaved }) {
  const [date, setDate] = useState(expense?.date || getToday());
  const [note, setNote] = useState(expense?.note || "");
  const [amount, setAmount] = useState(expense?.amount || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const value = toAmount(amount);
    const error =
      (!date && "Date is required.") ||
      (!note.trim() && "Enter the description.") ||
      (value <= 0 && "Enter the amount.");
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      await callApi("saveExpense", {
        id: expense?.id,
        record: { accountId, date, amount: value, note: note.trim() },
      });
      toast.success("Kharcho saved.");
      onSaved();
    } catch (saveError) {
      toast.error(saveError?.message || "The entry could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={expense ? "Edit expense" : "Add expense"}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="dialog-grid">
        <div className="field is-full">
          <label htmlFor="expenseNote">Expense description</label>
          <GujaratiInput
            multiline
            id="expenseNote"
            value={note}
            onChange={setNote}
            maxLength={1000}
            rows={2}
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="expenseDate">Date</label>
          <input
            id="expenseDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="expenseAmount">Amount</label>
          <input
            id="expenseAmount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
      </div>
    </Dialog>
  );
}

// One person's ledger. Nothing of another person is shown or printed here.
export default function ExpenseAccountPage({ accountId }) {
  const router = useRouter();
  const { data, failed, reload } = useExpenses();
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  // The ids of the ticked entries.
  const [selected, setSelected] = useState(() => new Set());
  // The open form: { expense } with null for a new one, or null when closed.
  const [editing, setEditing] = useState(null);
  // The report in the print preview, or null.
  const [report, setReport] = useState(null);
  const [changing, setChanging] = useState(false);

  const account = data?.accounts.find(({ id }) => id === accountId);

  if (!account) {
    return (
      <div className="estimate-page">
        <Link href="/admin/kharcho" className="follow-back">
          <ArrowLeft size={18} />
          Back to accounts
        </Link>
        <section className="list-sheet">
          {data || failed ? (
            <div className="empty-state">
              <h2>{data ? "Account not found" : "The account could not be loaded"}</h2>
              <p>{data ? "Choose a person from the list." : "Reload the page to try again."}</p>
            </div>
          ) : (
            <div className="page-loading">
              <div className="spinner" role="status" aria-label="Loading" />
            </div>
          )}
        </section>
      </div>
    );
  }

  const { isClosed } = account;
  const own = data.expenses.filter((expense) => expense.accountId === account.id);
  const query = search.trim().toLowerCase();
  const shown = own
    .filter(
      ({ note = "", date, amount }) =>
        (!fromDate || date >= fromDate) &&
        (!toDate || date <= toDate) &&
        (!query ||
          [note, formatDate(date), String(amount)].some((value) =>
            value.toLowerCase().includes(query),
          )),
    )
    // The newest comes first.
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        (right.createdAt || 0) - (left.createdAt || 0),
    );
  // Only ticked entries that are on the screen are printed.
  const ticked = shown.filter(({ id }) => selected.has(id));
  const printed = ticked.length ? ticked : shown;

  const toggle = (id) =>
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const openReport = () =>
    setReport(
      createExpenseReport(printed, {
        person: account.name,
        from: fromDate,
        to: toDate,
        today: getToday(),
      }),
    );

  const handleDelete = async (expense) => {
    if (
      !window.confirm(
        `Delete the expense of ${formatCurrency(expense.amount)} dated ${formatDate(expense.date)}? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await callApi("deleteExpense", { id: expense.id });
      toast.success("Kharcho deleted.");
      reload();
    } catch (error) {
      toast.error(error?.message || "The entry could not be deleted.");
    }
  };

  const handleClose = async () => {
    const question = isClosed
      ? `Reopen the account of ${account.name}?`
      : `Close the account of ${account.name}? It moves to History; nothing is deleted.`;
    if (!window.confirm(question)) return;
    setChanging(true);
    try {
      await callApi("setExpenseAccountClosed", { id: account.id, isClosed: !isClosed });
      toast.success(isClosed ? "Account reopened." : "Account moved to History.");
      reload();
    } catch (error) {
      toast.error(error?.message || "The account could not be changed.");
    } finally {
      setChanging(false);
    }
  };

  const handleDeleteAccount = async () => {
    setChanging(true);
    if (await deleteExpenseAccount(account, own.length)) {
      router.replace("/admin/kharcho?view=history");
    } else {
      setChanging(false);
    }
  };

  if (report) {
    return (
      <div className="estimate-page">
        <ExpenseReportPreview report={report} onBack={() => setReport(null)} />
      </div>
    );
  }

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <Link
            href={isClosed ? "/admin/kharcho?view=history" : "/admin/kharcho"}
            className="follow-back"
          >
            <ArrowLeft size={18} />
            {isClosed ? "Back to History" : "Back to accounts"}
          </Link>
          <h1>{account.name}</h1>
          <span className={`expense-status${isClosed ? " is-closed" : ""}`}>
            {isClosed ? "Closed" : "Active"}
          </span>
        </div>
        <div className="report-actions">
          <button
            type="button"
            className="button secondary"
            onClick={handleClose}
            disabled={changing}
          >
            {isClosed ? <ArchiveRestore size={18} /> : <Archive size={18} />}
            {isClosed ? "Reopen account" : "Close account"}
          </button>
          {isClosed ? (
            <button
              type="button"
              className="button danger"
              onClick={handleDeleteAccount}
              disabled={changing}
            >
              <Trash2 size={18} />
              Delete account
            </button>
          ) : null}
          <button
            type="button"
            className="button secondary"
            onClick={openReport}
            disabled={!printed.length}
          >
            <Printer size={18} />
            {ticked.length ? `Print selected (${ticked.length})` : "Print report"}
          </button>
          {isClosed ? null : (
            <button
              type="button"
              className="button primary"
              onClick={() => setEditing({ expense: null })}
            >
              <Plus size={18} />
              Add expense
            </button>
          )}
        </div>
      </div>

      <dl className="expense-totals">
        <div className="is-main">
          <dt>Total expenses</dt>
          <dd>{formatCurrency(sumExpenses(own))}</dd>
        </div>
        <div>
          <dt>Expense entries</dt>
          <dd>{own.length}</dd>
        </div>
      </dl>

      <section className="list-sheet">
        <div className="list-filters follow-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by description, date or amount"
              aria-label="Search expenses"
            />
          </div>
          <div className="date-filter">
            <label htmlFor="expenseFrom">From</label>
            <input
              id="expenseFrom"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="date-filter">
            <label htmlFor="expenseTo">To</label>
            <input
              id="expenseTo"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
        </div>

        {shown.length ? (
          <>
            <div className="expense-summary">
              <label>
                <input
                  type="checkbox"
                  checked={ticked.length === shown.length}
                  onChange={(event) =>
                    setSelected(
                      new Set(event.target.checked ? shown.map(({ id }) => id) : []),
                    )
                  }
                />
                Select all
              </label>
              {shown.length !== own.length ? (
                <strong>
                  Shown: {formatCurrency(sumExpenses(shown))} ({shown.length})
                </strong>
              ) : null}
            </div>
            <div className="estimate-list-table-wrap">
              <table className="estimate-list-table expense-list">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Date</th>
                    <th className="list-total">Amount</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((expense) => (
                    <tr key={expense.id}>
                      <td className="list-customer">
                        <label className="expense-select">
                          <input
                            type="checkbox"
                            checked={selected.has(expense.id)}
                            onChange={() => toggle(expense.id)}
                          />
                          <strong>{expense.note || "-"}</strong>
                        </label>
                      </td>
                      <td className="list-date">{formatDate(expense.date)}</td>
                      <td className="list-total">{formatCurrency(expense.amount)}</td>
                      <td className="list-actions">
                        {isClosed ? null : (
                          <div className="table-actions">
                            <button
                              type="button"
                              onClick={() => setEditing({ expense })}
                              aria-label="Edit expense"
                              title="Edit"
                            >
                              <Edit3 size={17} />
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => handleDelete(expense)}
                              aria-label="Delete expense"
                              title="Delete"
                            >
                              <Trash2 size={17} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <h2>{own.length ? "No matching expenses" : "No expenses yet"}</h2>
            <p>
              {own.length
                ? "Change the search or the dates."
                : isClosed
                  ? "This account was closed without entries."
                  : "Press Add expense to make one."}
            </p>
          </div>
        )}
      </section>

      {editing && !isClosed ? (
        <ExpenseDialog
          accountId={account.id}
          expense={editing.expense}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
