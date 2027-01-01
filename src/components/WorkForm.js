"use client";

import { useState } from "react";
import { ArrowLeft, Pencil, Plus, Save, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import GujaratiInput from "@/components/GujaratiInput";
import SketchPad from "@/components/SketchPad";
import { callApi } from "@/lib/api";
import {
  calculateItemAmount,
  formatCurrency,
  getQuantityNumber,
  getToday,
  serializeQuantity,
} from "@/lib/format";
import { getLines } from "@/lib/employees";
import { MAX_WORK_ITEMS, MAX_WORK_LINES } from "@/lib/record-schema";

const createLine = (line) => ({
  id: crypto.randomUUID(),
  quantity: line?.quantity ?? "",
  rate: line?.rate ?? "",
});

const createRow = (item) => ({
  id: crypto.randomUUID(),
  description: item?.description || "",
  sketch: item?.sketch || [],
  lines: item ? getLines(item).map(createLine) : [createLine()],
});

const isBlankLine = (line) => line.quantity === "" && line.rate === "";

const isBlank = (row) =>
  !row.description.trim() && !row.sketch.length && row.lines.every(isBlankLine);

const getAmount = (line) => calculateItemAmount(line.quantity, line.rate);

// Added in paise, so that no fraction is lost.
const sumLines = (lines) =>
  lines.reduce((sum, line) => sum + Math.round(getAmount(line) * 100), 0) / 100;

// Adds the work of one bill, or changes `work`.
export default function WorkForm({ employee, work, onClose, onSaved }) {
  const [billNumber, setBillNumber] = useState(work?.billNumber || "");
  const [date, setDate] = useState(work?.date || getToday());
  const [rows, setRows] = useState(() => work?.items.map(createRow) || [createRow()]);
  // The ids of the rows whose drawing area is open.
  const [drawing, setDrawing] = useState(
    () => new Set(rows.filter((row) => row.sketch.length).map((row) => row.id)),
  );
  const [saving, setSaving] = useState(false);
  const [changed, setChanged] = useState(false);

  const updateRows = (next) => {
    setChanged(true);
    setRows(next);
  };
  const updateRow = (id, field, value) =>
    updateRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row)),
    );

  const updateLines = (row, lines) => updateRow(row.id, "lines", lines);
  const updateLine = (row, id, field, value) =>
    updateLines(
      row,
      row.lines.map((line) => (line.id === id ? { ...line, [field]: value } : line)),
    );

  const total = sumLines(rows.flatMap((row) => row.lines));

  const handleSave = async (event) => {
    event.preventDefault();
    // Lines and rows left empty are not saved.
    const filled = rows
      .filter((row) => !isBlank(row))
      .map((row) => ({ ...row, lines: row.lines.filter((line) => !isBlankLine(line)) }));
    const isIncomplete = filled.some(
      (row) =>
        (!row.description.trim() && !row.sketch.length) ||
        !row.lines.length ||
        row.lines.some(
          (line) =>
            getQuantityNumber(line.quantity) <= 0 ||
            line.rate === "" ||
            Number(line.rate) < 0,
        ),
    );
    const error =
      (!billNumber.trim() && "Enter the bill number.") ||
      (!date && "Choose the date.") ||
      ((!filled.length || isIncomplete) &&
        "Every row needs a description or a drawing, a qty and a rate.");
    if (error) {
      toast.error(error);
      return;
    }

    setSaving(true);
    try {
      await callApi("saveWork", {
        id: work?.id,
        record: {
          employeeId: employee.id,
          date,
          billNumber: billNumber.trim(),
          items: filled.map((row) => ({
            description: row.description.trim(),
            sketch: row.sketch,
            lines: row.lines.map((line) => ({
              quantity: serializeQuantity(line.quantity),
              rate: Number(line.rate),
              amount: getAmount(line),
            })),
          })),
        },
      });
      toast.success("Work saved.");
      onSaved();
    } catch (saveError) {
      toast.error(saveError?.message || "The work could not be saved.");
      setSaving(false);
    }
  };

  const handleBack = () => {
    if (changed && !window.confirm("Leave without saving?")) return;
    onClose();
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <button type="button" className="follow-back" onClick={handleBack}>
            <ArrowLeft size={18} />
            Back
          </button>
          <h1>
            {work ? "Edit work" : "Add work"}: {employee.name}
          </h1>
        </div>
      </div>

      {/* Enter in a field must not save the form by itself. */}
      <form
        className="bill-sheet"
        noValidate
        onSubmit={handleSave}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target.tagName === "INPUT") {
            event.preventDefault();
          }
        }}
      >
        <div className="follow-fields">
          <div className="field">
            <label htmlFor="workBill">Bill number</label>
            <input
              id="workBill"
              autoComplete="off"
              value={billNumber}
              onChange={(event) => {
                setChanged(true);
                setBillNumber(event.target.value);
              }}
              maxLength={50}
              autoFocus={!work}
            />
          </div>
          <div className="field">
            <label htmlFor="workDate">Date</label>
            <input
              id="workDate"
              type="date"
              value={date}
              onChange={(event) => {
                setChanged(true);
                setDate(event.target.value);
              }}
            />
          </div>
        </div>

        {rows.map((row, index) => (
          <fieldset className="work-row" key={row.id}>
            <legend>Row {index + 1}</legend>
            <div className="field">
              <label htmlFor={`note-${row.id}`}>Description</label>
              <GujaratiInput
                multiline
                id={`note-${row.id}`}
                value={row.description}
                onChange={(value) => updateRow(row.id, "description", value)}
                placeholder="Write the description"
                maxLength={500}
                rows={2}
              />
            </div>
            {drawing.has(row.id) ? (
              <SketchPad
                strokes={row.sketch}
                onChange={(sketch) => updateRow(row.id, "sketch", sketch)}
              />
            ) : (
              <button
                type="button"
                className="add-item-button"
                onClick={() => setDrawing((current) => new Set(current).add(row.id))}
              >
                <Pencil size={18} />
                Draw
              </button>
            )}
            {row.lines.map((line, lineIndex) => (
              <div className="work-numbers" key={line.id}>
                <div className="field">
                  <label htmlFor={`qty-${line.id}`}>Qty</label>
                  <input
                    id={`qty-${line.id}`}
                    autoComplete="off"
                    maxLength={14}
                    value={line.quantity}
                    onChange={(event) =>
                      updateLine(row, line.id, "quantity", event.target.value)
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor={`rate-${line.id}`}>Rate</label>
                  <input
                    id={`rate-${line.id}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={line.rate}
                    onChange={(event) =>
                      updateLine(row, line.id, "rate", event.target.value)
                    }
                  />
                </div>
                <div className="work-amount">
                  <span>Amount</span>
                  <strong>{formatCurrency(getAmount(line))}</strong>
                </div>
                <button
                  type="button"
                  className="button danger"
                  onClick={() =>
                    updateLines(
                      row,
                      row.lines.filter(({ id }) => id !== line.id),
                    )
                  }
                  disabled={row.lines.length === 1}
                  aria-label={`Remove qty line ${lineIndex + 1} of row ${index + 1}`}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            <div className="work-row-foot">
              <button
                type="button"
                className="add-item-button"
                onClick={() => updateLines(row, [...row.lines, createLine()])}
                disabled={row.lines.length >= MAX_WORK_LINES}
              >
                <Plus size={18} />
                Add qty / rate
              </button>
              <span>
                Row {index + 1} total: <strong>{formatCurrency(sumLines(row.lines))}</strong>
              </span>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  if (!isBlank(row) && !window.confirm(`Remove row ${index + 1}?`)) return;
                  updateRows(rows.filter(({ id }) => id !== row.id));
                }}
                disabled={rows.length === 1}
              >
                <Trash2 size={18} />
                Remove row
              </button>
            </div>
          </fieldset>
        ))}

        <button
          type="button"
          className="add-item-button"
          onClick={() => updateRows([...rows, createRow()])}
          disabled={rows.length >= MAX_WORK_ITEMS}
        >
          <Plus size={18} />
          Add row
        </button>

        <p className="work-total">
          Total: <strong>{formatCurrency(total)}</strong>
        </p>

        <div className="form-actions">
          <button type="submit" className="button primary save-button" disabled={saving}>
            <Save size={18} />
            {saving ? "Saving..." : "Save work"}
          </button>
        </div>
      </form>
    </>
  );
}
