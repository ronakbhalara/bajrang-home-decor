"use client";

/* eslint-disable @next/next/no-img-element */
import PaymentIcon from "@/components/PaymentIcon";
import { getPaymentMode } from "@/lib/accounts";
import {
  amountInWords,
  formatAmount,
  formatDate,
  formatQuantity,
} from "@/lib/format";

// Lines that fit on a page. The last page also needs room for the totals and
// the signature, and the first page of a statement for its summary.
const PAGE_ROWS = 22;
const CLOSING_ROWS = 8;
const SUMMARY_ROWS = 3;

const paginate = (rows, firstPageRows = PAGE_ROWS) => {
  const pages = [];
  let rest = rows;
  let space = firstPageRows;
  while (rest.length > space - CLOSING_ROWS) {
    // At least one line stays for the last page.
    const count = Math.min(space, rest.length - 1);
    pages.push(rest.slice(0, count));
    rest = rest.slice(count);
    space = PAGE_ROWS;
  }
  return [...pages, rest];
};

const rupees = (amount) => `₹ ${formatAmount(amount)}`;

// More credit than debit means the money is kept for the next bill.
const getBalanceLine = (balance) =>
  balance < 0
    ? { label: "Credit balance", amount: -balance }
    : { label: "Debit balance", amount: balance };

function Page({
  title,
  partyLabel,
  party,
  details,
  page = 1,
  pageCount = 1,
  note = "",
  signed = false,
  otherSignature = "",
  children,
}) {
  const isLast = page === pageCount;

  return (
    <section className="account-page">
      {/* The printed bill gives the letterhead and the frame; its fields and
          table are covered to make room for this document. */}
      <img className="bill-background" src="/bill-background.png" alt="" />
      <div className="account-cover is-top" />
      <div className="account-cover is-corner" />
      <div className="account-cover" />
      <img className="bill-background" src="/final-bill-overlay.png" alt="" />

      <div className="account-body">
        <h2 className="account-title">{title}</h2>
        <div className="account-head">
          <div className="account-party">
            <p className="account-label">{partyLabel}</p>
            <strong>{party.name}</strong>
            {party.address ? <p>{party.address}</p> : null}
            {party.phone ? <p>Mobile: {party.phone}</p> : null}
          </div>
          <dl className="account-details">
            {details.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {children}
      </div>

      {isLast ? (
        <div className="account-closing">
          <div className="account-closing-left">
            {note ? (
              <p className="account-note">
                <b>Note:</b> {note}
              </p>
            ) : null}
            {otherSignature ? (
              <p className="account-sign-line">{otherSignature}</p>
            ) : null}
          </div>
          <div className="account-sign">
            <p>For, BAJARANG HOME DECORE</p>
            <div>{signed ? <img src="/api/signature" alt="" /> : null}</div>
            <p className="account-sign-line">Authorised signatory</p>
          </div>
        </div>
      ) : null}
      {pageCount > 1 ? (
        <p className="account-page-number">
          {isLast ? "" : "Continued on the next page. "}
          Page {page} of {pageCount}
        </p>
      ) : null}
    </section>
  );
}

function Receipt({ content }) {
  const isCustomer = content.side === "customer";
  const balance = getBalanceLine(content.balance);
  const previous = getBalanceLine(content.previousBalance);

  return (
    <Page
      title={isCustomer ? "Payment receipt" : "Payment voucher"}
      partyLabel={isCustomer ? "Received from" : "Paid to"}
      party={content.party}
      details={[
        [isCustomer ? "Receipt no." : "Voucher no.", content.number],
        ["Date", formatDate(content.date)],
        ...(content.billNumber ? [["Bill no.", content.billNumber]] : []),
      ]}
      note={content.note}
      signed
      otherSignature={isCustomer ? "" : "Receiver's signature"}
    >
      <div className="receipt-amount">
        <div className="receipt-figure">
          <p>{isCustomer ? "Amount received" : "Amount paid"}</p>
          <strong>{rupees(content.amount)}/-</strong>
        </div>
        {getPaymentMode(content.mode) ? (
          <div className="receipt-mode">
            <p className="account-label">Paid by</p>
            <PaymentIcon mode={content.mode} height={36} />
          </div>
        ) : null}
      </div>
      <p className="receipt-words">
        <span className="account-label">Amount in words</span>
        {amountInWords(content.amount)}
      </p>

      <table className="account-lines is-summary">
        <thead>
          <tr>
            <th>Account summary</th>
            <th>Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{previous.label} before this payment</td>
            <td>{formatAmount(previous.amount)}</td>
          </tr>
          <tr>
            <td>{isCustomer ? "Amount received" : "Amount paid"}</td>
            <td>{formatAmount(content.amount)}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="is-balance">
            <td>{balance.label}</td>
            <td>{rupees(balance.amount)}/-</td>
          </tr>
        </tfoot>
      </table>
    </Page>
  );
}

function Statement({ content }) {
  const pages = paginate(content.rows, PAGE_ROWS - SUMMARY_ROWS);
  const balance = getBalanceLine(content.balance);

  return pages.map((rows, pageIndex) => (
    <Page
      key={pageIndex}
      title="Account statement"
      partyLabel={content.side === "customer" ? "Customer" : "Supplier"}
      party={content.party}
      details={[
        ["Statement date", formatDate(content.date)],
        ["From", formatDate(content.rows[0].date)],
        ["To", formatDate(content.rows.at(-1).date)],
      ]}
      page={pageIndex + 1}
      pageCount={pages.length}
    >
      {pageIndex === 0 ? (
        <dl className="statement-summary">
          <div>
            <dt>Total amount</dt>
            <dd>{rupees(content.billed)}</dd>
          </div>
          <div>
            <dt>Credit</dt>
            <dd>{rupees(content.paid)}</dd>
          </div>
          <div className="is-balance">
            <dt>{balance.label}</dt>
            <dd>{rupees(balance.amount)}</dd>
          </div>
        </dl>
      ) : null}
      <table className="account-lines is-statement">
        <thead>
          <tr>
            <th>Date</th>
            <th>Bill no.</th>
            <th>Amount</th>
            <th>Credit</th>
            <th>Debit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{formatDate(row.date)}</td>
              <td>{row.billNumber || "—"}</td>
              <td>{row.debit ? formatAmount(row.debit) : ""}</td>
              <td>
                {row.credit ? (
                  <div className="account-mode-amount">
                    <span>
                      <PaymentIcon mode={row.mode} />
                    </span>
                    <span>{formatAmount(row.credit)}</span>
                  </div>
                ) : null}
              </td>
              <td>{formatAmount(row.balance)}</td>
            </tr>
          ))}
        </tbody>
        {pageIndex === pages.length - 1 ? (
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              <td>{formatAmount(content.billed)}</td>
              <td>{formatAmount(content.paid)}</td>
              <td />
            </tr>
            <tr className="is-balance">
              <td colSpan={2}>{balance.label}</td>
              <td colSpan={3}>{rupees(balance.amount)}/-</td>
            </tr>
          </tfoot>
        ) : null}
      </table>
    </Page>
  ));
}

function Purchase({ content }) {
  const pages = paginate(content.items);
  const due = content.total - content.paidAmount;

  return pages.map((items, pageIndex) => {
    const start = pages
      .slice(0, pageIndex)
      .reduce((count, page) => count + page.length, 0);
    return (
      <Page
        key={pageIndex}
        title="Purchase bill"
        partyLabel="Supplier"
        party={content.party}
        details={[
          ["Purchase no.", content.number],
          ["Date", formatDate(content.date)],
        ]}
        page={pageIndex + 1}
        pageCount={pages.length}
        note={content.note}
      >
        <table className="account-lines is-purchase">
          <thead>
            <tr>
              <th>No.</th>
              <th>Description</th>
              <th>Qty / Unit</th>
              <th>Rate</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={index}>
                <td>{start + index + 1}</td>
                <td>{item.description}</td>
                <td>{formatQuantity(item.quantity)}</td>
                <td>{formatAmount(item.rate)}</td>
                <td>{formatAmount(item.amount)}</td>
              </tr>
            ))}
          </tbody>
          {pageIndex === pages.length - 1 ? (
            <tfoot>
              <tr>
                <td colSpan={4}>Total</td>
                <td>{formatAmount(content.total)}</td>
              </tr>
              {content.paidAmount ? (
                <tr>
                  <td colSpan={4}>Paid with purchase</td>
                  <td>
                    <div className="account-mode-amount">
                      <span>
                        <PaymentIcon mode={content.paidMode} />
                      </span>
                      <span>{formatAmount(content.paidAmount)}</span>
                    </div>
                  </td>
                </tr>
              ) : null}
              <tr className="is-balance">
                <td colSpan={4}>Debit on this purchase</td>
                <td>{rupees(due)}/-</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </Page>
    );
  });
}

const DOCUMENTS = { receipt: Receipt, statement: Statement, purchase: Purchase };

// The receipt, statement or purchase bill, for printing and for PDFs.
export default function AccountDocument({ content, isPdf = false }) {
  const Document = DOCUMENTS[content.type];
  return (
    <div className={isPdf ? "pdf-document" : "print-document"}>
      <Document content={content} />
    </div>
  );
}
