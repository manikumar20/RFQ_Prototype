import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { CloudUpload, FolderOpen, Loader2, Trash2, X } from "lucide-react";
import { RestrictionCard } from "@/components/rfq/RfqPrimitives";
import { RfqSources } from "@/components/rfq/RfqSources";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DOCUMENT_EXTRACTION_STATUSES } from "@/constants/rfq";
import { OverflowCell } from "@/components/table/OverflowText";
import { cn } from "@/lib/utils";
import type { RfqDocument, RfqLineItem, RfqSourceSnapshot } from "@/types/rfq";

const totalQuantity = (items: RfqLineItem[], documentId: number) => {
  const sum = items.reduce((total, item) => {
    if (
      item.sourceDocumentId !== documentId ||
      item.parentLineId ||
      item.isActive === false
    ) {
      return total;
    }
    const value = Number(item.quantity.replace(/,/g, ""));
    if (!Number.isFinite(value)) return total;
    return total + value;
  }, 0);
  return Number.isInteger(sum)
    ? String(sum)
    : String(Math.round(sum * 1000) / 1000);
};

type RfqDocumentsTabProps = {
  sources: RfqSourceSnapshot[];
  /** Document whose reading is being requested. */
  startingExtractionId: number | null;
  onExtract: (docId: number) => void;
  onDownloadEmail: (source: RfqSourceSnapshot) => void;
  documents: RfqDocument[];
  lineItems: RfqLineItem[];
  documentQuery: string;
  documentsReady: boolean;
  documentsLocked: boolean;
  canExtract: boolean;
  uploadOpen: boolean;
  groupUploadOpen: boolean;
  fileInputKey: number;
  uploading: boolean;
  uploadingGroup: boolean;
  extractingEmail: boolean;
  deleting: boolean;
  onUpload: (event: FormEvent<HTMLFormElement>) => void;
  onUploadClose: () => void;
  onGroupUpload: (files: File[]) => void;
  onGroupUploadClose: () => void;
  onExtractEmail: (text: string) => void;
  onFileChange: (file: File | null) => void;
  onDownload: (doc: RfqDocument) => void;
  onRequestDelete: (docId: number) => void;
  onRequestDeleteGroup: (groupId: string) => void;
};

export const RfqDocumentsTab = ({
  sources,
  startingExtractionId,
  onExtract,
  onDownloadEmail,
  documents,
  lineItems,
  documentQuery,
  documentsReady,
  documentsLocked,
  canExtract,
  uploadOpen,
  groupUploadOpen,
  fileInputKey,
  uploading,
  uploadingGroup,
  extractingEmail,
  deleting,
  onUpload,
  onUploadClose,
  onGroupUpload,
  onGroupUploadClose,
  onExtractEmail,
  onFileChange,
  onDownload,
  onRequestDelete,
  onRequestDeleteGroup,
}: RfqDocumentsTabProps) => {
  const [chosenName, setChosenName] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [groupFiles, setGroupFiles] = useState<File[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const groupFileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setChosenName("");
  }, [fileInputKey]);
  useEffect(() => {
    if (uploadOpen) setEmailBody("");
  }, [uploadOpen]);
  useEffect(() => {
    if (groupUploadOpen) setGroupFiles([]);
  }, [groupUploadOpen]);
  const busy = uploading || extractingEmail || uploadingGroup;
  const emailText = emailBody.trim();
  const takeFile = (file: File | null) => {
    setChosenName(file?.name ?? "");
    onFileChange(file);
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (busy || !canExtract) return;
    takeFile(event.dataTransfer.files[0] ?? null);
  };
  const addGroupFiles = (newFiles: FileList | null) => {
    if (!newFiles) return;
    setGroupFiles((current) => [...current, ...Array.from(newFiles)]);
  };
  const removeGroupFile = (index: number) => {
    setGroupFiles((current) => current.filter((_, i) => i !== index));
  };

  if (!documentsReady) {
    return (
      <RestrictionCard
        title="Assignment is required"
        message="Assign a user on Details before uploading or extracting documents."
      />
    );
  }

  const closeUpload = () => {
    if (busy) return;
    if (fileRef.current) fileRef.current.value = "";
    setChosenName("");
    setEmailBody("");
    onFileChange(null);
    onUploadClose();
  };

  const closeGroupUpload = () => {
    if (busy) return;
    if (groupFileRef.current) groupFileRef.current.value = "";
    setGroupFiles([]);
    onGroupUploadClose();
  };

  // Group documents by groupId for display
  const groupedDocs = documents.reduce(
    (acc, doc) => {
      const key = doc.groupId ?? `single-${doc.id}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(doc);
      return acc;
    },
    {} as Record<string, RfqDocument[]>,
  );

  return (
    <div className="space-y-3">
      {uploadOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close upload"
            onClick={closeUpload}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-document-title"
            className="relative z-10 w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="upload-document-title"
                className="text-xl font-semibold tracking-tight"
              >
                Upload a document
              </h2>
              <button
                type="button"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close"
                onClick={closeUpload}
              >
                <X className="size-4" />
              </button>
            </div>
            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy || !canExtract) return;
                if (chosenName) onUpload(event);
                if (emailText) onExtractEmail(emailText);
              }}
            >
              <input
                key={fileInputKey}
                ref={fileRef}
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.tif,.tiff,.webp,application/pdf"
                disabled={busy || !canExtract}
                className="sr-only"
                onChange={(event) => takeFile(event.target.files?.[0] ?? null)}
              />
              <div
                role="button"
                tabIndex={0}
                className={cn(
                  "flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed border-primary/50 bg-primary/[0.06] px-6 py-10 text-center transition-colors",
                  dragOver && "border-primary bg-primary/10",
                  (busy || !canExtract) && "cursor-not-allowed opacity-60",
                )}
                onClick={() => {
                  if (busy || !canExtract) return;
                  fileRef.current?.click();
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  if (busy || !canExtract) return;
                  fileRef.current?.click();
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (!busy && canExtract) setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              >
                <span className="mb-4 inline-flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary shadow-sm">
                  <CloudUpload className="size-7" />
                </span>
                <p className="text-base font-medium text-foreground">
                  Drag or drop files, or{" "}
                  <span className="font-semibold text-primary">Browse</span>
                </p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {chosenName || "PDF, Word, Excel, or image"}
                </p>
              </div>
              <Textarea
                id="ticket-email-body"
                className="min-h-28"
                value={emailBody}
                disabled={busy || !canExtract}
                placeholder="Or paste the customer email"
                onChange={(event) => setEmailBody(event.target.value)}
              />
              <Button
                type="submit"
                className="h-12 w-full text-base font-semibold shadow-sm"
                disabled={busy || !canExtract || (!chosenName && !emailText)}
                aria-busy={busy}
              >
                {busy ? <Loader2 className="animate-spin" /> : null}
                {extractingEmail
                  ? "Extracting…"
                  : uploading
                    ? "Uploading…"
                    : emailText && !chosenName
                      ? "Extract"
                      : emailText
                        ? "Upload and extract"
                        : "Upload"}
              </Button>
            </form>
          </div>
        </div>
      ) : null}
      {groupUploadOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close group upload"
            onClick={closeGroupUpload}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="group-upload-title"
            className="relative z-10 w-full max-w-lg rounded-2xl bg-card p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="group-upload-title"
                className="text-xl font-semibold tracking-tight"
              >
                Upload document group
              </h2>
              <button
                type="button"
                className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label="Close"
                onClick={closeGroupUpload}
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Upload 2+ documents that contain parts of the same line items.
              They will be merged by position after extraction.
            </p>
            <div className="mt-4 space-y-3">
              <input
                ref={groupFileRef}
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.tif,.tiff,.webp,application/pdf"
                disabled={busy || !canExtract}
                className="sr-only"
                onChange={(event) => addGroupFiles(event.target.files)}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full"
                disabled={busy || !canExtract}
                onClick={() => groupFileRef.current?.click()}
              >
                <FolderOpen className="mr-2 size-4" />
                Add files
              </Button>
              {groupFiles.length > 0 ? (
                <div className="max-h-48 space-y-1 overflow-auto rounded-lg border p-2">
                  {groupFiles.map((file, index) => (
                    <div
                      key={`${file.name}-${index}`}
                      className="flex items-center justify-between gap-2 rounded px-2 py-1 text-sm hover:bg-muted"
                    >
                      <span className="truncate">{file.name}</span>
                      <button
                        type="button"
                        className="shrink-0 text-muted-foreground hover:text-destructive"
                        onClick={() => removeGroupFile(index)}
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
              <Button
                type="button"
                className="h-12 w-full text-base font-semibold shadow-sm"
                disabled={busy || !canExtract || groupFiles.length < 2}
                aria-busy={uploadingGroup}
                onClick={() => onGroupUpload(groupFiles)}
              >
                {uploadingGroup ? <Loader2 className="animate-spin" /> : null}
                {uploadingGroup
                  ? "Uploading…"
                  : `Upload ${groupFiles.length} files as group`}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
      <RfqSources sources={sources} onDownload={onDownloadEmail} />
      {documents.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {documentQuery
            ? "No documents match your search."
            : "No documents yet."}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-sm font-bold text-foreground">
              <th className="w-16 px-3 py-2">Id</th>
              <th className="px-3 py-2">Name</th>
              <th className="w-28 px-3 py-2">Line Items</th>
              <th className="w-24 px-3 py-2">Active</th>
              <th className="w-24 px-3 py-2">Inactive</th>
              <th className="w-36 px-3 py-2">Total Quantity</th>
              <th className="w-28 px-3 py-2">
                <span className="sr-only">Download</span>
              </th>
              <th className="w-12 px-3 py-2">
                <span className="sr-only">Delete</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {Object.entries(groupedDocs).map(([groupKey, groupDocs]) => {
              const isGroup =
                !groupKey.startsWith("single-") && groupDocs.length > 1;
              const groupId = isGroup ? groupDocs[0]?.groupId : null;

              return groupDocs.map((doc, index) => {
                const extracting =
                  doc.extractionStatus ===
                    DOCUMENT_EXTRACTION_STATUSES.RUNNING ||
                  doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.PENDING;
                const failed =
                  doc.extractionStatus === DOCUMENT_EXTRACTION_STATUSES.FAILED;
                const notRead =
                  doc.extractionStatus ===
                  DOCUMENT_EXTRACTION_STATUSES.NOT_STARTED;
                const notes = failed
                  ? [doc.extractionError].filter(Boolean)
                  : (doc.extractionWarnings ?? []);
                const lineCount = doc.extractedLineCount ?? 0;
                const activeCount = doc.activeLineCount ?? lineCount;
                const showCounts = !failed && !extracting && !notRead;
                const isFirstInGroup = isGroup && index === 0;
                const isLastInGroup = isGroup && index === groupDocs.length - 1;

                return (
                  <tr
                    key={doc.id}
                    className={cn(
                      extracting && "bg-primary/10",
                      failed && "bg-destructive/10",
                      isGroup && "bg-indigo-50/50 dark:bg-indigo-950/20",
                    )}
                  >
                    <td className="px-3 py-2 tabular-nums">
                      {isFirstInGroup ? (
                        <span className="inline-flex items-center gap-1">
                          <FolderOpen className="size-3 text-indigo-600" />
                          {doc.id}
                        </span>
                      ) : (
                        doc.id
                      )}
                    </td>
                    <td className="max-w-0 px-3 py-2">
                      <OverflowCell
                        text={
                          (doc.version ?? 1) > 1
                            ? `${doc.fileName} (version ${doc.version})`
                            : doc.fileName
                        }
                        className={
                          isGroup && !isFirstInGroup ? "pl-4" : undefined
                        }
                      />
                      {notes.map((note) => (
                        <p
                          key={note}
                          className={cn(
                            "text-xs",
                            failed
                              ? "text-destructive"
                              : "text-amber-800 dark:text-amber-200",
                          )}
                        >
                          {note}
                        </p>
                      ))}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {failed ? (
                        <span className="font-medium text-destructive">
                          Extraction failed
                        </span>
                      ) : notRead ? (
                        <span className="font-medium">Not read</span>
                      ) : extracting ? (
                        <span className="inline-flex items-center gap-1 font-medium text-primary">
                          <Loader2 className="size-3 animate-spin" />
                          {lineCount}
                        </span>
                      ) : (
                        lineCount
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {showCounts ? activeCount : ""}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {showCounts ? Math.max(lineCount - activeCount, 0) : ""}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {failed || notRead
                        ? ""
                        : totalQuantity(lineItems, doc.id)}
                    </td>
                    <td className="space-y-1 px-3 py-2">
                      {(failed || notRead) && canExtract ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={startingExtractionId !== null}
                          aria-label={`${failed ? "Try again" : "Extract"}: ${doc.fileName}`}
                          onClick={() => onExtract(doc.id)}
                        >
                          {startingExtractionId === doc.id ? (
                            <Loader2 className="animate-spin" />
                          ) : null}
                          {failed ? "Try again" : "Extract"}
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onDownload(doc)}
                      >
                        Download
                      </Button>
                    </td>
                    <td className="px-3 py-2">
                      {documentsLocked ? null : isGroup ? (
                        isLastInGroup && groupId ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="bg-background text-destructive hover:bg-background hover:text-destructive"
                            disabled={deleting}
                            onClick={() => onRequestDeleteGroup(groupId)}
                          >
                            Remove group
                          </Button>
                        ) : null
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="bg-background text-destructive hover:bg-background hover:text-destructive"
                          aria-label={`Remove ${doc.fileName}`}
                          disabled={deleting}
                          onClick={() => onRequestDelete(doc.id)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              });
            })}
          </tbody>
        </table>
      )}
    </div>
  );
};
