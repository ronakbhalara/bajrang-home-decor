"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { ArrowLeft, Download, MessageCircle, Printer } from "lucide-react";
import toast from "react-hot-toast";
import { SketchStrokes } from "@/components/SketchPad";
import { paginateReport } from "@/lib/expense-report";
import { SKETCH_HEIGHT, SKETCH_WIDTH } from "@/lib/follow-ups";
import { formatAmount } from "@/lib/format";
import { downloadEmployeeReportPdf, waitForImages } from "@/lib/pdf";
import { printEmployeeReport } from "@/lib/print";
import { shareEmployeeReportOnWhatsApp } from "@/lib/share";

// The width of an A4 page on the screen, in pixels.
const PAGE_WIDTH = 794;
const DRAWING_WIDTH = 340;

function ReportHead({ report, isFirst }) {
  if (!isFirst) {
    return (
      <header className="report-head is-next">
        <strong>{report.title} (continued)</strong>
        <span>{report.person}</span>
      </header>
    );
  }
  return (
    <header className="report-head">
      <div className="report-title">
        <strong>{report.title}</strong>
      </div>
      <dl className="report-details">
        {report.details.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </header>
  );
}

// One row of work, in its own tbody so that it stays together on a page.
function WorkBlock({ row }) {
  return (
    <tbody>
      <tr>
        <td rowSpan={1 + row.lines.length + (row.total === null ? 0 : 1)}>{row.number}</td>
        <td colSpan={3} className="report-work">
          <strong>{row.heading}</strong>
          {row.sketch.length ? (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="report-drawing"
              width={DRAWING_WIDTH}
              height={(DRAWING_WIDTH * SKETCH_HEIGHT) / SKETCH_WIDTH}
              viewBox={`0 0 ${SKETCH_WIDTH} ${SKETCH_HEIGHT}`}
            >
              <SketchStrokes strokes={row.sketch} />
            </svg>
          ) : null}
          {row.description ? <div>{row.description}</div> : null}
        </td>
      </tr>
      {row.lines.map(([quantity, rate, amount], index) => (
        <tr key={index}>
          <td className="is-amount">{quantity}</td>
          <td className="is-amount">{rate}</td>
          <td className="is-amount">{amount}</td>
        </tr>
      ))}
      {row.total === null ? null : (
        <tr className="report-row-total">
          <td colSpan={2} className="is-amount">
            Row {row.number} total
          </td>
          <td className="is-amount">₹ {formatAmount(row.total)}</td>
        </tr>
      )}
    </tbody>
  );
}

function ReportTable({ report, indexes, isLast }) {
  const { columns, rows, totals } = report;
  const alignment = (column) => (column.isAmount ? "is-amount" : undefined);
  return (
    <table className="report-table is-employee">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.label} className={alignment(column)} style={{ width: column.width }}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      {indexes.map((index) => {
        const row = rows[index];
        if (row.lines) return <WorkBlock key={row.key} row={row} />;
        return (
          <tbody key={row.key}>
            <tr>
              {row.cells.map((cell, cellIndex) => (
                <td key={columns[cellIndex].label} className={alignment(columns[cellIndex])}>
                  {cell}
                </td>
              ))}
            </tr>
          </tbody>
        );
      })}
      {isLast ? (
        <tfoot>
          {totals.map(({ label, amount, className }) => (
            <tr key={label} className={className || undefined}>
              <td colSpan={columns.length - 1}>{label}</td>
              <td className="is-amount">₹ {formatAmount(amount)}</td>
            </tr>
          ))}
        </tfoot>
      ) : null}
    </table>
  );
}

// The A4 pages of the report, for the preview, for printing and for the PDF.
export function EmployeeReportDocument({ report, pages, isPdf = false }) {
  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      {pages.map((page, pageIndex) => (
        <section className="report-page" key={pageIndex}>
          <ReportHead report={report} isFirst={pageIndex === 0} />
          <ReportTable report={report} indexes={page.rows} isLast={page.isLast} />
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
  const getAll = (selector) => [...sheet.querySelectorAll(selector)].map(getHeight);
  const [firstHead, nextHead] = getAll(".report-head");
  return paginateReport({
    firstHead,
    nextHead,
    rowsHead: getHeight(sheet.querySelector("thead")),
    rows: getAll("tbody"),
    closing: getHeight(sheet.querySelector("tfoot")),
  });
};

// The page breaks of a report that is not on the screen, to print, download or
// send it straight from a list.
export async function paginateEmployeeReport(report) {
  const container = document.createElement("div");
  container.className = "pdf-render-container";
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    flushSync(() =>
      root.render(
        <section className="report-page">
          <ReportHead report={report} isFirst />
          <ReportHead report={report} />
          <ReportTable report={report} indexes={report.rows.map((row, index) => index)} isLast />
        </section>,
      ),
    );
    await waitForImages(container);
    return measure(container);
  } finally {
    root.unmount();
    container.remove();
  }
}

export default function EmployeeReportPreview({ report, onBack }) {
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

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadEmployeeReportPdf(report, pages);
    } catch (error) {
      toast.error(error?.message || "The PDF could not be made.");
    } finally {
      setDownloading(false);
    }
  };

  const handleWhatsApp = async () => {
    setSharing(true);
    await shareEmployeeReportOnWhatsApp(report, pages);
    setSharing(false);
  };

  return (
    <>
      <div>
        <div className="page-heading">
          <div>
            <button type="button" className="follow-back" onClick={onBack}>
              <ArrowLeft size={18} />
              Back
            </button>
            <h1>{report.title}</h1>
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
              onClick={() => printEmployeeReport(report, pages, () => window.print())}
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
              <EmployeeReportDocument report={report} pages={pages} />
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
            <ReportTable report={report} indexes={report.rows.map((row, index) => index)} isLast />
          </section>
        </div>
      </div>

      <div className="print-only">
        {pages ? <EmployeeReportDocument report={report} pages={pages} /> : null}
      </div>
    </>
  );
}
