"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Plus, Search } from "lucide-react";
import EmployeeDialog from "@/components/EmployeeDialog";
import { getBalanceClass, getEmployeeSummary } from "@/lib/employees";
import { formatCurrency } from "@/lib/format";
import { useEmployees } from "@/lib/use-employees";

const VIEWS = [
  { value: "work", label: "Employee" },
  { value: "upad", label: "Upad" },
];

// One card for each employee, on both tabs.
export default function EmployeePage({ view }) {
  const router = useRouter();
  const { data, failed } = useEmployees();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);

  const isUpad = view === "upad";
  const employees = data?.employees || [];
  const query = search.trim().toLowerCase();
  const shown = employees
    .filter(
      ({ name, phone }) =>
        !query || name.toLowerCase().includes(query) || phone.includes(query),
    )
    .sort((left, right) => left.name.localeCompare(right.name));

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>Upad</h1>
        </div>
        {isUpad ? null : (
          <button type="button" className="button primary" onClick={() => setAdding(true)}>
            <Plus size={18} />
            Add employee
          </button>
        )}
      </div>

      <div className="account-tabs follow-tabs" role="group" aria-label="Section">
        {VIEWS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() =>
              router.replace(value === "upad" ? "/admin/upad?view=upad" : "/admin/upad")
            }
          >
            {label}
          </button>
        ))}
      </div>

      {employees.length > 6 ? (
        <div className="search-field expense-search">
          <Search size={18} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name or mobile"
            aria-label="Search employees"
          />
        </div>
      ) : null}

      {!data ? (
        <section className="list-sheet">
          {failed ? (
            <div className="empty-state">
              <h2>The employees could not be loaded</h2>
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
          {shown.map((employee) => {
            const { work, workTotal, advanceTotal, balance } = getEmployeeSummary(
              data,
              employee.id,
            );
            return (
              <li key={employee.id}>
                <Link
                  href={`/admin/upad/employee?id=${employee.id}&view=${view}`}
                  className="expense-card"
                >
                  <span className="expense-card-head">
                    <strong>{employee.name}</strong>
                  </span>
                  {isUpad ? (
                    <>
                      <span className="employee-line">
                        Work <b>{formatCurrency(workTotal)}</b>
                      </span>
                      <span className="employee-line">
                        Upad <b>{formatCurrency(advanceTotal)}</b>
                      </span>
                      <span className={`expense-card-total ${getBalanceClass(balance)}`}>
                        <small>Total (work - upad)</small>
                        {formatCurrency(balance)}
                      </span>
                    </>
                  ) : (
                    <span className="expense-card-total">
                      <small>Total work</small>
                      {formatCurrency(workTotal)}
                    </span>
                  )}
                  <span className="expense-card-foot">
                    <span>
                      {isUpad
                        ? employee.phone
                        : `${work.length} ${work.length === 1 ? "bill" : "bills"}`}
                    </span>
                    <span className="expense-card-view">
                      View details
                      <ChevronRight size={18} />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="list-sheet">
          <div className="empty-state">
            <h2>{employees.length ? "No matching employee" : "No employees yet"}</h2>
            <p>
              {employees.length
                ? "Change the search."
                : "Press Add employee on the Employee tab."}
            </p>
          </div>
        </section>
      )}

      {adding ? (
        <EmployeeDialog
          onClose={() => setAdding(false)}
          onSaved={(id) => {
            setAdding(false);
            router.push(`/admin/upad/employee?id=${id}&view=work`);
          }}
        />
      ) : null}
    </div>
  );
}
