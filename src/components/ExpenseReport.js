"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, MessageCircle, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { paginateReport } from "@/lib/expense-report";
import { formatAmount, formatDate } from "@/lib/format";
import { downloadExpenseReportPdf, waitForImages } from "@/lib/pdf";
import { printExpenseReport } from "@/lib/print";
import { shareExpenseReportOnWhatsApp } from "@/lib/share";

// The width of an A4 page on the screen, in pixels.
const PAGE_WIDTH = 794;

// A note with many lines must still fit on one page.
const toOneParagraph = (note) => String(note || "").trim().replace(/\s*\n\s*/g, "; ");

function ReportHead({ report, isFirst }) {
  const { person } = report;
  if (!isFirst) {
    return (
      <header className="report-head is-next">
        <strong>Kharcho report (continued)</strong>
        <span>{person}</span>
      </header>
    );
  }
  return (
    <header className="report-head">
      <div className="report-title">
        <strong>Kharcho report</strong>
      </div>
      <dl className="report-details">
        <div>
          <dt>Person name</dt>
          <dd>{person}</dd>
        </div>
        <div>
          <dt>Page name</dt>
          <dd>Kharcho (Expenses)</dd>
        </div>
        <div>
          <dt>Date range</dt>
          <dd>
            {formatDate(report.from)} to {formatDate(report.to)}
          </dd>
        </div>
        <div>
          <dt>Report date</dt>
          <dd>{formatDate(report.date)}</dd>
        </div>
      </dl>
    </header>
  );
}

function EntryTable({ report, indexes, isLast }) {
  return (
    <table className="report-table is-entries">
      <thead>
        <tr>
          <th>No.</th>
          <th>Date</th>
          <th>Description</th>
          <th>Amount (₹)</th>
        </tr>
      </thead>
      <tbody>
        {indexes.map((index) => {
          const expense = report.rows[index];
          return (
            <tr key={expense.id}>
              <td>{index + 1}</td>
              <td>{formatDate(expense.date)}</td>
              <td>{toOneParagraph(expense.note) || "-"}</td>
              <td>{formatAmount(expense.amount)}</td>
            </tr>
          );
        })}
      </tbody>
      {isLast ? (
        <tfoot>
          <tr>
            <td colSpan={3}>Total expenses ({report.rows.length})</td>
            <td>₹ {formatAmount(report.total)}</td>
          </tr>
        </tfoot>
      ) : null}
    </table>
  );
}

// The A4 pages of the report, for the preview, for printing and for the PDF.
export function ExpenseReportDocument({ report, pages, isPdf = false }) {
  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      {pages.map((page, pageIndex) => (
        <section className="report-page" key={pageIndex}>
          <ReportHead report={report} isFirst={pageIndex === 0} />
          <EntryTable report={report} indexes={page.rows} isLast={page.isLast} />
          <p className="report-page-number">
            Page {pageIndex + 1} of {pages.length}
          </p>
        </section>
      ))}
    </div>
  );
}

// The whole report on one long sheet, only to measure the heights of its parts.
const measure = (sheet) => {
  const getHeight = (element) => element.getBoundingClientRect().height;
  const find = (selector) => sheet.querySelector(selector);
  const getRows = (selector) => [...sheet.querySelectorAll(selector)].map(getHeight);
  const [firstHead, nextHead] = getRows(".report-head");
  return paginateReport({
    firstHead,
    nextHead,
    rowsHead: getHeight(find(".is-entries thead")),
    rows: getRows(".is-entries tbody tr"),
    closing: getHeight(find(".is-entries tfoot")),
  });
};

export default function ExpenseReportPreview({ report, onBack }) {
  const [pages, setPages] = useState(null);
  const [scale, setScale] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const measureRef = useRef(null);
  const previewRef = useRef(null);

  useEffect(() => {
    let active = true;
    // Text is measured only after its fonts have loaded.
    waitForImages(measureRef.current).then(() => {
      if (active) setPages(measure(measureRef.current));
    });
    return () => {
      active = false;
    };
  }, [report]);

  // On a narrow screen the pages are shown smaller.
  useEffect(() => {
    const preview = previewRef.current;
    const observer = new ResizeObserver(() =>
      setScale(Math.min(1, preview.clientWidth / PAGE_WIDTH)),
    );
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);

  const handlePrint = () =>
    printExpenseReport(report, pages, () => window.print());

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadExpenseReportPdf(report, pages);
    } catch (error) {
      toast.error(error?.message || "The PDF could not be made.");
    } finally {
      setDownloading(false);
    }
  };

  const handleWhatsApp = async () => {
    setSharing(true);
    await shareExpenseReportOnWhatsApp(report, pages);
    setSharing(false);
  };

  const allRows = report.rows.map((row, index) => index);

  return (
    <>
      <div>
        <div className="page-heading">
          <div>
            <button type="button" className="follow-back" onClick={onBack}>
              <ArrowLeft size={18} />
              Back to list
            </button>
            <h1>Print preview</h1>
          </div>
          <div className="report-actions">
            <button
              type="button"
              className="button secondary"
              onClick={handleDownload}
              disabled={!pages || downloading}
            >
              <Download size={18} />
              {downloading ? "Preparing..." : "Download PDF"}
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={handleWhatsApp}
              disabled={!pages || sharing}
            >
              <MessageCircle size={18} />
              WhatsApp
            </button>
            <button
              type="button"
              className="button primary"
              onClick={handlePrint}
              disabled={!pages}
            >
              <Printer size={18} />
              Print
            </button>
          </div>
        </div>

        <div className="report-preview" ref={previewRef}>
          {pages ? (
            <div style={{ zoom: scale }}>
              <ExpenseReportDocument report={report} pages={pages} />
            </div>
          ) : (
            <div className="page-loading">
              <div className="spinner" role="status" aria-label="Loading" />
            </div>
          )}
        </div>

        <div className="report-measure" aria-hidden="true">
          <section className="report-page" ref={measureRef}>
            <ReportHead report={report} isFirst />
            <ReportHead report={report} />
            <EntryTable report={report} indexes={allRows} isLast />
          </section>
        </div>
      </div>

      <div className="print-only">
        {pages ? <ExpenseReportDocument report={report} pages={pages} /> : null}
      </div>
    </>
  );
}
