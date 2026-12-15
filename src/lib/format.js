export const formatCurrency = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

export const formatAmount = (value) =>
  new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

export const calculateItemAmount = (quantity, rate) =>
  Math.round((Number(quantity) || 0) * (Number(rate) || 0) * 100) / 100;

export const calculateGrandTotal = (items) =>
  Math.round(
    items.reduce((sum, item) => sum + calculateItemAmount(item.quantity, item.rate), 0) *
      100,
  ) / 100;

export const createEmptyItem = () => ({
  id: crypto.randomUUID(),
  description: "",
  quantity: "",
  rate: "",
  amount: 0,
});
