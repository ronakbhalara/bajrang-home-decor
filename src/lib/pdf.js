"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import AccountDocument from "@/components/AccountDocument";
import { EmployeeReportDocument } from "@/components/EmployeeReport";
import EstimateDocument from "@/components/EstimateDocument";
import { ExpenseReportDocument } from "@/components/ExpenseReport";
import FollowUpDocument from "@/components/FollowUpDocument";
import { toWhatsAppNumber } from "@/lib/phone";

// Printers cannot print up to the paper edge, so each page is shrunk to leave a
// white margin.
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const PAGE_SCALE = 0.9333;

const getCenteredBox = () => ({
  x: (PAGE_WIDTH * (1 - PAGE_SCALE)) / 2,
  y: (PAGE_HEIGHT * (1 - PAGE_SCALE)) / 2,
  width: PAGE_WIDTH * PAGE_SCALE,
  height: PAGE_HEIGHT * PAGE_SCALE,
});

// On paper the left side stays free for file holes. Keep these numbers the same
// as in the print styles in globals.css, where they are explained.
const getPrintBox = (page) => {
  const scaleX = 0.874;
  const scaleY = page.matches(".estimate-image-page") ? scaleX : 0.92;
  return {
    x: 22,
    y: (PAGE_HEIGHT * (1 - scaleY)) / 2,
    width: PAGE_WIDTH * scaleX,
    height: PAGE_HEIGHT * scaleY,
  };
};

// Large libraries, loaded separately so they do not slow down the pages.
export const loadPdfTools = async () => {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  return { html2canvas, jsPDF };
};

export const waitForImages = async (container) => {
  // Fonts only start to load once the text has been laid out.
  container.getBoundingClientRect();
  await document.fonts.ready;
  await Promise.all(
    [...container.querySelectorAll("img")].map(
      (image) =>
        image.complete
          ? Promise.resolve()
          : new Promise((resolve) => {
              image.addEventListener("load", resolve, { once: true });
              image.addEventListener("error", resolve, { once: true });
            }),
    ),
  );
};

const loadImageDataUrl = async (url) => {
  const response = await fetch(url, { mode: "cors" });
  if (!response.ok) {
    throw new Error("A customer image could not be loaded for the PDF.");
  }

  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () =>
      reject(new Error("A customer image could not be read for the PDF."));
    reader.readAsDataURL(blob);
  });
};

const toFileName = (name) => `${name.replace(/[^a-zA-Z0-9_.-]/g, "-")}.pdf`;

async function renderPdf(
  element,
  { forPrint = false, scale = 3, quality = 0.94 } = {},
) {
  const { html2canvas, jsPDF } = await loadPdfTools();

  const container = document.createElement("div");
  container.className = "pdf-render-container";
  document.body.appendChild(container);
  const root = createRoot(container);

  try {
    flushSync(() => {
      root.render(element);
    });

    await waitForImages(container);
    await new Promise((resolve) => requestAnimationFrame(resolve));

    const pages = [
      ...container.querySelectorAll(
        ".bill-template, .estimate-image-page, .account-page, .report-page",
      ),
    ];

    if (!pages.length) {
      throw new Error("No pages were generated.");
    }

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    for (let index = 0; index < pages.length; index += 1) {
      const canvas = await html2canvas(pages[index], {
        scale,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: 794,
      });

      if (index > 0) {
        pdf.addPage("a4", "portrait");
      }

      // A report has its margins on the page itself, so it fills the sheet.
      const box = pages[index].matches(".report-page")
        ? { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT }
        : forPrint
          ? getPrintBox(pages[index])
          : getCenteredBox();
      pdf.addImage(
        canvas.toDataURL("image/jpeg", quality),
        "JPEG",
        box.x,
        box.y,
        box.width,
        box.height,
        undefined,
        "FAST",
      );
    }

    return pdf.output("blob");
  } finally {
    root.unmount();
    container.remove();
  }
}

export const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

export async function createEstimatePdf(estimate, options) {
  const [preparedImages] = await Promise.all([
    Promise.all(
      (estimate.images || []).map((image) => loadImageDataUrl(image.imageUrl)),
    ),
    loadPdfTools(),
  ]);
  return {
    blob: await renderPdf(
      <EstimateDocument
        estimate={estimate}
        preparedImages={preparedImages}
        isPdf
      />,
      options,
    ),
    fileName: toFileName(
      `${estimate.isFinalBill ? "Final-Bill" : "Estimate"}-${estimate.estimateNumber || estimate.id || "Bill"}`,
    ),
  };
}

export const createAccountPdf = async (content, options) => ({
  blob: await renderPdf(<AccountDocument content={content} isPdf />, options),
  fileName: toFileName(content.fileName),
});

export const createFollowUpPdf = async (followUp, options) => ({
  blob: await renderPdf(<FollowUpDocument followUp={followUp} isPdf />, options),
  fileName: toFileName(`Follow-Up-${followUp.followUpDate || "new"}`),
});

export const createExpenseReportPdf = async (report, pages) => ({
  blob: await renderPdf(<ExpenseReportDocument report={report} pages={pages} isPdf />),
  fileName: toFileName(`Kharcho-${report.from}-to-${report.to}`),
});

export async function downloadExpenseReportPdf(report, pages) {
  const { blob, fileName } = await createExpenseReportPdf(report, pages);
  downloadBlob(blob, fileName);
}

export const createEmployeeReportPdf = async (report, pages) => ({
  blob: await renderPdf(<EmployeeReportDocument report={report} pages={pages} isPdf />),
  // The name may be in Gujarati, which toFileName would turn into dashes.
  fileName: `${report.fileName.replace(/[\\/:*?"<>|\s]+/g, "-")}.pdf`,
});

export async function downloadEmployeeReportPdf(report, pages) {
  const { blob, fileName } = await createEmployeeReportPdf(report, pages);
  downloadBlob(blob, fileName);
}

export const shareEmployeeReportPdf = async (report, pages) =>
  sharePdf(await createEmployeeReportPdf(report, pages), report.phone);

// Some hostings, like Vercel, accept at most 4.5 MB in one request. Only a bill
// with many photos is bigger, and then its pages are made less sharp.
const MAX_SEND_SIZE = 4 * 1024 * 1024;
const SEND_QUALITIES = [
  {},
  { scale: 2, quality: 0.85 },
  { scale: 1.5, quality: 0.7 },
  { scale: 1.2, quality: 0.5 },
];

const createSmallPdf = async (createPdf) => {
  for (const options of SEND_QUALITIES) {
    const pdf = await createPdf(options);
    if (pdf.blob.size <= MAX_SEND_SIZE) return pdf;
  }
  throw new Error("This PDF is too big to send. Use Share on WhatsApp instead.");
};

export const createSmallEstimatePdf = (estimate) =>
  createSmallPdf((options) => createEstimatePdf(estimate, options));

export const createSmallAccountPdf = (content) =>
  createSmallPdf((options) => createAccountPdf(content, options));

// Downloaded PDFs are often printed for the file, so they have the same free
// left side as a print. Only PDFs shared with customers are centered.
export async function downloadEstimatePdf(estimate) {
  const { blob, fileName } = await createEstimatePdf(estimate, {
    forPrint: true,
  });
  downloadBlob(blob, fileName);
}

export async function downloadAccountPdf(content) {
  const { blob, fileName } = await createAccountPdf(content, {
    forPrint: true,
  });
  downloadBlob(blob, fileName);
}

export const shareEstimatePdf = async (estimate) =>
  sharePdf(await createEstimatePdf(estimate), estimate.customerPhone);

export const shareAccountPdf = async (content) =>
  sharePdf(await createAccountPdf(content), content.party.phone);

export const shareExpenseReportPdf = async (report, pages) =>
  sharePdf(await createExpenseReportPdf(report, pages));

async function sharePdf({ blob, fileName }, phoneNumber) {
  const phone = toWhatsAppNumber(phoneNumber);

  // A web page can share a file or open a given chat, but not both at once.
  // This is the second choice, for customers missing from the share list.
  const openChat = phone
    ? () => {
        downloadBlob(blob, fileName);
        window.open(`https://wa.me/${phone}`, "_blank", "noopener");
      }
    : null;

  // Only the file: WhatsApp sends any title or text as a separate message.
  const shareData = {
    files: [new File([blob], fileName, { type: "application/pdf" })],
  };

  if (navigator.canShare?.(shareData)) {
    try {
      await navigator.share(shareData);
      return { status: "shared" };
    } catch (error) {
      if (error?.name === "AbortError") {
        return { status: "cancelled", openChat };
      }
      // The share list only opens shortly after a tap, and making the PDF can
      // take longer than that. One more tap opens it.
      if (error?.name === "NotAllowedError") {
        const send = async () => {
          try {
            await navigator.share(shareData);
          } catch (retryError) {
            if (retryError?.name !== "AbortError") downloadBlob(blob, fileName);
          }
        };
        return { status: "waiting", send };
      }
    }
  }

  if (openChat) return { status: "unavailable", openChat };
  downloadBlob(blob, fileName);
  return { status: "downloaded" };
}
