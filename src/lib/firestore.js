import { callApi } from "@/lib/api";
import { expandBill } from "@/lib/compact";

// The last loaded list, kept in memory so pages open without waiting.
const CACHE_TIME = 60 * 1000;
let cache = null;
let pending = null;

const isFresh = () => Boolean(cache) && Date.now() - cache.loadedAt < CACHE_TIME;

export const getCachedEstimates = () => cache?.estimates || null;

export function listEstimates() {
  if (isFresh()) return Promise.resolve(cache.estimates);
  if (pending) return pending;

  const request = callApi("listBills")
    .then((bills) => {
      const estimates = bills.map(expandBill);
      // A save during the request replaces it, so this result may be outdated.
      if (pending === request) cache = { estimates, loadedAt: Date.now() };
      return estimates;
    })
    .finally(() => {
      if (pending === request) pending = null;
    });

  pending = request;
  return request;
}

// Loads the list ahead of time. Errors are shown when the list is opened.
export const preloadEstimates = () => {
  listEstimates().catch(() => {});
};

const reloadEstimates = () => {
  cache = null;
  pending = null;
  preloadEstimates();
};

export const getNextBillNumber = () => callApi("nextBillNumber");

// Without an estimateNumber the bill gets the next number of the series.
// Returns the number it was saved with.
export async function createEstimate(estimate, estimateId) {
  const number = await callApi("createBill", {
    id: estimateId,
    record: estimate,
  });
  reloadEstimates();
  return number;
}

export async function updateEstimate(estimateId, estimate) {
  await callApi("updateBill", { id: estimateId, record: estimate });
  reloadEstimates();
}

export async function getEstimate(estimateId) {
  const cached =
    isFresh() && cache.estimates.find((item) => item.id === estimateId);
  if (cached) return cached;

  const bill = await callApi("getBill", { id: estimateId });
  if (!bill) throw new Error("Estimate not found");
  return expandBill(bill);
}

export async function deleteEstimate(estimateId) {
  await callApi("deleteBill", { id: estimateId });
  reloadEstimates();
}
