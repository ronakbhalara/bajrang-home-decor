"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Edit3, Plus, Printer, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/AccountDialogs";
import { BillActions, BillDetails, BillList } from "@/components/BillList";
import EmployeeDialog from "@/components/EmployeeDialog";
import EmployeeReportPreview, {
  EmployeeReportDocument,
} from "@/components/EmployeeReport";
import WorkForm from "@/components/WorkForm";
import { callApi } from "@/lib/api";
import {
  createUpadReport,
  createWorkReport,
  getBalanceClass,
  getEmployeeSummary,
} from "@/lib/employees";
import { formatCurrency, formatDate, getToday, toAmount } from "@/lib/format";
import { waitForImages } from "@/lib/pdf";
import { useEmployees } from "@/lib/use-employees";

// Adds an upad of the employee, or changes `advance`.
function UpadDialog({ employee, advance, onClose, onSaved }) {
  const [date, setDate] = useState(advance?.date || getToday());
  const [amount, setAmount] = useState(advance?.amount || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const value = toAmount(amount);
    const error = (!date && "Date is required.") || (value <= 0 && "Enter the amount.");
    if (error) {
      toast.error(error);
      return;
    }
    setSaving(true);
    try {
      await callApi("saveAdvance", {
        id: advance?.id,
        record: { employeeId: employee.id, date, amount: value },
      });
      toast.success("Upad saved.");
      onSaved();
    } catch (saveError) {
      toast.error(saveError?.message || "The upad could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`${advance ? "Edit" : "Add"} upad: ${employee.name}`}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="dialog-grid">
        <div className="field">
          <label htmlFor="upadDate">Date</label>
          <input
            id="upadDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="upadAmount">Amount</label>
          <input
            id="upadAmount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoFocus
          />
        </div>
      </div>
    </Dialog>
  );
}

function RowActions({ name, onEdit, onDelete }) {
  return (
    <div className="table-actions">
      <button type="button" onClick={onEdit} aria-label={`Edit ${name}`} title="Edit">
        <Edit3 size={17} />
      </button>
      <button
        type="button"
        className="danger"
        onClick={onDelete}
        aria-label={`Delete ${name}`}
        title="Delete"
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}

// One employee: the work on the Employee tab, or the upad on the Upad tab.
export default function EmployeeAccountPage({ employeeId, view }) {
  const router = useRouter();
  const { data, failed, reload } = useEmployees();
  // The open form: { entry } with null for a new one, or null when closed.
  const [editing, setEditing] = useState(null);
  const [changingEmployee, setChangingEmployee] = useState(false);
  // The report in the print preview, or null.
  const [report, setReport] = useState(null);
  // The bill whose details are open, or "" for the list.
  const [openId, setOpenId] = useState("");
  // The bill being printed straight from the list or its details.
  const [printing, setPrinting] = useState(null);
  const printRef = useRef(null);

  useEffect(() => {
    if (!printing) return;
    let active = true;
    const clear = () => setPrinting(null);
    window.addEventListener("afterprint", clear);
    waitForImages(printRef.current).then(() => {
      if (active) window.print();
    });
    return () => {
      active = false;
      window.removeEventListener("afterprint", clear);
    };
  }, [printing]);

  const isUpad = view === "upad";
  const listHref = isUpad ? "/admin/upad?view=upad" : "/admin/upad";
  const employee = data?.employees.find(({ id }) => id === employeeId);

  if (!employee) {
    return (
      <div className="estimate-page">
        <Link href={listHref} className="follow-back">
          <ArrowLeft size={18} />
          Back to employees
        </Link>
        <section className="list-sheet">
          {data || failed ? (
            <div className="empty-state">
              <h2>{data ? "Employee not found" : "The employee could not be loaded"}</h2>
              <p>{data ? "Choose one from the list." : "Reload the page to try again."}</p>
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

  const summary = getEmployeeSummary(data, employee.id);
  const { work, advances, workTotal, advanceTotal, balance } = summary;
  const entries = isUpad ? advances : work;

  const closeForm = () => setEditing(null);
  const saved = () => {
    setEditing(null);
    reload();
  };

  const remove = async (question, action, id) => {
    if (!window.confirm(`${question} This cannot be undone.`)) return;
    try {
      await callApi(action, { id });
      toast.success("Deleted.");
      reload();
    } catch (error) {
      toast.error(error?.message || "It could not be deleted.");
    }
  };

  const removeEmployee = async () => {
    if (
      !window.confirm(
        `Delete ${employee.name} with all work and upad? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await callApi("deleteEmployee", { id: employee.id });
      toast.success("Employee deleted.");
      router.replace(listHref);
    } catch (error) {
      toast.error(error?.message || "The employee could not be deleted.");
    }
  };

  if (report) {
    return (
      <div className="estimate-page">
        <EmployeeReportPreview report={report} onBack={() => setReport(null)} />
      </div>
    );
  }

  if (editing && !isUpad) {
    return (
      <div className="estimate-page">
        <WorkForm employee={employee} work={editing.entry} onClose={closeForm} onSaved={saved} />
      </div>
    );
  }

  const openEntry = isUpad ? null : work.find(({ id }) => id === openId);

  const getActions = (entry, labelled) => (
    <BillActions
      employee={employee}
      entry={entry}
      labelled={labelled}
      onPrint={(billReport, pages) =>
        setPrinting({ report: billReport, pages, nonce: Date.now() })
      }
      onEdit={() => setEditing({ entry })}
      onDelete={() =>
        remove(`Delete the work of bill ${entry.billNumber}?`, "deleteWork", entry.id)
      }
    />
  );

  const printSheet = (
    <div className="print-only" ref={printRef}>
      {printing ? (
        <EmployeeReportDocument report={printing.report} pages={printing.pages} />
      ) : null}
    </div>
  );

  if (openEntry) {
    return (
      <div className="estimate-page">
        <div>
          <div className="page-heading">
            <div>
              <button type="button" className="follow-back" onClick={() => setOpenId("")}>
                <ArrowLeft size={18} />
                Back to list
              </button>
              <h1>Bill no. {openEntry.billNumber}</h1>
              <span>
                {employee.name} | {formatDate(openEntry.date)}
              </span>
            </div>
            {getActions(openEntry, true)}
          </div>
          <dl className="expense-totals">
            <div className="is-main">
              <dt>Bill total</dt>
              <dd>{formatCurrency(openEntry.total)}</dd>
            </div>
          </dl>
          <BillDetails entry={openEntry} />
        </div>
        {printSheet}
      </div>
    );
  }

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <Link href={listHref} className="follow-back">
            <ArrowLeft size={18} />
            Back to employees
          </Link>
          <h1>{employee.name}</h1>
          {employee.phone ? <span>{employee.phone}</span> : null}
        </div>
        <div className="report-actions">
          {isUpad ? null : (
            <>
              <button
                type="button"
                className="button secondary"
                onClick={() => setChangingEmployee(true)}
              >
                <Edit3 size={18} />
                Edit
              </button>
              <button type="button" className="button danger" onClick={removeEmployee}>
                <Trash2 size={18} />
                Delete
              </button>
            </>
          )}
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              setReport(
                isUpad
                  ? createUpadReport(employee, summary)
                  : createWorkReport(employee, work),
              )
            }
            disabled={!(isUpad ? work.length || advances.length : work.length)}
          >
            <Printer size={18} />
            {isUpad ? "Print / PDF / WhatsApp" : "All work report"}
          </button>
          <button
            type="button"
            className="button primary"
            onClick={() => setEditing({ entry: null })}
          >
            <Plus size={18} />
            {isUpad ? "Add upad" : "Add"}
          </button>
        </div>
      </div>

      <dl className="expense-totals">
        <div className={isUpad ? undefined : "is-main"}>
          <dt>Total work</dt>
          <dd>{formatCurrency(workTotal)}</dd>
        </div>
        {isUpad ? (
          <>
            <div>
              <dt>Total upad</dt>
              <dd>{formatCurrency(advanceTotal)}</dd>
            </div>
            <div className={`is-main ${getBalanceClass(balance)}`}>
              <dt>Total (work - upad)</dt>
              <dd>{formatCurrency(balance)}</dd>
            </div>
          </>
        ) : null}
      </dl>

      {!entries.length ? (
        <section className="list-sheet">
          <div className="empty-state">
            <h2>{isUpad ? "No upad yet" : "No work yet"}</h2>
            <p>{isUpad ? "Press Add upad to make one." : "Press Add to make one."}</p>
          </div>
        </section>
      ) : isUpad ? (
        <section className="list-sheet employee-table-wrap">
          <table className="employee-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Date</th>
                <th className="is-amount">Amount</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...advances].reverse().map((advance) => (
                <tr key={advance.id}>
                  <td>{employee.name}</td>
                  <td>{formatDate(advance.date)}</td>
                  <td className="is-amount">{formatCurrency(advance.amount)}</td>
                  <td>
                    <RowActions
                      name="upad"
                      onEdit={() => setEditing({ entry: advance })}
                      onDelete={() =>
                        remove(
                          `Delete the upad of ${formatCurrency(advance.amount)}?`,
                          "deleteAdvance",
                          advance.id,
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <BillList
          entries={[...work].reverse()}
          onOpen={setOpenId}
          getActions={(entry) => getActions(entry)}
        />
      )}

      {printSheet}

      {editing && isUpad ? (
        <UpadDialog
          employee={employee}
          advance={editing.entry}
          onClose={closeForm}
          onSaved={saved}
        />
      ) : null}
      {changingEmployee ? (
        <EmployeeDialog
          employee={employee}
          onClose={() => setChangingEmployee(false)}
          onSaved={() => {
            setChangingEmployee(false);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
