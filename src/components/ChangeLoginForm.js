"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import PasswordField from "@/components/PasswordField";
import { MIN_PASSWORD_LENGTH, isEmail } from "@/lib/login-rules.mjs";

// Changes the email and password of the admin. `onDone` gets the email that is
// used to log in from now on.
export default function ChangeLoginForm({ initialEmail, onDone, onCancel }) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [saving, setSaving] = useState(false);

  const validate = () => {
    if (!isEmail(email.trim()) || !password) {
      return "Enter the current email and password.";
    }
    if (!newEmail.trim() && !newPassword) {
      return "Enter a new email or a new password.";
    }
    if (newEmail.trim() && !isEmail(newEmail.trim())) {
      return "The new email address is not valid.";
    }
    if (newPassword && newPassword.length < MIN_PASSWORD_LENGTH) {
      return `The new password needs at least ${MIN_PASSWORD_LENGTH} characters.`;
    }
    if (newPassword !== repeated) return "The two new passwords are different.";
    return "";
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const message = validate();
    if (message) {
      toast.error(message);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/change-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          newEmail: newEmail.trim(),
          newPassword,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        toast.error(result.error || "The login could not be changed.");
        return;
      }
      toast.success("Login changed. Log in with the new details.", {
        duration: 6000,
      });
      onDone(result.email);
    } catch {
      toast.error("The login could not be changed. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h1>Change email and password</h1>

      <div className="field">
        <label htmlFor="currentEmail">Current email</label>
        <input
          id="currentEmail"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="username"
          disabled={saving}
        />
      </div>
      <PasswordField
        id="currentPassword"
        label="Current password"
        value={password}
        onChange={setPassword}
        autoComplete="current-password"
        disabled={saving}
      />
      <div className="field">
        <label htmlFor="newEmail">New email (empty = no change)</label>
        <input
          id="newEmail"
          type="email"
          value={newEmail}
          onChange={(event) => setNewEmail(event.target.value)}
          autoComplete="off"
          disabled={saving}
        />
      </div>
      <PasswordField
        id="newPassword"
        label={`New password, ${MIN_PASSWORD_LENGTH} or more characters (empty = no change)`}
        value={newPassword}
        onChange={setNewPassword}
        autoComplete="new-password"
        disabled={saving}
      />
      <PasswordField
        id="repeatedPassword"
        label="New password again"
        value={repeated}
        onChange={setRepeated}
        autoComplete="new-password"
        disabled={saving}
      />

      <button
        className="button primary login-submit"
        type="submit"
        disabled={saving}
      >
        {saving ? "Saving..." : "Save"}
      </button>
      <button
        className="login-link"
        type="button"
        onClick={onCancel}
        disabled={saving}
      >
        Back to login
      </button>
    </form>
  );
}
