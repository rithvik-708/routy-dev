import { LEGAL_PAGES } from "../../../../../content/legal";
import { LegalPageView, legalMetadata } from "@/components/legal/LegalPageView";

export const dynamic = "force-static";
export const metadata = legalMetadata(LEGAL_PAGES.delivery);

export default function Page() {
  return <LegalPageView page={LEGAL_PAGES.delivery} />;
}
