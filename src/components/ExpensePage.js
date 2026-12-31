"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/AccountDialogs";
import GujaratiInput from "@/components/GujaratiInput";
import { callApi } from "@/lib/api";
import { sumExpenses } from "@/lib/expense-report";
import { formatCurrency } from "@/lib/format";
import { deleteExpenseAccount, useExpenses } from "@/lib/use-expenses";

const VIEWS = [
  { value: "active", label: "Active" },
  { value: "history", label: "History" },
];

function AccountDialog({ onClose, onSaved }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) {
      toast.error("Enter the person's name.");
      return;
    }
    setSaving(true);
    try {
      const id = await callApi("createExpenseAccount", {
        record: { name: name.trim() },
      });
      toast.success("Account created.");
      onSaved(id);
    } catch (error) {
      toast.error(error?.message || "The account could not be created.");
      setSaving(false);
    }
  };

  return (
    <Dialog title="New account" saving={saving} onClose={onClose} onSubmit={submit}>
      <div className="field">
        <label htmlFor="accountName">Person name</label>
        <GujaratiInput
          id="accountName"
          value={name}
          onChange={setName}
          maxLength={200}
          autoFocus
        />
      </div>
    </Dialog>
  );
}

// The dashboard: one card for each person. Closed accounts are in History.
export default function ExpensePage({ view }) {
  const router = useRouter();
  const { data, failed, reload } = useExpenses();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  const isHistory = view === "history";
  const accounts = data?.accounts || [];
  const ofView = accounts.filter((account) => account.isClosed === isHistory);
  const query = search.trim().toLowerCase();
  const shown = ofView
    .filter(({ name }) => !query || name.toLowerCase().includes(query))
    .sort((left, right) => left.name.localeCompare(right.name))
    .map((account) => {
      const own = data.expenses.filter(({ accountId }) => accountId === account.id);
      return { ...account, count: own.length, total: sumExpenses(own) };
    });

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>Kharcho</h1>
        </div>
        <button type="button" className="button primary" onClick={() => setAdding(true)}>
          <Plus size={18} />
          New account
        </button>
      </div>

      <div className="account-tabs follow-tabs" role="group" aria-label="Accounts">
        {VIEWS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={isHistory === (value === "history")}
            onClick={() =>
              router.replace(
                value === "history" ? "/admin/kharcho?view=history" : "/admin/kharcho",
              )
            }
          >
            {label}
            {data
              ? ` (${accounts.filter((a) => a.isClosed === (value === "history")).length})`
              : ""}
          </button>
        ))}
      </div>

      {ofView.length > 6 ? (
        <div className="search-field expense-search">
          <Search size={18} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name"
            aria-label="Search accounts"
          />
        </div>
      ) : null}

      {!data ? (
        <section className="list-sheet">
          {failed ? (
            <div className="empty-state">
              <h2>The accounts could not be loaded</h2>
              <p>Reload the page to try again.</p>
            </div>
          ) : (
            <div className="page-loading">
              <div className="spinner" role="status" aria-label="Loading" />
            </div>
          )}
        </section>
      ) : shown.length ? (
        <ul className="expense-cards">
          {shown.map((account) => (
            <li key={account.id}>
              <Link href={`/admin/kharcho/account?id=${account.id}`} className="expense-card">
                <span className="expense-card-head">
                  <strong>{account.name}</strong>
                  <span className={`expense-status${account.isClosed ? " is-closed" : ""}`}>
                    {account.isClosed ? "Closed" : "Active"}
                  </span>
                </span>
                <span className="expense-card-total">
                  <small>Total expenses</small>
                  {formatCurrency(account.total)}
                </span>
                <span className="expense-card-foot">
                  <span>
                    {account.count} {account.count === 1 ? "entry" : "entries"}
                  </span>
                  <span className="expense-card-view">
                    View details
                    <ChevronRight size={18} />
                  </span>
                </span>
              </Link>
              {isHistory ? (
                <button
                  type="button"
                  className="button danger"
                  onClick={async () => {
                    if (await deleteExpenseAccount(account, account.count)) reload();
                  }}
                >
                  <Trash2 size={18} />
                  Delete
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <section className="list-sheet">
          <div className="empty-state">
            <h2>
              {ofView.length
                ? "No matching account"
                : isHistory
                  ? "No closed accounts"
                  : "No accounts yet"}
            </h2>
            <p>
              {ofView.length
                ? "Change the search."
                : isHistory
                  ? "Accounts you close are kept here."
                  : "Press New account to make one."}
            </p>
          </div>
        </section>
      )}

      {adding ? (
        <AccountDialog
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            router.push(`/admin/kharcho/account?id=${id}`);
          }}
        />
      ) : null}
    </div>
  );
}
