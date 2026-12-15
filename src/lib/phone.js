// Returns the number in WhatsApp's format (country code, digits only), or ""
// when it is not usable. Ten-digit numbers are treated as Indian mobiles.
export function toWhatsAppNumber(phone) {
  const value = String(phone || "").trim();
  const digits = value.replace(/\D/g, "");
  if (/^\+(?!91)/.test(value)) {
    return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
  }
  const mobile = digits.replace(/^(?:0|91)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(mobile) ? `91${mobile}` : "";
}
