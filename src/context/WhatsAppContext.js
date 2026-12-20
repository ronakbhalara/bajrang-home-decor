"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import toast from "react-hot-toast";
import { createSmallAccountPdf, createSmallEstimatePdf } from "@/lib/pdf";
import { toWhatsAppNumber } from "@/lib/phone";
import { getWhatsAppStatus, sendWhatsAppPdf } from "@/lib/whatsapp";

const WhatsAppContext = createContext(null);

export function WhatsAppProvider({ children }) {
  // null while it is not known yet.
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);

  const refresh = useCallback(
    () =>
      getWhatsAppStatus()
        .then((data) => {
          setStatus(data);
          setError("");
        })
        .catch((loadError) => setError(loadError.message)),
    [],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const send = useCallback(async (phoneNumber, createPdf) => {
    if (sendingRef.current) return;
    const phone = toWhatsAppNumber(phoneNumber);
    if (!phone) {
      toast.error(
        phoneNumber ? "Check the mobile number." : "Add the mobile number first.",
      );
      return;
    }

    sendingRef.current = true;
    setSending(true);
    const toastId = toast.loading("Preparing the PDF...");
    try {
      const pdf = await createPdf();
      toast.loading(`Sending to ${phoneNumber}...`, { id: toastId });
      await sendWhatsAppPdf(pdf, phone);
      toast.success(`PDF sent to ${phoneNumber} on WhatsApp.`, { id: toastId });
    } catch (sendError) {
      if (sendError?.disconnected) setStatus({ connected: false });
      toast.error(sendError?.message || "The PDF could not be sent.", {
        id: toastId,
        duration: 7000,
      });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }, []);

  const value = useMemo(
    () => ({
      status,
      error,
      refresh,
      setStatus,
      connected: Boolean(status?.connected),
      sending,
      sendEstimate: (estimate) =>
        send(estimate.customerPhone, () => createSmallEstimatePdf(estimate)),
      sendAccount: (content) =>
        send(content.party.phone, () => createSmallAccountPdf(content)),
    }),
    [status, error, refresh, sending, send],
  );

  return <WhatsAppContext value={value}>{children}</WhatsAppContext>;
}

export const useWhatsApp = () => useContext(WhatsAppContext);
