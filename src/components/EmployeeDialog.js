"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { Dialog } from "@/components/AccountDialogs";
import GujaratiInput from "@/components/GujaratiInput";
import { callApi } from "@/lib/api";
import { toWhatsAppNumber } from "@/lib/phone";

// Adds an employee, or changes `employee`.
export default function EmployeeDialog({ employee, onClose, onSaved }) {
  const [name, setName] = useState(employee?.name || "");
  const [phone, setPhone] = useState(employee?.phone || "");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const error =
      (!name.trim() && "Enter the employee's name.") ||
      (phone.trim() && !toWhatsAppNumber(phone) && "Enter a valid 10-digit mobile number.");
    if (error) {
      toast.error(error);
      return;
    }
    setSaving(true);
    try {
      const id = await callApi("saveEmployee", {
        id: employee?.id,
        record: { name: name.trim(), phone: phone.trim() },
      });
      toast.success("Employee saved.");
      onSaved(id);
    } catch (saveError) {
      toast.error(saveError?.message || "The employee could not be saved.");
      setSaving(false);
    }
  };

  return (
    <Dialog
      title={employee ? "Edit employee" : "Add employee"}
      saving={saving}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="dialog-grid">
        <div className="field is-full">
          <label htmlFor="employeeName">Employee name</label>
          <GujaratiInput
            id="employeeName"
            value={name}
            onChange={setName}
            maxLength={200}
            autoFocus
          />
        </div>
        <div className="field is-full">
          <label htmlFor="employeePhone">Mobile no. (optional)</label>
          <input
            id="employeePhone"
            type="tel"
            autoComplete="off"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={20}
          />
        </div>
      </div>
    </Dialog>
  );
}
