"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { callApi } from "@/lib/api";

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
