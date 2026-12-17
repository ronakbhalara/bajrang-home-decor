"use client";

import { useEffect, useState } from "react";
import EstimateForm from "@/components/EstimateForm";
import { getEstimate } from "@/lib/firestore";

export default function EstimateRoute({ estimateId, view, finalBill }) {
  const [result, setResult] = useState({
    estimateId: estimateId || null,
    estimate: null,
    loading: Boolean(estimateId),
    error: "",
  });

  const loading =
    Boolean(estimateId) &&
    (result.estimateId !== estimateId || result.loading);
  const estimate =
    estimateId && result.estimateId === estimateId ? result.estimate : null;
  const error =
    estimateId && result.estimateId === estimateId ? result.error : "";

  useEffect(() => {
    if (!estimateId) return;

    let active = true;
    getEstimate(estimateId)
      .then((data) => {
        if (active) {
          setResult({
            estimateId,
            estimate: data,
            loading: false,
            error: "",
          });
        }
      })
      .catch((loadError) => {
        if (active) {
          setResult({
            estimateId,
            estimate: null,
            loading: false,
            error: loadError?.message || "Estimate not found.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [estimateId]);

  if (loading) {
    return (
      <div className="page-loading">
        <div className="spinner" role="status" aria-label="Loading" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="empty-state">
        <h2>Unable to open estimate</h2>
        <p>{error}</p>
      </div>
    );
  }

  const mode = view ? "view" : estimateId ? "edit" : "create";

  // Next.js keeps the form of a page that was left. The save time in the key
  // starts it again when the estimate was saved somewhere else since then.
  return (
    <EstimateForm
      key={[
        estimateId || "new",
        mode,
        finalBill,
        estimate?.updatedAt?.toMillis?.(),
      ].join("-")}
      initialEstimate={estimate}
      mode={mode}
      finalBill={finalBill}
    />
  );
}
