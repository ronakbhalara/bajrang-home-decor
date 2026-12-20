"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import ChangeLoginForm from "@/components/ChangeLoginForm";
import LetterheadWave from "@/components/LetterheadWave";
import PasswordField from "@/components/PasswordField";
import { useAuth } from "@/context/AuthContext";

const loginErrorMessage = (code) => {
  const messages = {
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/user-disabled": "This admin account has been disabled.",
    "auth/user-not-found": "No admin account exists for this email.",
    "auth/wrong-password": "The email or password is incorrect.",
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/too-many-requests":
      "Too many unsuccessful attempts. Please try again later.",
  };

  return messages[code] || "Unable to sign in. Please try again.";
};

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, refreshSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [changing, setChanging] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/admin/estimate");
    }
  }, [loading, router, user]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Email and password are required.");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const result = await response.json();

      if (!response.ok) {
        toast.error(result.error || "Unable to sign in. Please try again.");
        return;
      }

      const authenticated = await refreshSession();
      if (!authenticated) {
        toast.error("Login succeeded, but the session could not be restored.");
        return;
      }

      setPassword("");
      router.replace("/admin/estimate");
    } catch (loginError) {
      toast.error(loginErrorMessage(loginError.code));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="page-loading page-loading-full">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-brand">
          <img src="/brand-logo.png" alt="" width="184" height="164" />
          <img
            src="/brand-name.svg"
            alt="બજરંગ હોમ ડેકોર"
            width="452"
            height="82"
          />
        </div>

        {changing ? (
          <ChangeLoginForm
            initialEmail={email}
            onDone={(newEmail) => {
              setEmail(newEmail);
              setPassword("");
              setChanging(false);
            }}
            onCancel={() => setChanging(false)}
          />
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <h1>Admin login</h1>

            <div className="field">
              <label htmlFor="email">Email address</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                disabled={submitting}
              />
            </div>

            <PasswordField
              id="password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              disabled={submitting}
            />

            <button
              className="button primary login-submit"
              type="submit"
              disabled={submitting}
            >
              {submitting ? "Logging in..." : "Log in"}
            </button>
            <button
              className="login-link"
              type="button"
              onClick={() => setChanging(true)}
              disabled={submitting}
            >
              Change email or password
            </button>
          </form>
        )}
      </section>

      <div className="login-foot" aria-hidden="true">
        <LetterheadWave />
      </div>
    </main>
  );
}
