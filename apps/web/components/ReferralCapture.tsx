"use client";

import { useEffect } from "react";

const STORAGE_KEY = "tickertribes:ref";

/**
 * Reads ?ref=<wallet> from the URL on first mount and stashes it in
 * localStorage. Does NOT overwrite if a referrer is already stored.
 * Must be a client component — rendered inside the Providers wrapper.
 */
export function ReferralCapture() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref");

    if (!ref || !/^0x[0-9a-f]{40}$/i.test(ref)) return;

    // Only set once — don't overwrite a prior referrer
    try {
      if (!localStorage.getItem(STORAGE_KEY)) localStorage.setItem(STORAGE_KEY, ref);
    } catch {
      // The account page can still use the referral in the current URL.
    }
  }, []);

  return null;
}
