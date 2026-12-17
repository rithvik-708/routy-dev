"use client";

import { useContractCompatible } from "./usage";

/** Admin-only (2.8): shown when the gateway's contract major differs from ours. */
export function ContractBanner() {
  const compatible = useContractCompatible(true);
  if (compatible !== false) return null;
  return (
    <div role="alert" className="border-b border-danger/50 bg-danger/15 px-5 py-2 text-sm font-medium text-danger">
      Gateway contract mismatch. Usage data is switched off until both sides run the same contract major version.
    </div>
  );
}
