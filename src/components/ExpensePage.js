"use client";

import { useEffect, useState } from "react";
import { Edit3, Plus, Search, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/AccountDialogs";
import GujaratiInput from "@/components/GujaratiInput";
import { callApi } from "@/lib/api";
import { formatCurrency, formatDate, getToday, toAmount } from "@/lib/format";

// Adds an expense, or with `expense` changes it.
function ExpenseDialog({ expense, onClose, onSaved }) {
  const [name, setName] = useState(expense?.name || "");
  const [date, setDate] = useState(expense?.date || getToday());
  const [amount, setAmount] = useState(expense?.amount || "");
  const [note, setNote] = useState(expense?.note || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const value = toAmount(amount);
    const error =
      (!name.trim() && "Enter the name.") ||
      (!date && "Date is required.") ||
      (value <= 0 && "Enter the amount.");
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      await callApi("saveExpense", {
        id: expense?.id,
        record: { name: name.trim(), date, amount: value, note: note.trim() },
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
      title={expense ? "Edit kharcho" : "Add kharcho"}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="dialog-grid">
        <div className="field is-full">
          <label htmlFor="expenseName">Name</label>
          <GujaratiInput
            id="expenseName"
            value={name}
            onChange={setName}
            maxLength={200}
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
        <div className="field is-full">
          <label htmlFor="expenseNote">Note (optional)</label>
          <GujaratiInput
            multiline
            id="expenseNote"
            value={note}
            onChange={setNote}
            maxLength={1000}
            rows={2}
          />
        </div>
      </div>
    </Dialog>
  );
}

export default function ExpensePage() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  // The open form: { expense } with null for a new one, or null when closed.
  const [editing, setEditing] = useState(null);
  // Counts up after a save, to load the list again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    callApi("listExpenses")
      .then((data) => {
        if (active) setExpenses(data);
      })
      .catch((error) => {
        if (active) toast.error(error?.message || "The list could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  const handleDelete = async (expense) => {
    if (
      !window.confirm(
        `Delete the kharcho "${expense.name}" of ${formatCurrency(expense.amount)}? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await callApi("deleteExpense", { id: expense.id });
      setExpenses((current) => current.filter(({ id }) => id !== expense.id));
      toast.success("Kharcho deleted.");
    } catch (error) {
      toast.error(error?.message || "The entry could not be deleted.");
    }
  };

  const query = search.trim().toLowerCase();
  const shown = expenses
    .filter(
      ({ name, note = "", date, amount }) =>
        !query ||
        [name, note, formatDate(date), String(amount)].some((value) =>
          value.toLowerCase().includes(query),
        ),
    )
    // The newest comes first.
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        (right.createdAt || 0) - (left.createdAt || 0),
    );

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>Kharcho</h1>
        </div>
        <button
          type="button"
          className="button primary"
          onClick={() => setEditing({ expense: null })}
        >
          <Plus size={18} />
          Add
        </button>
      </div>

      <section className="list-sheet">
        <div className="list-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by name, note, date or amount"
              aria-label="Search kharcho"
            />
          </div>
        </div>

        {loading ? (
          <div className="page-loading">
            <div className="spinner" role="status" aria-label="Loading" />
          </div>
        ) : shown.length ? (
          <div className="estimate-list-table-wrap">
            <table className="estimate-list-table">
              <thead>
                <tr>
                  <th>Name / Note</th>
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
                      <strong>{expense.name}</strong>
                      {expense.note ? (
                        <span className="is-wrapped">{expense.note}</span>
                      ) : null}
                    </td>
                    <td className="list-date">{formatDate(expense.date)}</td>
                    <td className="list-total">{formatCurrency(expense.amount)}</td>
                    <td className="list-actions">
                      <div className="table-actions">
                        <button
                          type="button"
                          onClick={() => setEditing({ expense })}
                          aria-label="Edit kharcho"
                          title="Edit"
                        >
                          <Edit3 size={17} />
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => handleDelete(expense)}
                          aria-label="Delete kharcho"
                          title="Delete"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <h2>{expenses.length ? "No matching kharcho" : "No kharcho yet"}</h2>
            <p>{expenses.length ? "Change the search." : "Press Add to make one."}</p>
          </div>
        )}
      </section>

      {editing ? (
        <ExpenseDialog
          expense={editing.expense}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setVersion((current) => current + 1);
          }}
        />
      ) : null}
    </div>
  );
}
