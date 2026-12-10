import React from "react";

interface BrandLogoProps {
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = "h-9 w-9" }) => {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="14"
        fill="#0d1928"
        stroke="#2c394a"
        strokeWidth="2"
      />
      <path
        d="M32 11L50 18.5L32 26L14 18.5L32 11Z"
        fill="#25afd2"
        fillOpacity="0.92"
      />
      <path
        d="M21 22V29.5C21 32 25.9 34 32 34C38.1 34 43 32 43 29.5V22"
        stroke="#e9f3fb"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M47 20V29"
        stroke="#e2b000"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="47" cy="30.5" r="2" fill="#e2b000" />
      <path
        d="M19 50L23 36H27L32 44.5L37 36H41L45 50H40.5L38 41.2L33.5 48.8H30.5L26 41.2L23.5 50H19Z"
        fill="#e9f3fb"
      />
      <path
        d="M15 53H49"
        stroke="#6de18b"
        strokeWidth="2"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </svg>
  );
};
