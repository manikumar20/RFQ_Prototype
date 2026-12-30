import { EnquiryPacksPanel } from "@/components/rfq/EnquiryPacksPanel";
import { RestrictionCard } from "@/components/rfq/RfqPrimitives";
import type { DraftLine } from "@/lib/rfqDraft";
import type { SupplierEnquiry } from "@/types/rfq";
import type { EnquiryState } from "@/types/approvals";

type RfqEnquiriesTabProps = {
  matchingRunning: boolean;
  matchingCompleted: boolean;
  enquiriesReady: boolean;
  enquiries: SupplierEnquiry[];
  lines: DraftLine[];
  /** Lower-cased search over supplier, Line No. and Product Name. */
  query: string;
  states: EnquiryState[];
  onSetItems: (
    supplierId: number,
    lineKeys: string[],
    selected: boolean,
  ) => void;
  onEditTerms: (enquiryId: number) => void;
  onChanged: () => void;
};

export const RfqEnquiriesTab = ({
  matchingRunning,
  matchingCompleted,
  enquiriesReady,
  enquiries,
  lines,
  query,
  states,
  onSetItems,
  onEditTerms,
  onChanged,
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
      states={states}
      onSetItems={onSetItems}
      onEditTerms={onEditTerms}
      onChanged={onChanged}
    />
  );
};
