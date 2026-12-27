import { EnquiryPacksPanel } from "@/components/rfq/EnquiryPacksPanel";
import { RestrictionCard } from "@/components/rfq/RfqPrimitives";
import type { DraftLine } from "@/lib/rfqDraft";
import type { SupplierEnquiry } from "@/types/rfq";

type RfqEnquiriesTabProps = {
  matchingRunning: boolean;
  matchingCompleted: boolean;
  enquiriesReady: boolean;
  enquiries: SupplierEnquiry[];
  lines: DraftLine[];
  /** Lower-cased search over supplier, Line No. and Product Name. */
  query: string;
  resendingId: number | null;
  onSetItems: (
    supplierId: number,
    lineKeys: string[],
    selected: boolean,
  ) => void;
  onResend: (enquiryId: number) => void;
};

export const RfqEnquiriesTab = ({
  matchingRunning,
  matchingCompleted,
  enquiriesReady,
  enquiries,
  lines,
  query,
  resendingId,
  onSetItems,
  onResend,
}: RfqEnquiriesTabProps) => {
  if (matchingRunning) {
    return (
      <RestrictionCard
        title="Matching is in progress"
        message="Enquiry packs appear here when matching finishes and suppliers are selected."
      />
    );
  }
  if (!matchingCompleted) {
    return (
      <RestrictionCard
        title="Product matching is required"
        message="Start supplier matching first. Enquiries stay closed until matching finishes."
      />
    );
  }
  if (!enquiriesReady) {
    return (
      <RestrictionCard
        title="Supplier selection is required"
        message="Review and confirm suppliers first. Enquiry packs are built from those selections."
      />
    );
  }
  return (
    <EnquiryPacksPanel
      enquiries={enquiries}
      lines={lines}
      query={query}
      resendingId={resendingId}
      onSetItems={onSetItems}
      onResend={onResend}
    />
  );
};
