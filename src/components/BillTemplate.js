"use client";

/* eslint-disable @next/next/no-img-element */
import { forwardRef } from "react";
import PaymentIcon from "@/components/PaymentIcon";
import { formatAmount, formatQuantity } from "@/lib/format";

export const ROW_COUNT = 26;

const formatBillDate = (date) => {
  if (!date) return "";
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}-${month}-${year}` : date;
};

// On a final bill, what was not filled in stays empty instead of showing 0.
const formatCell = (value, format, isFinalBill) =>
  isFinalBill && !value ? "" : format(value);

const BillTemplate = forwardRef(function BillTemplate(
  {
    customerName = "",
    customerPhone = "",
    address = "",
    estimateNumber = "",
    date = "",
    rows = [],
    total = 0,
    pageLines = [],
    summary = [],
    isFinalBill = false,
  },
  ref,
) {
  // The page totals and the summary take the last rows, right above the total.
  const lines = Array.from(
    { length: ROW_COUNT - pageLines.length - summary.length },
    (_, index) => rows[index],
  );

  return (
    <section ref={ref} className="bill-template" aria-label="Estimate bill">
      <img
        className="bill-background"
        src={isFinalBill ? "/final-bill-background.png" : "/bill-background.png"}
        alt=""
      />
      {/* The logo watermark and grey texture of the final bill. */}
      {isFinalBill ? (
        <img className="bill-background" src="/final-bill-overlay.png" alt="" />
      ) : null}

      <div
        className={`bill-field bill-customer-name${customerName.length > 34 ? " is-long" : ""}`}
      >
        {customerName}
      </div>
      <div
        className={`bill-field bill-number${estimateNumber.length > 9 ? " is-long" : ""}`}
      >
        {estimateNumber}
      </div>
      <div
        className={`bill-customer-address${address.length > 85 ? " is-long" : ""}`}
      >
        <span className="bill-address-spacer" />
        {address}
      </div>
      <div className="bill-field bill-date">{formatBillDate(date)}</div>
      <div
        className={`bill-field bill-customer-phone${customerPhone.length > 12 ? " is-long" : ""}`}
      >
        {customerPhone}
      </div>

      <div className="bill-items">
        {lines.map((row, index) => {
          if (row?.type === "heading" || row?.type === "total") {
            const isTotal = row.type === "total";
            return (
              <div className={`bill-item-row is-${row.type}`} key={index}>
                <span />
                <span>{row.name}</span>
                <span />
                <span>{isTotal ? "Total" : ""}</span>
                <span>
                  {isTotal
                    ? formatCell(row.amount, formatAmount, isFinalBill)
                    : ""}
                </span>
              </div>
            );
          }

          const item = row?.item;
          const quantity = item
            ? formatCell(item.quantity, formatQuantity, isFinalBill)
            : "";
          return (
            <div className="bill-item-row" key={index}>
              <span>{row?.number}</span>
              <span>{item?.description}</span>
              <span className={quantity.length > 10 ? "is-long" : undefined}>
                {quantity}
              </span>
              <span>
                {item ? formatCell(item.rate, formatAmount, isFinalBill) : ""}
              </span>
              <span>
                {item ? formatCell(item.amount, formatAmount, isFinalBill) : ""}
              </span>
            </div>
          );
        })}
        {pageLines.map(({ name, amount }) => (
          <div className="bill-item-row is-total" key={name}>
            <span />
            <span>{name}</span>
            <span />
            <span>Total</span>
            <span>{formatAmount(amount)}</span>
          </div>
        ))}
        {summary.map(({ label, amount, mode }) => (
          <div className="bill-item-row" key={label}>
            <span />
            <span />
            <span>
              <PaymentIcon mode={mode} />
            </span>
            <span>{label}</span>
            <span>{formatAmount(amount)}</span>
          </div>
        ))}
      </div>

      <div className="bill-total">
        {total === null ? "" : `${formatAmount(total)}/-`}
      </div>
      {isFinalBill ? (
        <img className="bill-signature" src="/api/signature" alt="" />
      ) : null}
    </section>
  );
});

export default BillTemplate;
