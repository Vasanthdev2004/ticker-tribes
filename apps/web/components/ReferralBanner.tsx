"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";

function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/**
 * Shows a small "Invited by @username" line when the signed-in user
 * has a referred_by value set on their account.
 */
export function ReferralBanner() {
  const { user, isAuthenticated } = useAuth();
  const [referrerLabel, setReferrerLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !user) return;

    // The /api/user/me response includes referredBy after we add it to the select
    const u = user as any;
    if (!u.referredBy) return;

    const label = u.referrerUsername
      ? `@${u.referrerUsername}`
      : shortAddress(u.referredBy);
    setReferrerLabel(label);
  }, [isAuthenticated, user]);

  if (!referrerLabel) return null;

  return (
    <p className="text-sm text-gray-500 text-center">
      Invited by{" "}
      <span className="text-base-blue font-medium">{referrerLabel}</span>
    </p>
  );
}
