"use client";

import { useEffect, useRef, useState } from "react";
import { Edit3, Plus, Printer, Search, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import FollowUpDocument from "@/components/FollowUpDocument";
import FollowUpForm from "@/components/FollowUpForm";
import { deleteFollowUp, FOLLOW_UP_TYPES, listFollowUps } from "@/lib/follow-ups";
import { formatDate, getToday } from "@/lib/format";
import { waitForImages } from "@/lib/pdf";
import { printFollowUp } from "@/lib/print";

// In the order they are listed: what is to be done today comes first.
const STATUSES = [
  { value: "today", label: "Today" },
  { value: "late", label: "Expired" },
  { value: "upcoming", label: "Upcoming" },
];
const STATUS_ORDER = STATUSES.map(({ value }) => value);

const getStatus = (followUpDate, today) => {
  if (followUpDate === today) return "today";
  return followUpDate < today ? "late" : "upcoming";
};

export default function FollowUpPage() {
  const [followUps, setFollowUps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState("shop");
  const [search, setSearch] = useState("");
  // "" shows every status.
  const [status, setStatus] = useState("");
  // The Follow Up dates to show, either of which can be left empty.
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  // The open form: { followUp } with null for a new one, or null for the list.
  const [editing, setEditing] = useState(null);
  const [printing, setPrinting] = useState(null);
  const printRef = useRef(null);
  // Counts up after a save, to load the list again.
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    listFollowUps()
      .then((data) => {
        if (active) setFollowUps(data);
      })
      .catch((error) => {
        if (active) toast.error(error?.message || "Follow ups could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);

  useEffect(() => {
    if (!printing) return;
    let active = true;
    const clear = () => setPrinting(null);
    window.addEventListener("afterprint", clear);
    waitForImages(printRef.current).then(() => {
      if (active) window.print();
    });
    return () => {
      active = false;
      window.removeEventListener("afterprint", clear);
    };
  }, [printing]);

  const handlePrint = (followUp) =>
    printFollowUp(followUp, () => setPrinting({ ...followUp, nonce: Date.now() }));

  const handleDelete = async (followUp) => {
    if (
      !window.confirm(
        `Delete the follow up of ${followUp.customerName}? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      await deleteFollowUp(followUp.id);
      setFollowUps((current) => current.filter(({ id }) => id !== followUp.id));
      toast.success("Follow up deleted.");
    } catch (error) {
      toast.error(error?.message || "The follow up could not be deleted.");
    }
  };

  const closeForm = (savedType) => {
    setType(savedType);
    setEditing(null);
    setVersion((current) => current + 1);
  };

  const query = search.trim().toLowerCase();
  const ofType = followUps.filter((followUp) => followUp.type === type);
  const today = getToday();
  // Found by the search and the dates; the status buttons count these.
  const found = ofType
    .filter(
      ({ customerName, customerPhone, address, products, followUpDate }) =>
        (!fromDate || followUpDate >= fromDate) &&
        (!toDate || followUpDate <= toDate) &&
        (!query ||
          [customerName, customerPhone, address, ...products].some((value) =>
            value?.toLowerCase().includes(query),
          )),
    )
    .map((followUp) => ({
      ...followUp,
      status: getStatus(followUp.followUpDate, today),
    }));
  const shown = found
    .filter((followUp) => !status || followUp.status === status)
    .sort(
      (left, right) =>
        STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status) ||
        // The latest missed one, and the nearest one to come, are first.
        (left.status === "late" ? -1 : 1) *
          left.followUpDate.localeCompare(right.followUpDate),
    );
  const isFiltered = Boolean(search || status || fromDate || toDate);

  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setFromDate("");
    setToDate("");
  };

  return (
    <div className="estimate-page">
      {editing ? (
        <div>
          <FollowUpForm
            followUp={editing.followUp}
            type={type}
            onPrint={handlePrint}
            onClose={closeForm}
          />
        </div>
      ) : (
        <div>
          <div className="page-heading">
            <div>
              <h1>Follow Up</h1>
            </div>
            <button
              type="button"
              className="button primary"
              onClick={() => setEditing({ followUp: null })}
            >
              <Plus size={18} />
              Add
            </button>
          </div>

          <div className="account-tabs follow-tabs" role="group" aria-label="Type">
            {FOLLOW_UP_TYPES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={type === value}
                onClick={() => setType(value)}
              >
                {label} ({followUps.filter((followUp) => followUp.type === value).length})
              </button>
            ))}
          </div>

          <section className="list-sheet">
            <div className="list-filters follow-filters">
              <div className="search-field">
                <Search size={18} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name, mobile, address or product"
                  aria-label="Search follow ups"
                />
              </div>
              <div className="date-filter">
                <label htmlFor="followFrom">Follow Up from</label>
                <input
                  id="followFrom"
                  type="date"
                  value={fromDate}
                  onChange={(event) => setFromDate(event.target.value)}
                />
              </div>
              <div className="date-filter">
                <label htmlFor="followTo">Follow Up to</label>
                <input
                  id="followTo"
                  type="date"
                  value={toDate}
                  onChange={(event) => setToDate(event.target.value)}
                />
              </div>
            </div>

            <div className="follow-statuses" role="group" aria-label="Status">
              {[{ value: "", label: "All" }, ...STATUSES].map(({ value, label }) => (
                <button
                  key={label}
                  type="button"
                  className={`follow-status${value ? ` is-${value}` : ""}`}
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                >
                  {label} (
                  {found.filter((followUp) => !value || followUp.status === value).length}
                  )
                </button>
              ))}
              {isFiltered ? (
                <button type="button" className="follow-clear" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null}
            </div>

            {loading ? (
              <div className="page-loading">
                <div className="spinner" role="status" aria-label="Loading" />
              </div>
            ) : shown.length ? (
              <div className="estimate-list-table-wrap">
                <table className="estimate-list-table follow-list">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Date</th>
                      <th>Products</th>
                      <th className="list-total">Follow Up date</th>
                      <th>
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((followUp) => (
                      <tr key={followUp.id} className={`is-${followUp.status}`}>
                        <td className="list-customer">
                          <strong>{followUp.customerName}</strong>
                          {followUp.customerPhone ? (
                            <span>{followUp.customerPhone}</span>
                          ) : null}
                          <span>{followUp.address}</span>
                        </td>
                        <td className="list-date">{formatDate(followUp.date)}</td>
                        <td className="list-items">{followUp.products.join(", ")}</td>
                        <td className="list-total">
                          {formatDate(followUp.followUpDate)}
                          <span className="follow-badge">
                            {STATUSES[STATUS_ORDER.indexOf(followUp.status)].label}
                          </span>
                        </td>
                        <td className="list-actions">
                          <div className="table-actions">
                            <button
                              type="button"
                              onClick={() => setEditing({ followUp })}
                              aria-label="Edit follow up"
                              title="Edit"
                            >
                              <Edit3 size={17} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrint(followUp)}
                              aria-label="Print follow up"
                              title="Print"
                            >
                              <Printer size={17} />
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => handleDelete(followUp)}
                              aria-label="Delete follow up"
                              title="Delete"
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
                <h2>{ofType.length ? "No matching follow ups" : "No follow ups yet"}</h2>
                <p>{ofType.length ? "Change the search or clear the filters." : "Press Add to make one."}</p>
              </div>
            )}
          </section>
        </div>
      )}

      <div className="print-only" ref={printRef}>
        {printing ? <FollowUpDocument followUp={printing} /> : null}
      </div>
    </div>
  );
}
