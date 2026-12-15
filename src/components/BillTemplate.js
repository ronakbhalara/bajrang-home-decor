"use client";

/* eslint-disable @next/next/no-img-element */
import { forwardRef } from "react";
import { formatAmount } from "@/lib/format";

const ROW_COUNT = 23;

const formatBillDate = (date) => {
  if (!date) return "";
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}-${month}-${year}` : date;
};

const BillTemplate = forwardRef(function BillTemplate(
  {
    customerName = "",
    address = "",
    estimateNumber = "",
    date = "",
    items = [],
    grandTotal = 0,
    startIndex = 0,
  },
  ref,
) {
  const rows = Array.from({ length: ROW_COUNT }, (_, index) => items[index]);

  return (
    <section ref={ref} className="bill-template" aria-label="Estimate bill">
      <img className="bill-background" src="/bill-background.png" alt="" />

      <div className="bill-field bill-customer-name">{customerName}</div>
      <div className="bill-field bill-number">{estimateNumber}</div>
      <div className="bill-customer-address">
        <span className="bill-address-spacer" />
        {address}
      </div>
      <div className="bill-field bill-date">{formatBillDate(date)}</div>

      <div className="bill-items">
        {rows.map((item, index) => (
          <div className="bill-item-row" key={item?.id || `empty-${index}`}>
            <span>{item ? startIndex + index + 1 : ""}</span>
            <span>{item?.description || ""}</span>
            <span>{item ? formatAmount(item.quantity) : ""}</span>
            <span>{item ? formatAmount(item.rate) : ""}</span>
            <span>{item ? formatAmount(item.amount) : ""}</span>
          </div>
        ))}
      </div>

      <div className="bill-total">{formatAmount(grandTotal)}</div>
    </section>
  );
});

export default BillTemplate;
