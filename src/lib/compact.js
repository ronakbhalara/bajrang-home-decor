// What is written to Firestore is kept small: empty fields, and amounts that
// follow from the items, are left out and filled in again after reading. The
// rest of the app only sees complete records.
import {
  calculateGrandTotal,
  calculateItemAmount,
  isHeading,
} from "@/lib/format";
import { FIRST_GROUP_ID } from "@/lib/photo-groups";

const isEmpty = (value) =>
  value === undefined ||
  value === "" ||
  value === 0 ||
  (Array.isArray(value) && !value.length);

const omitEmpty = (record, fields) =>
  Object.fromEntries(
    Object.entries(record).filter(
      ([field, value]) => !fields.includes(field) || !isEmpty(value),
    ),
  );

const compactItems = (items) =>
  items.map((item) => {
    if (isHeading(item)) return item;
    const { amount, ...rest } = item;
    // An amount that does not follow from quantity and rate is kept.
    return amount === calculateItemAmount(item.quantity, item.rate)
      ? rest
      : item;
  });

const expandItems = (items = []) =>
  items.map((item) =>
    isHeading(item) || item.amount !== undefined
      ? item
      : { ...item, amount: calculateItemAmount(item.quantity, item.rate) },
  );

// A Cloudinary address ends with the path that is needed to delete the photo:
// .../upload/v1700000000/estimates/admin/<bill>/<photo>.jpg
const getStoragePath = (imageUrl) => {
  const match = String(imageUrl || "").match(
    /\/image\/upload\/(?:v\d+\/)?([^?#]+)\.[a-z0-9]+$/i,
  );
  return match ? decodeURIComponent(match[1]) : "";
};

const compactImage = ({ imageUrl, storagePath, groupId }) => ({
  imageUrl,
  ...(storagePath !== getStoragePath(imageUrl) && { storagePath }),
  ...(groupId && groupId !== FIRST_GROUP_ID && { groupId }),
});

const isOnlyFirstGroup = (groups) =>
  groups.length === 1 && groups[0].id === FIRST_GROUP_ID && !groups[0].note;

export function compactBill(bill) {
  const { grandTotal, photoGroups = [], images = [], ...rest } = bill;
  return omitEmpty(
    {
      ...rest,
      items: compactItems(bill.items),
      ...(grandTotal !== calculateGrandTotal(bill.items) && { grandTotal }),
      photoGroups: isOnlyFirstGroup(photoGroups) ? [] : photoGroups,
      images: images.map(compactImage),
    },
    [
      "customerPhone",
      "discount",
      "advanceAmount",
      "advanceMode",
      "photoGroups",
      "images",
    ],
  );
}

export function expandBill(bill) {
  const items = expandItems(bill.items);
  return {
    ...bill,
    items,
    grandTotal: bill.grandTotal ?? calculateGrandTotal(items),
    images: (bill.images || []).map((image) => ({
      ...image,
      storagePath: image.storagePath ?? getStoragePath(image.imageUrl),
    })),
  };
}

export function compactPurchase(purchase) {
  const { total, ...rest } = purchase;
  return omitEmpty(
    {
      ...rest,
      items: compactItems(purchase.items),
      ...(total !== calculateGrandTotal(purchase.items) && { total }),
    },
    ["address", "paidAmount", "paidMode", "note"],
  );
}

export function expandPurchase(purchase) {
  const items = expandItems(purchase.items);
  return {
    address: "",
    ...purchase,
    items,
    total: purchase.total ?? calculateGrandTotal(items),
  };
}

// The address is on the bill. The name stays, for when the bill is deleted.
export const compactPayment = ({ address: _address, ...payment }) =>
  omitEmpty(
    { ...payment, isDiscount: payment.isDiscount || undefined },
    ["note", "billId", "billNumber", "mode", "isDiscount"],
  );
