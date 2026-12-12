import { notFound } from "next/navigation";

import { AddArmies } from "@/components/deploy/AddArmies";
import deployment from "../../../../../../deployments.base.json";

export const metadata = {
  title: "Register armies · Ticker Tribes",
  robots: { index: false, follow: false },
};

export default function RegisterArmies() {
  // Keep the separate new-contract deployer disabled. This page only targets the existing registry.
  if (process.env.NODE_ENV === "production" &&
      process.env.NEXT_PUBLIC_REGISTRY_ADDRESS?.toLowerCase() !== deployment.registry.toLowerCase()) notFound();
  return <div className="wallet-wrap wallet-team"><AddArmies /></div>;
}
