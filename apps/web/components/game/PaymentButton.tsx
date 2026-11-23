"use client";

interface PaymentButtonProps {
  status:
    | "idle"
    | "requesting"
    | "approving"
    | "signing"
    | "confirming"
    | "verified"
    | "error";
  error: string | null;
  onPay: () => void;
  onRetry: () => void;
}

export function PaymentButton({
  status,
  error,
  onPay,
  onRetry,
}: PaymentButtonProps) {
  if (status === "verified") {
    return (
      <div className="bg-green-900/30 border border-green-700 rounded-xl p-4 text-center">
        <span className="text-green-400 font-semibold">Payment confirmed!</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-3">
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-4 text-center">
          <span className="text-red-400 text-sm">{error}</span>
        </div>
        <button
          onClick={onRetry}
          className="w-full bg-base-gray hover:bg-gray-700 text-white font-semibold py-3 rounded-xl transition-colors"
        >
          Try Again
        </button>
      </div>
    );
  }

  const isLoading =
    status === "requesting" ||
    status === "approving" ||
    status === "signing" ||
    status === "confirming";

  const statusText: Partial<Record<typeof status, string>> = {
    requesting: "Requesting payment...",
    approving: "Approve USDC in wallet...",
    signing: "Sign the transaction in your wallet",
    confirming: "Confirming onchain...",
  };

  return (
    <button
      onClick={onPay}
      disabled={isLoading}
      className="w-full bg-base-blue hover:bg-blue-700 text-white font-semibold px-8 py-4 rounded-xl text-lg transition-colors disabled:opacity-50"
    >
      {isLoading ? (
        <span className="flex items-center justify-center gap-2">
          <span className="animate-spin">⏳</span>
          {statusText[status] ?? "Processing..."}
        </span>
      ) : (
        "Pay 1 USDC to Play"
      )}
    </button>
  );
}
