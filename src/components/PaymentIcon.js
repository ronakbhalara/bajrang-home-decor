/* eslint-disable @next/next/no-img-element */
import { getPaymentMode } from "@/lib/accounts";

// Also printed and drawn into PDFs, so it is a plain image with a fixed size.
export default function PaymentIcon({ mode, height = 15 }) {
  const paymentMode = getPaymentMode(mode);
  return paymentMode ? (
    <img
      className="payment-icon"
      src={paymentMode.icon}
      alt={paymentMode.label}
      style={{ width: height * 2.5, height }}
    />
  ) : null;
}
