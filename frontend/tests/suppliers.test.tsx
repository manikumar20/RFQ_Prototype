import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { CertificateImportDialog } from "@/components/masters/CertificateImportDialog";
import { SupplierComplianceSection } from "@/components/masters/SupplierComplianceSection";

it("imports a CSV file and lists the rows that were not imported", async () => {
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(String(init.body));
    return Response.json({ created: 2, updated: 1, errors: [{ line: 4, message: "Supplier name is required." }] });
  });
  render(<CertificateImportDialog onClose={() => undefined} />);
  await userEvent.upload(screen.getByLabelText("CSV file"), new File(["a,b"], "c.csv", { type: "text/csv" }));
  await userEvent.click(screen.getByRole("button", { name: "Import" }));
  expect(await screen.findByText("2 added, 1 updated, 1 not imported.")).toBeTruthy();
  expect(screen.getByText("Line 4: Supplier name is required.")).toBeTruthy();
  expect(JSON.parse(sent[0]!)).toEqual({ csv: "a,b" });
});

it("shows an unknown expiry date as not known", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.endsWith("/certificates")
        ? [{ id: 1, type: "ISO 9001", number: "", issuer: "", validFrom: null, expiryDate: null, documentName: "" }]
        : [{ type: "REGION", value: "Qatar", reason: "" }],
    ),
  );
  render(<SupplierComplianceSection supplierId="3" />);
  expect(await screen.findByText("Not known")).toBeTruthy();
  expect(screen.getByDisplayValue("Qatar")).toBeTruthy();
});
