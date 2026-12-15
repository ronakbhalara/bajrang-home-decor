"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Edit3,
  Eye,
  Printer,
  Search,
  Share2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import EstimateDocument from "@/components/EstimateDocument";
import {
  deleteEstimate,
  getCachedEstimates,
  listEstimates,
} from "@/lib/firestore";
import { formatCurrency } from "@/lib/format";
import {
  downloadEstimatePdf,
  waitForImages,
} from "@/lib/pdf";
import { toWhatsAppNumber } from "@/lib/phone";
import { shareOnWhatsApp } from "@/lib/share";
import { deleteEstimateImage } from "@/lib/storage";

const getDateLabel = (estimate) => {
  // Same day-month-year order as the printed bill.
  if (estimate.date) return estimate.date.split("-").reverse().join("-");
  const date = estimate.createdAt?.toDate?.();
  return date
    ? date.toISOString().slice(0, 10).split("-").reverse().join("-")
    : "—";
};

// Ignores spaces, "+91" and a leading 0, however the number was typed.
const matchesPhone = (phone, query) => {
  const digits = query.replace(/[\s+()-]/g, "").replace(/^0+/, "");
  if (!phone || !/^\d+$/.test(digits)) return false;
  return (toWhatsAppNumber(phone) || phone.replace(/\D/g, "")).includes(digits);
};

export default function EstimateList() {
  const router = useRouter();
  const [estimates, setEstimates] = useState(
    () => getCachedEstimates() || [],
  );
  const [loading, setLoading] = useState(() => !getCachedEstimates());
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [printEstimate, setPrintEstimate] = useState(null);
  const printRef = useRef(null);

  useEffect(() => {
    let active = true;
    listEstimates()
      .then((data) => {
        if (active) setEstimates(data);
      })
      .catch((error) => {
        if (active) {
          toast.error(error?.message || "Estimates could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!printEstimate) return;
    let active = true;
    const clearPrintState = () => setPrintEstimate(null);
    window.addEventListener("afterprint", clearPrintState);
    waitForImages(printRef.current).then(() => {
      if (active) window.print();
    });

    return () => {
      active = false;
      window.removeEventListener("afterprint", clearPrintState);
    };
  }, [printEstimate]);

  const filteredEstimates = useMemo(() => {
    const query = search.trim().toLowerCase();
    return estimates.filter((estimate) => {
      const matchesSearch =
        !query ||
        estimate.customerName?.toLowerCase().includes(query) ||
        estimate.estimateNumber?.toLowerCase().includes(query) ||
        estimate.address?.toLowerCase().includes(query) ||
        matchesPhone(estimate.customerPhone, query);
      const matchesDate = !dateFilter || estimate.date === dateFilter;
      return matchesSearch && matchesDate;
    });
  }, [dateFilter, estimates, search]);

  const handleDelete = async (estimate) => {
    if (
      !window.confirm(
        `Delete estimate ${estimate.estimateNumber || ""}? This cannot be undone.`,
      )
    ) {
      return;
    }

    setDeletingId(estimate.id);
    try {
      await deleteEstimate(estimate.id);
      setEstimates((current) =>
        current.filter((item) => item.id !== estimate.id),
      );
      const results = await Promise.allSettled(
        (estimate.images || []).map((image) =>
          deleteEstimateImage(image.storagePath),
        ),
      );
      const failed = results.some((result) => result.status === "rejected");
      if (failed) {
        toast.error(
          "Estimate deleted, but one or more images could not be removed.",
        );
      } else {
        toast.success("Estimate deleted successfully.");
      }
    } catch (error) {
      toast.error(error?.message || "The estimate could not be deleted.");
    } finally {
      setDeletingId("");
    }
  };

  const handleDownload = async (estimate) => {
    try {
      await downloadEstimatePdf(estimate);
      toast.success("PDF downloaded successfully.");
    } catch (error) {
      toast.error(error?.message || "The PDF could not be generated.");
    }
  };

  const handlePrint = (estimate) => {
    setPrintEstimate({ ...estimate, nonce: Date.now() });
  };

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>Estimate list</h1>
        </div>
        <button
          type="button"
          className="button primary"
          onClick={() => router.push("/admin/estimate")}
        >
          New estimate
        </button>
      </div>

      <section className="list-sheet">
        <div className="list-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by bill no., name, mobile no. or address"
              aria-label="Search estimates"
            />
          </div>
          <div className="date-filter">
            <label htmlFor="dateFilter">Bill date</label>
            <input
              id="dateFilter"
              type="date"
              value={dateFilter}
              onChange={(event) => setDateFilter(event.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="page-loading">
            <div className="spinner" role="status" aria-label="Loading" />
          </div>
        ) : filteredEstimates.length ? (
          <div className="estimate-list-table-wrap">
            <table className="estimate-list-table">
              <thead>
                <tr>
                  <th>Bill No.</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Items</th>
                  <th className="list-total">Total</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredEstimates.map((estimate) => (
                  <tr key={estimate.id}>
                    <td className="list-number">
                      <strong>{estimate.estimateNumber}</strong>
                    </td>
                    <td className="list-customer">
                      <strong>{estimate.customerName}</strong>
                      {estimate.customerPhone ? (
                        <span>{estimate.customerPhone}</span>
                      ) : null}
                      <span>{estimate.address}</span>
                    </td>
                    <td className="list-date">{getDateLabel(estimate)}</td>
                    <td className="list-items">{estimate.items?.length || 0}</td>
                    <td className="list-total">
                      {formatCurrency(estimate.grandTotal)}
                    </td>
                    <td className="list-actions">
                      <div className="table-actions">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/admin/estimate?id=${estimate.id}&view=1`,
                            )
                          }
                          aria-label="View estimate"
                          title="View estimate"
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/admin/estimate?id=${estimate.id}`)
                          }
                          aria-label="Edit estimate"
                          title="Edit estimate"
                        >
                          <Edit3 size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownload(estimate)}
                          aria-label="Download PDF"
                          title="Download PDF"
                        >
                          <Download size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrint(estimate)}
                          aria-label="Print estimate"
                          title="Print estimate"
                        >
                          <Printer size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => shareOnWhatsApp(estimate)}
                          aria-label="Share on WhatsApp"
                          title="Share on WhatsApp"
                        >
                          <Share2 size={17} />
                        </button>
                        <button
                          type="button"
                          className="danger"
                          onClick={() => handleDelete(estimate)}
                          disabled={deletingId === estimate.id}
                          aria-label="Delete estimate"
                          title="Delete estimate"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <h2>{estimates.length ? "No matching estimates" : "No estimates yet"}</h2>
            <p>
              {estimates.length
                ? "Change the search or clear the bill date."
                : "Save a new estimate and it will show up here."}
            </p>
          </div>
        )}
      </section>

      <div className="print-only" ref={printRef}>
        {printEstimate ? <EstimateDocument estimate={printEstimate} /> : null}
      </div>
    </div>
  );
}
