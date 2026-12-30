"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import GujaratiInput from "@/components/GujaratiInput";
import PaymentModeField from "@/components/PaymentModeField";
import PhoneInput from "@/components/PhoneInput";
import { movePayments, savePayment, savePurchase } from "@/lib/account-store";
import {
  calculateGrandTotal,
  calculateItemAmount,
  createEmptyItem,
  formatCurrency,
  getQuantityNumber,
  getToday,
  serializeQuantity,
  toAmount,
} from "@/lib/format";
import { getPhoneKey } from "@/lib/accounts";
import { toWhatsAppNumber } from "@/lib/phone";

export function Dialog({ title, wide = false, saving, onClose, onSubmit, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`camera-dialog account-dialog${wide ? " is-wide" : ""}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving) onSubmit();
        }}
      >
        <h2>{title}</h2>
        {children}
        <div className="camera-actions">
          <button
            type="button"
            className="button secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={saving}>
            <Save size={18} />
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function SupplierFields({ party, onChange, options }) {
  const set = (field) => (value) => onChange({ ...party, [field]: value });

  return (
    <>
      <div className="field">
        <label htmlFor="partyPhone">Mobile no.</label>
        <PhoneInput
          id="partyPhone"
          value={party.phone}
          onChange={set("phone")}
          options={options}
          onSelect={({ name, phone, address }) =>
            onChange({ name, phone, address })
          }
        />
      </div>
      <div className="field">
        <label htmlFor="partyName">Supplier name</label>
        <GujaratiInput
          id="partyName"
          value={party.name}
          onChange={set("name")}
        />
      </div>
      <div className="field">
        <label htmlFor="partyAddress">Shop name</label>
        <GujaratiInput
          id="partyAddress"
          value={party.address}
          onChange={set("address")}
        />
      </div>
    </>
  );
}

const EMPTY_PARTY = { name: "", phone: "", address: "" };

const trimParty = ({ name, phone, address }) => ({
  name: name.trim(),
  phone: phone.trim(),
  address: address.trim(),
});

const validateParty = ({ name, phone }) => {
  if (!toWhatsAppNumber(phone)) return "Enter a valid 10-digit mobile number.";
  return name.trim() ? "" : "Name is required.";
};

// Adds a payment to an account, or with `record` changes one.
export function PaymentDialog({ side, account, record, onClose, onSaved }) {
  const bills = account.rows.filter((row) => row.kind === "bill");
  const [amount, setAmount] = useState(record?.amount || "");
  const [date, setDate] = useState(record?.date || getToday());
  const [isDiscount, setIsDiscount] = useState(Boolean(record?.isDiscount));
  const [mode, setMode] = useState(record?.mode || "");
  // A supplier is paid for the whole account, so there is no bill to choose. For
  // a customer the newest bill is the likely one for a new payment.
  const hasBillChoice = side === "customer";
  const [billId, setBillId] = useState(
    record ? record.billId || "" : (hasBillChoice && bills.at(-1)?.id) || "",
  );
  const [note, setNote] = useState(record?.note || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const value = toAmount(amount);
    const error =
      (value <= 0 && "Enter the amount.") ||
      (!date && "Date is required.") ||
      (!isDiscount && !mode && "Choose Cash, Google Pay or Cheque.");
    if (error) {
      toast.error(error);
      return;
    }
    const due = toAmount(account.balance + (record?.amount || 0));
    if (
      value > due &&
      !window.confirm(
        `The debit balance is only ${formatCurrency(Math.max(due, 0))}. Save ${formatCurrency(value)} anyway?`,
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await savePayment(
        side,
        {
          ...trimParty(account.party),
          amount: value,
          date,
          note: note.trim(),
          mode: isDiscount ? "" : mode,
          isDiscount,
          billId,
          // Kept for when the bill is deleted.
          billNumber:
            bills.find(({ id }) => id === billId)?.billNumber ||
            (billId && record?.billNumber) ||
            "",
        },
        record?.id,
      );
      toast.success(isDiscount ? "Discount saved." : "Payment saved.");
      onSaved();
    } catch (saveError) {
      toast.error(saveError?.message || "The entry could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={`${record ? "Edit" : "Add"} payment: ${account.party.name}`}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <p className="dialog-balance">
        Debit balance: <strong>{formatCurrency(account.balance)}</strong>
      </p>
      <div className="dialog-grid">
        <div className="field">
          <label htmlFor="paymentAmount">Amount</label>
          <input
            id="paymentAmount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="paymentDate">Date</label>
          <input
            id="paymentDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <label className="dialog-checkbox is-full">
          <input
            type="checkbox"
            checked={isDiscount}
            onChange={(event) => setIsDiscount(event.target.checked)}
          />
          <span>Is discount</span>
        </label>
        <PaymentModeField
          value={isDiscount ? "" : mode}
          onChange={setMode}
          name="paymentMode"
          disabled={isDiscount}
        />
        {hasBillChoice ? (
          <div className="field">
            <label htmlFor="paymentBill">For bill no.</label>
            <select
              id="paymentBill"
              value={billId}
              onChange={(event) => setBillId(event.target.value)}
            >
              <option value="">No bill no.</option>
              {record?.billId &&
              !bills.some(({ id }) => id === record.billId) ? (
                <option value={record.billId}>{record.billNumber}</option>
              ) : null}
              {[...bills].reverse().map((bill) => (
                <option key={bill.id} value={bill.id}>
                  {bill.billNumber} ({formatCurrency(bill.debit)})
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="field is-full">
          <label htmlFor="paymentNote">Note (optional)</label>
          <GujaratiInput id="paymentNote" value={note} onChange={setNote} />
        </div>
      </div>
    </Dialog>
  );
}

const isBlank = (item) =>
  !item.description.trim() && item.quantity === "" && item.rate === "";

export function PurchaseDialog({ account, record, options, onClose, onSaved }) {
  const [party, setParty] = useState(() =>
    record
      ? { name: record.name, phone: record.phone, address: record.address }
      : account?.party || EMPTY_PARTY,
  );
  const [date, setDate] = useState(record?.date || getToday());
  const [items, setItems] = useState(() =>
    record?.items?.length
      ? record.items.map((item) => ({ ...item, id: crypto.randomUUID() }))
      : [createEmptyItem()],
  );
  const [paidAmount, setPaidAmount] = useState(record?.paidAmount || "");
  const [paidMode, setPaidMode] = useState(record?.paidMode || "");
  const [note, setNote] = useState(record?.note || "");
  const [saving, setSaving] = useState(false);
  const total = calculateGrandTotal(items);
  const paid = toAmount(paidAmount);
  // What is paid now comes off everything owed to this supplier, so the balance
  // before this purchase counts too.
  const partyKey = getPhoneKey(party.phone);
  const savedBalance =
    (partyKey && options.find(({ key }) => key === partyKey)?.balance) || 0;
  const ownBalance =
    record && getPhoneKey(record.phone) === partyKey
      ? record.total - (record.paidAmount || 0)
      : 0;
  const previousBalance = toAmount(savedBalance - ownBalance);
  const due = toAmount(previousBalance + total);
  const balance = toAmount(due - paid);

  const updateItem = (id, field, value) =>
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, [field]: value } : item,
      ),
    );

  const submit = async () => {
    const filled = items.filter((item) => !isBlank(item));
    const hasInvalidItem = filled.some(
      (item) =>
        !item.description.trim() ||
        getQuantityNumber(item.quantity) <= 0 ||
        item.rate === "" ||
        Number(item.rate) < 0,
    );
    const error =
      validateParty(party) ||
      (!date && "Date is required.") ||
      ((!filled.length || hasInvalidItem) &&
        "Every item needs a description, a quantity such as 2 or 2 mt, and a valid rate.") ||
      (paid < 0 && "The paid amount cannot be negative.") ||
      (paid > 0 && !paidMode && "Choose Cash, Google Pay or Cheque.");
    if (error) {
      toast.error(error);
      return;
    }
    if (
      paid > 0 &&
      balance < 0 &&
      !window.confirm(
        `The total debit is only ${formatCurrency(Math.max(due, 0))}. Save ${formatCurrency(paid)} as paid anyway?`,
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      const purchase = {
        ...trimParty(party),
        date,
        items: filled.map(({ description, quantity, rate }) => ({
          description: description.trim(),
          quantity: serializeQuantity(quantity),
          rate: Number(rate),
          amount: calculateItemAmount(quantity, rate),
        })),
        total,
        paidAmount: paid,
        paidMode: paid ? paidMode : "",
        note: note.trim(),
      };
      await savePurchase(purchase, record?.id);
      if (record) {
        await movePayments("supplier", record.phone, purchase.phone).catch(
          () => {
            toast.error(
              "The purchase was saved, but the payments are still under the old mobile number.",
            );
          },
        );
      }
      toast.success("Purchase saved.");
      onSaved();
    } catch (saveError) {
      toast.error(saveError?.message || "The purchase could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={record ? "Edit purchase" : "New purchase"}
      wide
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="dialog-grid">
        <SupplierFields
          party={party}
          onChange={setParty}
          options={options}
        />
        <div className="field">
          <label htmlFor="purchaseDate">Date</label>
          <input
            id="purchaseDate"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
      </div>

      <table className="items-table">
        <thead>
          <tr>
            <th>No.</th>
            <th>Description</th>
            <th>Qty / Unit</th>
            <th>Rate</th>
            <th>Amount</th>
            <th className="action-cell">
              <span className="sr-only">Remove</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={item.id}>
              <td className="number-cell">{index + 1}</td>
              <td className="description-cell">
                <GujaratiInput
                  value={item.description}
                  onChange={(value) =>
                    updateItem(item.id, "description", value)
                  }
                  placeholder="Type an item, e.g. foam"
                  aria-label={`Item ${index + 1} description`}
                />
              </td>
              <td data-label="Qty / Unit">
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={14}
                  placeholder="2 mt"
                  aria-label={`Item ${index + 1} quantity and unit`}
                  value={item.quantity}
                  onChange={(event) =>
                    updateItem(item.id, "quantity", event.target.value)
                  }
                />
              </td>
              <td data-label="Rate">
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  aria-label={`Item ${index + 1} rate`}
                  value={item.rate}
                  onChange={(event) =>
                    updateItem(item.id, "rate", event.target.value)
                  }
                />
              </td>
              <td className="amount-cell" data-label="Amount">
                {formatCurrency(calculateItemAmount(item.quantity, item.rate))}
              </td>
              <td className="action-cell">
                <button
                  type="button"
                  className="remove-row"
                  onClick={() =>
                    setItems((current) =>
                      current.filter(({ id }) => id !== item.id),
                    )
                  }
                  disabled={items.length === 1}
                  aria-label={`Remove item ${index + 1}`}
                >
                  <Trash2 size={18} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="grand-total">
            <td colSpan={3} className="add-item-cell">
              <button
                type="button"
                className="add-item-button"
                onClick={() =>
                  setItems((current) => [...current, createEmptyItem()])
                }
              >
                <Plus size={18} />
                Add item
              </button>
            </td>
            <th scope="row">TOTAL</th>
            <td className="grand-total-amount">
              <strong>{formatCurrency(total)}</strong>
            </td>
            <td className="action-cell" />
          </tr>
        </tfoot>
      </table>

      <div className="dialog-grid">
        <div className="field">
          <label htmlFor="paidAmount">Paid now</label>
          <input
            id="paidAmount"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            placeholder="0"
            value={paidAmount}
            onChange={(event) => setPaidAmount(event.target.value)}
          />
        </div>
        <PaymentModeField
          value={paidMode}
          onChange={setPaidMode}
          name="paidMode"
        />
        <div className="field is-full">
          <label htmlFor="purchaseNote">Note (optional)</label>
          <GujaratiInput id="purchaseNote" value={note} onChange={setNote} />
        </div>
      </div>
      <dl className="purchase-balance">
        <div>
          <dt>{previousBalance < 0 ? "Earlier credit" : "Earlier debit"}</dt>
          <dd>{formatCurrency(Math.abs(previousBalance))}</dd>
        </div>
        <div>
          <dt>This purchase</dt>
          <dd>{formatCurrency(total)}</dd>
        </div>
        <div>
          <dt>Paid now</dt>
          <dd>{formatCurrency(paid)}</dd>
        </div>
        <div className="is-balance">
          <dt>{balance < 0 ? "Total credit" : "Total debit"}</dt>
          <dd>{formatCurrency(Math.abs(balance))}</dd>
        </div>
      </dl>
    </Dialog>
  );
}
