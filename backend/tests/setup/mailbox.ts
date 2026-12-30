import { vi } from "vitest";

type Fault = "REFUSED" | "LOST_BEFORE" | "LOST_AFTER";
type InboxMail = {
  id: string;
  from: string;
  subject?: string;
  body?: string;
  receivedAt?: string;
  conversationId?: string;
  files?: { name: string; content: Buffer; isInline?: boolean }[];
};

/** What the next sends run into, and what is in every user's inbox. */
export const mailbox = {
  sendFaults: [] as Fault[],
  searchFails: false,
  sendAttempts: 0,
  /** Undefined: the test mode's own simulated replies. */
  inbox: undefined as InboxMail[] | undefined,
  /** Message ids whose files cannot be read right now. */
  brokenFiles: new Set<string>(),
  pageSize: 50,
};

/** Use as `vi.mock("…/mockMail.js", mailboxMock)`. */
export const mailboxMock = async (
  importOriginal: () => Promise<typeof import("../../src/services/external/mockMail.js")>,
) => {
  const { AppError } = await import("../../src/utils/errors/index.js");
  const original = await importOriginal();
  const mockGraph: typeof original.mockGraph = async (token, path, init) => {
    if (path === "/me/sendMail") {
      mailbox.sendAttempts += 1;
      const fault = mailbox.sendFaults.shift();
      if (fault === "REFUSED") throw AppError(429 as never, "Too many requests.");
      if (fault === "LOST_BEFORE") throw new Error("socket hang up");
      const sent = await original.mockGraph(token, path, init);
      if (fault === "LOST_AFTER") throw new Error("socket hang up");
      return sent;
    }
    if (path.startsWith("/me/messages?") && mailbox.searchFails) throw new Error("search is down");
    if (mailbox.inbox && path.startsWith("/me/mailFolders/inbox/")) {
      const query = new URLSearchParams(path.split("?")[1]);
      const since = Date.parse((query.get("$filter") ?? "").replace("receivedDateTime ge ", ""));
      const skip = Number(query.get("skip") ?? 0);
      const all = mailbox.inbox
        .map((mail) => ({ ...mail, receivedAt: mail.receivedAt ?? new Date().toISOString() }))
        .filter((mail) => Date.parse(mail.receivedAt) >= since)
        .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
      query.set("skip", String(skip + mailbox.pageSize));
      return {
        value: all.slice(skip, skip + mailbox.pageSize).map((mail) => ({
          id: mail.id,
          subject: mail.subject ?? "",
          body: { contentType: "text", content: mail.body ?? "" },
          conversationId: mail.conversationId ?? "",
          receivedDateTime: mail.receivedAt,
          from: { emailAddress: { address: mail.from } },
        })),
        ...(all.length > skip + mailbox.pageSize
          ? { "@odata.nextLink": `https://graph.microsoft.com/v1.0${path.split("?")[0]}?${query}` }
          : {}),
      };
    }
    const id = /^\/me\/messages\/([^/]+)\/attachments$/.exec(path)?.[1];
    if (mailbox.inbox && id) {
      if (mailbox.brokenFiles.has(id)) throw new Error("files are not available");
      return {
        value: (mailbox.inbox.find((mail) => mail.id === id)?.files ?? []).map((file) => ({
          name: file.name,
          contentType: "application/octet-stream",
          isInline: file.isInline ?? false,
          contentBytes: file.content.toString("base64"),
        })),
      };
    }
    return original.mockGraph(token, path, init);
  };
  return { ...original, mockGraph: vi.fn(mockGraph).getMockImplementation()! };
};
