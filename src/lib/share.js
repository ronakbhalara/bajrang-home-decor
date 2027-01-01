"use client";

import toast from "react-hot-toast";
import {
  shareAccountPdf,
  shareEmployeeReportPdf,
  shareEstimatePdf,
  shareExpenseReportPdf,
} from "@/lib/pdf";
import { toWhatsAppNumber } from "@/lib/phone";

// Contacts are easiest to find by the plain 10-digit number in India.
const copyNumber = async (phone) => {
  try {
    await navigator.clipboard.writeText(phone.replace(/^91(?=\d{10}$)/, ""));
    return true;
  } catch {
    return false;
  }
};

export const shareOnWhatsApp = (estimate) =>
  share(estimate.customerPhone, () => shareEstimatePdf(estimate));

export const shareAccountOnWhatsApp = (content) =>
  share(content.party.phone, () => shareAccountPdf(content));

// A report has no number of its own, so the chat is chosen in the share list.
export const shareExpenseReportOnWhatsApp = (report, pages) =>
  share("", () => shareExpenseReportPdf(report, pages));

export const shareEmployeeReportOnWhatsApp = (report, pages) =>
  share(report.phone, () => shareEmployeeReportPdf(report, pages));

async function share(phoneNumber, sharePdf) {
  const phone = toWhatsAppNumber(phoneNumber);
  if (phoneNumber && !phone) {
    toast.error("Check the mobile number.");
    return;
  }

  const toastId = toast.loading("Preparing the PDF...");
  const offerChat = (message, openChat) =>
    toast(
      <span>
        {message}
        <button
          type="button"
          className="toast-link"
          onClick={() => {
            openChat();
            toast.dismiss(toastId);
          }}
        >
          Open chat and download PDF
        </button>
      </span>,
      { id: toastId, duration: 12000, icon: null },
    );

  try {
    if (phone && (await copyNumber(phone))) {
      toast.loading("Number copied. Paste it in WhatsApp's search.", {
        id: toastId,
      });
    }
    const { status, openChat, send } = await sharePdf();

    if (status === "shared") {
      toast.success("PDF shared.", { id: toastId });
    } else if (status === "waiting") {
      toast(
        <button
          type="button"
          className="toast-link"
          onClick={() => {
            toast.dismiss(toastId);
            send();
          }}
        >
          PDF is ready. Tap to send.
        </button>,
        { id: toastId, duration: 30000, icon: null },
      );
    } else if (status === "unavailable") {
      offerChat("This browser cannot share files.", openChat);
    } else if (status === "cancelled" && openChat) {
      offerChat("Contact not in the WhatsApp list?", openChat);
    } else if (status === "downloaded") {
      toast.success("PDF downloaded. Attach it in WhatsApp.", { id: toastId });
    } else {
      toast.dismiss(toastId);
    }
  } catch (error) {
    toast.error(error?.message || "The PDF could not be shared.", {
      id: toastId,
    });
  }
}
