import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";

const estimatesCollection = collection(db, "estimates");

// The last loaded list, kept in memory so pages open without waiting.
const CACHE_TIME = 60 * 1000;
let cache = null;
let pending = null;

const isFresh = () => Boolean(cache) && Date.now() - cache.loadedAt < CACHE_TIME;

export const getCachedEstimates = () => cache?.estimates || null;

export function listEstimates() {
  if (isFresh()) return Promise.resolve(cache.estimates);
  if (pending) return pending;

  const request = getDocs(
    query(estimatesCollection, orderBy("createdAt", "desc")),
  )
    .then((snapshot) => {
      const estimates = snapshot.docs.map((documentSnapshot) => ({
        id: documentSnapshot.id,
        ...documentSnapshot.data(),
      }));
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

const FIRST_BILL_NUMBER = 1501;

// Bills in the series carry a numeric seriesNumber. Older bills have random
// numbers, so they do not move the series; a number they already use is skipped.
export async function getNextBillNumber() {
  const latest = await getDocsFromServer(
    query(estimatesCollection, orderBy("seriesNumber", "desc"), limit(1)),
  );
  let number = latest.empty
    ? FIRST_BILL_NUMBER
    : latest.docs[0].data().seriesNumber + 1;

  const isUsed = async () =>
    !(
      await getDocsFromServer(
        query(
          estimatesCollection,
          where("estimateNumber", "==", String(number)),
          limit(1),
        ),
      )
    ).empty;
  while (await isUsed()) number += 1;

  return number;
}

// Without an estimateNumber the bill gets the next number of the series.
// Returns the number it was saved with.
export async function createEstimate(estimate, estimateId) {
  const documentReference = doc(db, "estimates", estimateId);
  const numbering = {};
  if (!estimate.estimateNumber) {
    numbering.seriesNumber = await getNextBillNumber();
    numbering.estimateNumber = String(numbering.seriesNumber);
  }
  await setDoc(documentReference, {
    ...estimate,
    ...numbering,
    estimateId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  reloadEstimates();

  return numbering.estimateNumber || estimate.estimateNumber;
}

export async function updateEstimate(estimateId, estimate) {
  await updateDoc(doc(db, "estimates", estimateId), {
    ...estimate,
    estimateId,
    updatedAt: serverTimestamp(),
  });
  reloadEstimates();
}

export async function getEstimate(estimateId) {
  const cached =
    isFresh() && cache.estimates.find((item) => item.id === estimateId);
  if (cached) return cached;

  const snapshot = await getDoc(doc(db, "estimates", estimateId));
  if (!snapshot.exists()) {
    throw new Error("Estimate not found");
  }
  return { id: snapshot.id, ...snapshot.data() };
}

export async function deleteEstimate(estimateId) {
  await deleteDoc(doc(db, "estimates", estimateId));
  reloadEstimates();
}
