import { notFound } from "next/navigation";

import { DeployRegistry } from "@/components/deploy/DeployRegistry";

export const metadata = {
  title: "Deploy the registry: Ticker Tribes",
  robots: { index: false, follow: false },
};

/**
 * /deploy: the team deploys TribeRegistry from its own wallet (Rabby or any browser wallet), signing each
 * transaction there, so no private key is ever pasted into a terminal. Same steps as tools/deploy/src/registry.ts.
 * Served in development only, or in a build with NEXT_PUBLIC_DEPLOY_PAGE=1; it is not linked from the site.
 */
export default function Deploy() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_DEPLOY_PAGE !== "1") notFound();
  return <div className="wallet-wrap wallet-team"><DeployRegistry /></div>;
}
