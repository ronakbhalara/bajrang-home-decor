"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Download,
  Edit3,
  Eye,
  FileCheck,
  Printer,
  Search,
  Send,
  Share2,
  Trash2,
} from "lucide-react";
import toast from "react-hot-toast";
import ActionMenu from "@/components/ActionMenu";
import EstimateDocument from "@/components/EstimateDocument";
import { useWhatsApp } from "@/context/WhatsAppContext";
import {
  deleteEstimate,
  getCachedEstimates,
  listEstimates,
} from "@/lib/firestore";
import { calculatePayable, formatCurrency, isHeading } from "@/lib/format";
import {
  downloadEstimatePdf,
  waitForImages,
} from "@/lib/pdf";
import { toWhatsAppNumber } from "@/lib/phone";
import { printEstimate as printEstimatePages } from "@/lib/print";
import { shareOnWhatsApp } from "@/lib/share";
import { deleteEstimateImage } from "@/lib/storage";

const getDateLabel = (estimate) => {
  // Same day-month-year order as the printed bill.
  if (estimate.date) return estimate.date.split("-").reverse().join("-");
  return estimate.createdAt
    ? new Date(estimate.createdAt).toISOString().slice(0, 10).split("-").reverse().join("-")
    : "—";
};

// Ignores spaces, "+91" and a leading 0, however the number was typed.
const matchesPhone = (phone, query) => {
  const digits = query.replace(/[\s+()-]/g, "").replace(/^0+/, "");
  if (!phone || !/^\d+$/.test(digits)) return false;
  return (toWhatsAppNumber(phone) || phone.replace(/\D/g, "")).includes(digits);
};

// Lists the estimates, or with `finalBills` the ones made into a final bill.
export default function EstimateList({ finalBills = false }) {
  const noun = finalBills ? "final bill" : "estimate";
  const router = useRouter();
  const whatsApp = useWhatsApp();
  const [allEstimates, setAllEstimates] = useState(
    () => getCachedEstimates() || [],
  );
  const estimates = useMemo(
    () =>
      allEstimates.filter(
        (estimate) => Boolean(estimate.isFinalBill) === finalBills,
      ),
    [allEstimates, finalBills],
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
        if (active) setAllEstimates(data);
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
        `Delete ${noun} ${estimate.estimateNumber || ""}? This cannot be undone.`,
      )
    ) {
      return;
    }

    setDeletingId(estimate.id);
    try {
      await deleteEstimate(estimate.id);
      setAllEstimates((current) =>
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
    printEstimatePages(estimate, () =>
      setPrintEstimate({ ...estimate, nonce: Date.now() }),
    );
  };

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>{finalBills ? "Final bills" : "Estimate list"}</h1>
        </div>
        <button
          type="button"
          className="button primary"
          onClick={() =>
            router.push(finalBills ? "/admin/estimate?final=1" : "/admin/estimate")
          }
        >
          {finalBills ? "Create bill" : "New estimate"}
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
                    <td className="list-items">
                      {(estimate.items || []).filter((item) => !isHeading(item)).length}
                    </td>
                    <td className="list-total">
                      {formatCurrency(calculatePayable(estimate))}
                    </td>
                    <td className="list-actions">
                      <div className="table-actions">
                        {!finalBills ? (
                          <button
                            type="button"
                            className="make-final"
                            onClick={() =>
                              router.push(
                                `/admin/estimate?id=${estimate.id}&final=1`,
                              )
                            }
                          >
                            <FileCheck size={17} />
                            Final bill
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            router.push(
                              `/admin/estimate?id=${estimate.id}&view=1`,
                            )
                          }
                          aria-label={`View ${noun}`}
                          title={`View ${noun}`}
                        >
                          <Eye size={17} />
                        </button>
                        {whatsApp.connected ? (
                          <button
                            type="button"
                            className="whatsapp-send"
                            onClick={() => whatsApp.sendEstimate(estimate)}
                            disabled={whatsApp.sending}
                            aria-label={`Send ${noun} on WhatsApp`}
                            title={`Send ${noun} on WhatsApp`}
                          >
                            <Send size={18} />
                          </button>
                        ) : null}
                        <ActionMenu
                          label={`More actions for ${noun} ${estimate.estimateNumber || ""}`}
                          items={[
                            {
                              icon: Edit3,
                              label: "Edit",
                              onClick: () =>
                                router.push(`/admin/estimate?id=${estimate.id}`),
                            },
                            {
                              icon: Download,
                              label: "Download PDF",
                              onClick: () => handleDownload(estimate),
                            },
                            {
                              icon: Printer,
                              label: "Print",
                              onClick: () => handlePrint(estimate),
                            },
                            {
                              icon: Share2,
                              label: "Share on WhatsApp",
                              onClick: () => shareOnWhatsApp(estimate),
                            },
                            {
                              icon: Trash2,
                              label: "Delete",
                              danger: true,
                              disabled: deletingId === estimate.id,
                              onClick: () => handleDelete(estimate),
                            },
                          ]}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <h2>{estimates.length ? `No matching ${noun}s` : `No ${noun}s yet`}</h2>
            <p>
              {estimates.length
                ? "Change the search or clear the bill date."
                : finalBills
                  ? "Press Create bill, or Final bill on an estimate, and save it. It will show up here."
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
