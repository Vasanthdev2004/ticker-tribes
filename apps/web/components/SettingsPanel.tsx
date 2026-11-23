"use client";
// Not shown on any page: notifications have no database or delivery endpoint yet (see docs/DEPLOY.md). Kept for later.

import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";

// Build a stable list of IANA timezone names.
// Intl.supportedValuesOf is available in modern runtimes; fall back gracefully.
function getSupportedTimezones(): string[] {
  try {
    // Intl.supportedValuesOf is available in modern runtimes (V8 9.9+, Node 18+)
    return (Intl as any).supportedValuesOf("timeZone") as string[];
  } catch {
    // Minimal fallback for environments that don't support it yet
    return [
      "UTC",
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Los_Angeles",
      "Europe/London",
      "Europe/Berlin",
      "Asia/Tokyo",
      "Asia/Singapore",
      "Australia/Sydney",
    ];
  }
}

const TIMEZONES = getSupportedTimezones();

interface SettingsPanelProps {
  initialTimezone?: string;
  initialNotificationsEnabled?: boolean;
}

export function SettingsPanel({
  initialTimezone = "UTC",
  initialNotificationsEnabled = true,
}: SettingsPanelProps) {
  const { isAuthenticated } = useAuth();
  const [timezone, setTimezone] = useState(initialTimezone);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    initialNotificationsEnabled
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Detect browser timezone on mount
  useEffect(() => {
    if (initialTimezone === "UTC") {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTimezone(detected);
    }
  }, [initialTimezone]);

  if (!isAuthenticated) return null;

  async function save() {
    setSaving(true);
    setSaved(false);
    try {
      await fetch("/api/user/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timezone, notificationsEnabled }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <div className="flex items-center gap-2">
        <label className="text-gray-400" htmlFor="tz-select">
          Timezone
        </label>
        <select
          id="tz-select"
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          className="bg-base-gray border border-gray-700 rounded-lg px-2 py-1 text-white text-xs max-w-[180px]"
        >
          {TIMEZONES.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <label className="text-gray-400" htmlFor="notif-toggle">
          Daily reminders
        </label>
        <button
          id="notif-toggle"
          role="switch"
          aria-checked={notificationsEnabled}
          onClick={() => setNotificationsEnabled((v) => !v)}
          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
            notificationsEnabled ? "bg-base-blue" : "bg-gray-600"
          }`}
        >
          <span
            className={`inline-block h-3 w-3 transform rounded-full bg-on-accent transition-transform ${
              notificationsEnabled ? "translate-x-5" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      <button
        onClick={save}
        disabled={saving}
        className="px-3 py-1 bg-base-blue hover:bg-blue-700 disabled:opacity-50 text-on-accent rounded-lg transition-colors text-xs"
      >
        {saving ? "Saving…" : saved ? "Saved" : "Save"}
      </button>
    </div>
  );
}
