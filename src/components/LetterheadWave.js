import { useId } from "react";

// The blue wave from the printed bill.
export default function LetterheadWave() {
  const gradientId = useId();

  return (
    <svg
      className="letterhead-wave"
      viewBox="371 144 366 59"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId}>
          <stop offset="0" stopColor="#0e2f55" />
          <stop offset=".42" stopColor="#0c5675" />
          <stop offset=".62" stopColor="#0f3d68" />
          <stop offset=".85" stopColor="#1d1a55" />
        </linearGradient>
      </defs>
      <path
        fill="#c9cccd"
        d="M454 160C520 160 575 183 616 203H690C640 182 560 160 454 160Z"
      />
      <path
        fill={`url(#${gradientId})`}
        d="M371 168.5C410 151 462 144 514 144.5C590 145 660 153 737 173V203H685.6C640 182 560 160 480 160C440 160 400 163 371 168.5Z"
      />
    </svg>
  );
}
