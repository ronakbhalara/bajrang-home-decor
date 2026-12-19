import { callApi } from "@/lib/api";
import { expandPurchase } from "@/lib/compact";
import { listEstimates } from "@/lib/firestore";

export async function loadAccountRecords(side) {
  const [bills, payments] = await Promise.all([
    side === "customer"
      ? listEstimates()
      : callApi("listPurchases").then((purchases) =>
          purchases.map(expandPurchase),
        ),
    callApi("listPayments", { side }),
  ]);
  return { bills, payments };
}

export const savePayment = (side, payment, id) =>
  callApi("savePayment", { side, id, record: payment });

export const deletePayment = (side, id) =>
  callApi("deletePayment", { side, id });

export const savePurchase = (purchase, id) =>
  callApi("savePurchase", { id, record: purchase });

export const deletePurchase = (id) => callApi("deletePurchase", { id });

// For a mobile number that was corrected on a bill or purchase.
export const movePayments = (side, oldPhone, newPhone) =>
  callApi("movePayments", { side, oldPhone, newPhone });
