import { useEffect, useState } from "react";

export type DeviceMode = "phone" | "laptop";

function detectDeviceMode(): DeviceMode {
  if (typeof window === "undefined") return "laptop";

  const width = window.innerWidth;
  if (width < 768) {
    return "phone";
  }

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const isMobilePhoneUA = /Android.*Mobile|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isCoarsePointer =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  if ((isMobilePhoneUA || isCoarsePointer) && width < 1024) {
    return "phone";
  }

  return "laptop";
}

export function useDeviceMode(): DeviceMode {
  const [deviceMode, setDeviceMode] = useState<DeviceMode>(() => detectDeviceMode());

  useEffect(() => {
    const update = () => {
      setDeviceMode(detectDeviceMode());
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(pointer: coarse)")
        : null;
    if (mediaQuery) {
      mediaQuery.addEventListener("change", update);
    }

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      if (mediaQuery) {
        mediaQuery.removeEventListener("change", update);
      }
    };
  }, []);

  return deviceMode;
}
