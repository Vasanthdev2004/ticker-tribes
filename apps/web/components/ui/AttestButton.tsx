"use client";

import { useState } from "react";

interface AttestButtonProps {
  roundId: string;
  attestationId?: string | null;
}

export function AttestButton({ roundId, attestationId }: AttestButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<string | null>(attestationId || null);
  const [error, setError] = useState<string | null>(null);

  const handleAttest = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/attest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roundId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Attestation failed");
      setResult(data.attestationId);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  if (result) {
    return (
      <div className="bg-green-900/20 border border-green-800 rounded-lg p-3 text-center">
        <p className="text-green-400 text-sm font-medium">✓ Attested onchain</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <button
        onClick={handleAttest}
        disabled={isLoading}
        className="w-full bg-base-gray hover:bg-gray-700 text-white text-sm font-medium px-4 py-2.5 rounded-lg transition-colors disabled:opacity-50"
      >
        {isLoading ? "Attesting..." : "Attest This Round"}
      </button>
      {error && <p className="text-red-400 text-xs text-center">{error}</p>}
    </div>
  );
}
