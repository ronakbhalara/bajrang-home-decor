"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import AccountDocument from "@/components/AccountDocument";
import EstimateDocument from "@/components/EstimateDocument";
import { toWhatsAppNumber } from "@/lib/phone";

// Printers cannot print up to the paper edge, so each page is shrunk to leave a
// white margin. The print styles in globals.css use their own size and position,
// set for the shop printer.
const PAGE_WIDTH = 210;
const PAGE_HEIGHT = 297;
const PAGE_SCALE = 0.9333;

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

async function renderPdf(element) {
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
      ...container.querySelectorAll(".bill-template, .estimate-image-page, .account-page"),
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
        scale: 3,
        useCORS: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: 794,
      });

      if (index > 0) {
        pdf.addPage("a4", "portrait");
      }

      pdf.addImage(
        canvas.toDataURL("image/jpeg", 0.94),
        "JPEG",
        (PAGE_WIDTH * (1 - PAGE_SCALE)) / 2,
        (PAGE_HEIGHT * (1 - PAGE_SCALE)) / 2,
        PAGE_WIDTH * PAGE_SCALE,
        PAGE_HEIGHT * PAGE_SCALE,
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

const downloadBlob = (blob, fileName) => {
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

async function createEstimatePdf(estimate) {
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
    ),
    fileName: toFileName(
      `${estimate.isFinalBill ? "Final-Bill" : "Estimate"}-${estimate.estimateNumber || estimate.id || "Bill"}`,
    ),
  };
}

const createAccountPdf = async (content) => ({
  blob: await renderPdf(<AccountDocument content={content} isPdf />),
  fileName: toFileName(content.fileName),
});

export async function downloadEstimatePdf(estimate) {
  const { blob, fileName } = await createEstimatePdf(estimate);
  downloadBlob(blob, fileName);
}

export async function downloadAccountPdf(content) {
  const { blob, fileName } = await createAccountPdf(content);
  downloadBlob(blob, fileName);
}

export const shareEstimatePdf = async (estimate) =>
  sharePdf(await createEstimatePdf(estimate), estimate.customerPhone);

export const shareAccountPdf = async (content) =>
  sharePdf(await createAccountPdf(content), content.party.phone);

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
    }
  }

  if (openChat) return { status: "unavailable", openChat };
  downloadBlob(blob, fileName);
  return { status: "downloaded" };
}
