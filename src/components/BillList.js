"use client";

import { useState } from "react";
import { Download, Edit3, MessageCircle, Printer, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { paginateEmployeeReport } from "@/components/EmployeeReport";
import { SketchStrokes } from "@/components/SketchPad";
import { createWorkReport, getLines } from "@/lib/employees";
import { SKETCH_HEIGHT, SKETCH_WIDTH } from "@/lib/follow-ups";
import { formatCurrency, formatDate, formatQuantity } from "@/lib/format";
import { downloadEmployeeReportPdf } from "@/lib/pdf";
import { printEmployeeReport } from "@/lib/print";
import { shareEmployeeReportOnWhatsApp } from "@/lib/share";

/**
 * Print, WhatsApp, Download, Edit and Delete of one bill. With `labelled` they
 * are buttons with their names, otherwise icons for a row of the list.
 * `onPrint(report, pages)` puts the pages on the screen and prints them.
 */
export function BillActions({ employee, entry, onPrint, onEdit, onDelete, labelled }) {
  const [busy, setBusy] = useState(false);

  const withPages = async (action) => {
    setBusy(true);
    try {
      const report = createWorkReport(employee, [entry]);
      await action(report, await paginateEmployeeReport(report));
    } catch (error) {
      toast.error(error?.message || "The bill could not be prepared.");
    } finally {
      setBusy(false);
    }
  };

  const actions = [
    {
      label: "Print",
      icon: Printer,
      run: () =>
        withPages((report, pages) =>
          printEmployeeReport(report, pages, () => onPrint(report, pages)),
        ),
    },
    {
      label: "WhatsApp",
      icon: MessageCircle,
      run: () => withPages(shareEmployeeReportOnWhatsApp),
    },
    {
      label: "Download",
      icon: Download,
      run: () => withPages(downloadEmployeeReportPdf),
    },
    { label: "Edit", icon: Edit3, run: onEdit },
    { label: "Delete", icon: Trash2, run: onDelete, isDanger: true },
  ];

  return (
    <div className={labelled ? "report-actions" : "table-actions"}>
      {actions.map(({ label, icon: Icon, run, isDanger }) => (
        <button
          key={label}
          type="button"
          className={
            labelled
              ? `button ${isDanger ? "danger" : "secondary"}`
              : isDanger
                ? "danger"
                : undefined
          }
          onClick={run}
          disabled={busy}
          aria-label={labelled ? undefined : `${label} bill ${entry.billNumber}`}
          title={label}
        >
          <Icon size={labelled ? 18 : 17} />
          {labelled ? label : null}
        </button>
      ))}
    </div>
  );
}

// One line for each bill. A click on it opens the details.
export function BillList({ entries, onOpen, getActions }) {
  return (
    <section className="list-sheet employee-table-wrap">
      <table className="employee-table bill-list">
        <thead>
          <tr>
            <th>Bill no.</th>
            <th>Date</th>
            <th className="is-amount">Amount</th>
            <th>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id} onClick={() => onOpen(entry.id)}>
              <td>
                <button type="button" className="bill-link">
                  {entry.billNumber}
                </button>
              </td>
              <td>{formatDate(entry.date)}</td>
              <td className="is-amount">{formatCurrency(entry.total)}</td>
              {/* A click on an action must not open the bill. */}
              <td onClick={(event) => event.stopPropagation()}>{getActions(entry)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// The drawing, description and qty and rate lines of each row of a bill.
export function BillDetails({ entry }) {
  return (
    <section className="list-sheet employee-table-wrap">
      <table className="employee-table work-table">
        <thead>
          <tr>
            <th className="is-amount">Qty</th>
            <th className="is-amount">Rate</th>
            <th className="is-amount">Amount</th>
          </tr>
        </thead>
        {entry.items.map((item, index) => (
          <tbody key={index}>
            <tr>
              <td colSpan={3} className="work-description">
                <strong>Row {index + 1}</strong>
                {item.sketch.length ? (
                  <svg
                    viewBox={`0 0 ${SKETCH_WIDTH} ${SKETCH_HEIGHT}`}
                    role="img"
                    aria-label="Drawing"
                  >
                    <SketchStrokes strokes={item.sketch} />
                  </svg>
                ) : null}
                <div>{item.description}</div>
              </td>
            </tr>
            {getLines(item).map((line, lineIndex) => (
              <tr key={lineIndex}>
                <td className="is-amount">{formatQuantity(line.quantity)}</td>
                <td className="is-amount">{formatCurrency(line.rate)}</td>
                <td className="is-amount">{formatCurrency(line.amount)}</td>
              </tr>
            ))}
            <tr className="work-row-total">
              <td colSpan={2} className="is-amount">
                Row {index + 1} total
              </td>
              <td className="is-amount">{formatCurrency(item.amount)}</td>
            </tr>
          </tbody>
        ))}
      </table>
    </section>
  );
}
