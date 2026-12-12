"use client";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="wallet-wrap wallet-missing">
      <h1>We couldn’t load this page</h1>
      <p className="wallet-lead">Try loading it again or return to <a className="underline" href="/">Ticker Tribes</a>.</p>
      <button type="button" className="tt-nav-action tt-wallet-action" onClick={reset}>Try again</button>
    </section>
  );
}
