"use client";

import toast from "react-hot-toast";
import {
  createAccountPdf,
  createEmployeeReportPdf,
  createEstimatePdf,
  createExpenseReportPdf,
  createFollowUpPdf,
  downloadBlob,
} from "@/lib/pdf";

// iPhones and iPads add their own margins, web address and page number to a
// printed web page, which makes the bill small. A PDF is printed as it is.
// An iPad calls itself a Mac, but a Mac has no touch screen.
const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

export const printEstimate = (estimate, printPage) =>
  print(() => createEstimatePdf(estimate, { forPrint: true }), printPage);

export const printAccount = (content, printPage) =>
  print(() => createAccountPdf(content, { forPrint: true }), printPage);

export const printFollowUp = (followUp, printPage) =>
  print(() => createFollowUpPdf(followUp, { forPrint: true }), printPage);

export const printExpenseReport = (report, pages, printPage) =>
  print(() => createExpenseReportPdf(report, pages), printPage);

export const printEmployeeReport = (report, pages, printPage) =>
  print(() => createEmployeeReportPdf(report, pages), printPage);

async function print(createPdf, printPage) {
  if (!isAppleMobile()) {
    printPage();
    return;
  }

  const toastId = toast.loading("Preparing the print...");
  try {
    const { blob, fileName } = await createPdf();
    const shareData = {
      files: [new File([blob], fileName, { type: "application/pdf" })],
    };
    if (!navigator.canShare?.(shareData)) {
      downloadBlob(blob, fileName);
      toast.success("PDF downloaded. Open it to print.", { id: toastId });
      return;
    }

    const openSheet = async () => {
      toast("Choose Print in the list.", {
        id: toastId,
        duration: 6000,
        icon: null,
      });
      try {
        await navigator.share(shareData);
        toast.dismiss(toastId);
      } catch (error) {
        if (error?.name === "AbortError") {
          toast.dismiss(toastId);
          return;
        }
        // Safari only opens the list shortly after a tap, and a bill with many
        // photos can take longer than that to prepare.
        toast(
          <button type="button" className="toast-link" onClick={openSheet}>
            Print is ready. Tap here.
          </button>,
          { id: toastId, duration: 30000, icon: null },
        );
      }
    };
    await openSheet();
  } catch (error) {
    toast.error(error?.message || "The print could not be prepared.", {
      id: toastId,
    });
  }
}
