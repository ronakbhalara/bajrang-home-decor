import PaymentIcon from "@/components/PaymentIcon";
import { PAYMENT_MODES } from "@/lib/accounts";

export default function PaymentModeField({
  value,
  onChange,
  name,
  label = "Paid by",
  disabled = false,
}) {
  return (
    <fieldset className="payment-modes" disabled={disabled}>
      <legend>{label}</legend>
      {PAYMENT_MODES.map((mode) => (
        <label key={mode.value}>
          <input
            type="radio"
            name={name}
            value={mode.value}
            checked={value === mode.value}
            onChange={() => onChange(mode.value)}
          />
          <PaymentIcon mode={mode.value} height={20} />
        </label>
      ))}
    </fieldset>
  );
}
