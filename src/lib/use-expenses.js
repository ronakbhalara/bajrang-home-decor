"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { callApi } from "@/lib/api";

// Asks first, then deletes the account. True when it was deleted.
export async function deleteExpenseAccount({ id, name }, count) {
  const entries = `${count} ${count === 1 ? "entry" : "entries"}`;
  if (
    !window.confirm(
      `Delete the account of ${name} and its ${entries}? This cannot be undone.`,
    )
  ) {
    return false;
  }
  try {
    await callApi("deleteExpenseAccount", { id });
    toast.success("Account deleted.");
    return true;
  } catch (error) {
    toast.error(error?.message || "The account could not be deleted.");
    return false;
  }
}

// The accounts and all their entries. `reload` reads them again after a change.
export function useExpenses() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    callApi("loadExpenses")
      .then((result) => {
        if (!active) return;
        setData(result);
        setFailed(false);
      })
      .catch((error) => {
        if (!active) return;
        setFailed(true);
        toast.error(error?.message || "The list could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [version]);

  return {
    data,
    failed,
    reload: () => setVersion((current) => current + 1),
  };
}
