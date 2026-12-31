"use client";

import { useState } from "react";
import { ArrowLeft, Plus, Printer, Save, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import GujaratiInput from "@/components/GujaratiInput";
import SketchPad from "@/components/SketchPad";
import { FOLLOW_UP_TYPES, MAX_PRODUCTS, saveFollowUp } from "@/lib/follow-ups";
import { getToday } from "@/lib/format";
import { toWhatsAppNumber } from "@/lib/phone";

const createProduct = (name = "") => ({ id: crypto.randomUUID(), name });

// Adds a follow up, or changes `followUp`.
export default function FollowUpForm({ followUp, type, onPrint, onClose }) {
  const [form, setForm] = useState(() => ({
    type: followUp?.type || type,
    customerName: followUp?.customerName || "",
    customerPhone: followUp?.customerPhone || "",
    address: followUp?.address || "",
    date: followUp?.date || getToday(),
    followUpDate: followUp?.followUpDate || "",
  }));
  const [products, setProducts] = useState(() =>
    followUp?.products?.length
      ? followUp.products.map(createProduct)
      : [createProduct()],
  );
  const [sketch, setSketch] = useState(followUp?.sketch || []);
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);

  const setField = (field, value) => {
    setChanged(true);
    setForm((current) => ({ ...current, [field]: value }));
  };
  const updateProducts = (next) => {
    setChanged(true);
    setProducts(next);
  };

  const getRecord = () => ({
    ...form,
    customerName: form.customerName.trim(),
    customerPhone: form.customerPhone.trim(),
    address: form.address.trim(),
    products: products.map(({ name }) => name.trim()).filter(Boolean),
    sketch,
  });

  const handleSave = async (event) => {
    event.preventDefault();
    const record = getRecord();
    if (!record.customerName) return toast.error("Enter the customer name.");
    if (record.customerPhone && !toWhatsAppNumber(record.customerPhone)) {
      return toast.error("Enter a valid 10-digit mobile number.");
    }
    if (!record.date) return toast.error("Choose the date.");
    if (!record.followUpDate) return toast.error("Choose the Follow Up date.");

    setSaving(true);
    try {
      await saveFollowUp(followUp?.id, record);
      toast.success("Follow up saved.");
      onClose(record.type);
    } catch (error) {
      toast.error(error?.message || "The follow up could not be saved.");
      setSaving(false);
    }
  };

  const handleBack = () => {
    if (changed && !window.confirm("Leave without saving?")) return;
    onClose(form.type);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <button type="button" className="follow-back" onClick={handleBack}>
            <ArrowLeft size={18} />
            Back to list
          </button>
          <h1>{followUp ? "Edit follow up" : "New follow up"}</h1>
        </div>
        <button
          type="button"
          className="button secondary"
          onClick={() => onPrint(getRecord())}
        >
          <Printer size={18} />
          Print
        </button>
      </div>

      {/* Enter in a field must not save the form by itself. */}
      <form
        className="bill-sheet"
        onSubmit={handleSave}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target.tagName === "INPUT") {
            event.preventDefault();
          }
        }}
      >
        <div className="follow-fields">
          <div className="field">
            <label htmlFor="followName">Customer name</label>
            <GujaratiInput
              id="followName"
              value={form.customerName}
              onChange={(value) => setField("customerName", value)}
              placeholder="Enter customer name"
              maxLength={100}
            />
          </div>
          <div className="field">
            <label htmlFor="followPhone">Mobile no.</label>
            <input
              id="followPhone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={form.customerPhone}
              onChange={(event) => setField("customerPhone", event.target.value)}
              placeholder="Enter mobile number"
              maxLength={20}
            />
          </div>
          <div className="field">
            <label htmlFor="followType">Type</label>
            <select
              id="followType"
              value={form.type}
              onChange={(event) => setField("type", event.target.value)}
            >
              {FOLLOW_UP_TYPES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="field is-full">
            <label htmlFor="followAddress">Address</label>
            <GujaratiInput
              multiline
              id="followAddress"
              value={form.address}
              onChange={(value) => setField("address", value)}
              placeholder="Enter address"
              maxLength={200}
              rows={1}
            />
          </div>
          <div className="field">
            <label htmlFor="followDateToday">Date</label>
            <input
              id="followDateToday"
              type="date"
              value={form.date}
              onChange={(event) => setField("date", event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="followUpDate">Follow Up date</label>
            <input
              id="followUpDate"
              type="date"
              value={form.followUpDate}
              onChange={(event) => setField("followUpDate", event.target.value)}
            />
          </div>
        </div>

        <div className="items-table-wrap">
          <table className="items-table follow-products">
            <thead>
              <tr>
                <th>No.</th>
                <th>Product</th>
                <th className="action-cell">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.map((product, index) => (
                <tr key={product.id}>
                  <td className="number-cell">{index + 1}</td>
                  <td className="description-cell">
                    <GujaratiInput
                      value={product.name}
                      onChange={(name) =>
                        updateProducts(
                          products.map((item) =>
                            item.id === product.id ? { ...item, name } : item,
                          ),
                        )
                      }
                      placeholder="Type a product, e.g. sofa"
                      aria-label={`Product ${index + 1}`}
                      maxLength={100}
                    />
                  </td>
                  <td className="action-cell">
                    <button
                      type="button"
                      className="remove-row"
                      onClick={() =>
                        updateProducts(products.filter((item) => item.id !== product.id))
                      }
                      disabled={products.length === 1}
                      aria-label={`Remove product ${index + 1}`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="add-item-button"
            onClick={() => updateProducts([...products, createProduct()])}
            disabled={products.length >= MAX_PRODUCTS}
          >
            <Plus size={18} />
            Add product
          </button>
        </div>

        <div className="image-upload-section">
          <div className="section-heading">
            <div>
              <h2>Sketch</h2>
              <p>Draw here. It is printed on the same page, below the products.</p>
            </div>
          </div>
          <SketchPad
            strokes={sketch}
            onChange={(strokes) => {
              setChanged(true);
              setSketch(strokes);
            }}
          />
        </div>

        <div className="form-actions">
          <button type="submit" className="button primary save-button" disabled={saving}>
            <Save size={18} />
            {saving ? "Saving..." : "Save follow up"}
          </button>
        </div>
      </form>
    </>
  );
}
