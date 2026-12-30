import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z, type ZodRawShape } from "zod";
import { api, health, log, login, query, type Json } from "./api.js";
import { confirmAction } from "./confirm.js";

const DEFAULT_LINES_PER_PAGE = 50;
const MAX_PAGE_SIZE = 100;
const ROLE_NAMES: Record<number, string> = { 1: "Super Admin", 2: "Admin", 3: "User" };

const id = (what: string) => z.number().int().positive().describe(what);
const date = z
  .string()
  .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use YYYY-MM-DD.")
  .describe("YYYY-MM-DD");
const masterStatus = z.enum(["ACTIVE", "INACTIVE"]);
const role = z
  .union([z.literal(1), z.literal(2), z.literal(3)])
  .describe("1 = Super Admin, 2 = Admin, 3 = User");
const paging = {
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(MAX_PAGE_SIZE).optional(),
};
const search = z.string().optional().describe("Search text");

const rfqHeader = {
  customerRfqNumber: z.string().optional(),
  docNumber: z.string().optional(),
  customer: z.string().optional(),
  companyName: z.string().optional(),
  buyerEmail: z.string().optional(),
  receivedDate: date.optional(),
  closingDate: date.optional(),
  closingTime: z.string().optional().describe("HH:MM, 24-hour"),
  deliveryDate: date.optional(),
  deliveryLocation: z.string().optional(),
  deliveryAddress: z.string().optional(),
};
const makerPart = z.object({ name: z.string(), partNumber: z.string().default("") });
const lineFields = {
  customerItemNumber: z.string().optional(),
  description: z.string().min(1).optional(),
  productName: z.string().optional(),
  quantity: z.string().min(1).optional().describe('Text, for example "12"'),
  unitOfMeasure: z.string().optional(),
  currency: z.string().optional(),
  technicalSpecification: z.string().optional(),
  manufacturers: z.array(makerPart).optional().describe("Replaces the current list"),
  extraFields: z
    .record(z.union([z.string(), z.array(z.string())]))
    .optional()
    .describe("Values of extra template fields, by field key"),
};
const productMakers = z.array(
  z.object({ manufacturerId: id("Manufacturer ID"), partNumber: z.string().min(1) }),
);
const supplierFields = {
  name: z.string().min(1).optional(),
  supplierType: z.enum(["LOCAL", "GLOBAL"]).optional(),
  country: z.string().optional(),
  region: z.string().optional(),
  website: z.string().optional(),
  email: z.string().optional(),
  isManufacturer: z.boolean().optional(),
  manufacturerId: z.number().int().positive().nullable().optional(),
  status: masterStatus.optional(),
};
const templateFields = z.array(
  z.object({
    key: z
      .string()
      .min(1)
      .describe("Key from get_field_catalog, or custom_<name> for a custom field"),
    required: z.enum(["NO", "ALWAYS", "SPARES"]).default("NO"),
    showToSupplier: z.boolean().default(true),
    custom: z
      .object({
        label: z.string().min(1),
        dataType: z.enum(["TEXT", "NUMBER", "DATE", "LIST", "KEY_VALUE"]),
        description: z.string().default(""),
        matchRole: z
          .enum(["NONE", "CATEGORY", "MAKER", "PARENT_OEM", "DESCRIPTIVE"])
          .default("NONE"),
      })
      .optional()
      .describe("Only for custom fields"),
  }),
);

/** Values the caller actually sent; the app's update calls replace the whole record. */
const given = (values: Json) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
const pick = (source: Json, shape: ZodRawShape) =>
  Object.fromEntries(Object.keys(shape).map((key) => [key, source[key] ?? ""]));
const list = (values: Json) => {
  const lines = Object.entries(given(values)).map(
    ([key, value]) =>
      `- ${key}: ${key === "password" ? "(hidden)" : typeof value === "string" ? value : JSON.stringify(value)}`,
  );
  if (!lines.length) throw new Error("Give at least one value to change.");
  return lines.join("\n");
};
const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

const getRfq = (rfqId: number) => api<Json>("GET", `/rfqs/${rfqId}`);
const rfqName = (rfq: Json) =>
  `${rfq.internalId}${rfq.customer ? ` (${rfq.customer})` : ""}`;
const rfqSummary = (rfq: Json) => ({
  id: rfq.id,
  internalId: rfq.internalId,
  status: rfq.status,
  assignedUserName: rfq.assignedUserName,
  templateName: rfq.templateName,
  activeLineCount: rfq.activeLineCount,
});
const findLine = (rfq: Json, lineItemId: number): Json => {
  const line = rfq.lineItems.find((item: Json) => item.id === lineItemId);
  if (!line) throw new Error(`Line item ${lineItemId} is not on ${rfq.internalId}.`);
  return line;
};
const lineName = (line: Json) =>
  `item ${line.customerItemNumber || line.id} "${line.productName || line.description}"`;
const describeLine = async (rfqId: number, lineItemId: number) => {
  const rfq = await getRfq(rfqId);
  return `${lineName(findLine(rfq, lineItemId))} on ${rfqName(rfq)}`;
};
const lineMakers = (input: Json) =>
  input.manufacturers
    ? {
        manufacturer: input.manufacturers[0]?.name ?? "",
        partNumber: input.manufacturers[0]?.partNumber ?? "",
      }
    : {};
const userName = async (userId: number) => {
  const { items } = await api<{ items: Json[] }>("GET", "/users/assignable");
  const user = items.find((item) => item.id === userId);
  if (!user) throw new Error(`User ${userId} cannot be assigned. See list_assignable_users.`);
  return `${user.name} (${user.email})`;
};
const productInput = (product: Json) => ({
  partDescription: product.partDescription,
  category: product.category,
  model: product.model,
  technicalSpecification: product.technicalSpecification,
  status: product.status,
  manufacturers: product.manufacturers.map((link: Json) => ({
    manufacturerId: link.manufacturerId,
    partNumber: link.partNumber,
  })),
  supplierIds: product.suppliers.map((link: Json) => link.supplierId),
});
const capabilitiesInput = async (supplierId: number) => {
  const current = await api<Json>("GET", `/suppliers/${supplierId}/capabilities`);
  return {
    manufacturers: current.manufacturers.map((link: Json) => ({
      manufacturerId: link.manufacturerId,
      sparesAuthorized: link.sparesAuthorized,
    })),
    categories: current.categories,
  };
};
const templateInput = (template: Json) => ({
  name: template.name,
  description: template.description,
  status: template.status,
  fields: template.fields.map((field: Json) => ({
    key: field.key,
    required: field.required,
    showToSupplier: field.showToSupplier,
    ...(field.isCustom
      ? {
          custom: {
            label: field.label,
            dataType: field.dataType,
            description: field.description,
            matchRole: field.matchRole,
          },
        }
      : {}),
  })),
});

export const registerTools = (server: McpServer): number => {
  let count = 0;

  const run = async (name: string, action: () => Promise<unknown>) => {
    try {
      return { content: [{ type: "text" as const, text: text(await action()) }] };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`${name} failed: ${message}`);
      return { isError: true, content: [{ type: "text" as const, text: message }] };
    }
  };

  const read = <S extends ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    action: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>,
  ) => {
    count += 1;
    server.registerTool(
      name,
      { description, inputSchema: shape as ZodRawShape, annotations: { readOnlyHint: true } },
      (args: Json) => run(name, () => action(args as never)),
    );
  };

  /** A tool that changes something: `describe` says what, and the user must agree. */
  const write = <S extends ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    describe: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<string> | string,
    action: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>,
  ) => {
    count += 1;
    server.registerTool(
      name,
      {
        description: `${description} Needs the user's confirmation.`,
        inputSchema: {
          ...shape,
          confirmation_code: z
            .string()
            .optional()
            .describe("Leave out at first. Send the code only after the user has said yes."),
        } as ZodRawShape,
        annotations: { readOnlyHint: false, destructiveHint: false },
      },
      (input: Json) =>
        run(name, async () => {
          const { confirmation_code: code, ...args } = input;
          const summary = await describe(args as never);
          const outcome = await confirmAction(server, name, args, summary, code);
          return outcome.approved ? action(args as never) : outcome.message;
        }),
    );
  };

  // ---- Session and health ----
  count += 1;
  server.registerTool(
    "auth_login",
    {
      description:
        "Sign in to the RFQ app. Not needed when the server's settings already hold a sign-in.",
      inputSchema: { email: z.string().email(), password: z.string().min(1) } as ZodRawShape,
    },
    (args: Json) =>
      run("auth_login", async () => {
        const user = await login(args.email, args.password);
        return `Signed in as ${user.name} (${ROLE_NAMES[user.role]}).`;
      }),
  );
  read("get_current_user", "Who is signed in, and their role.", {}, () => api("GET", "/auth/me"));
  read("check_health", "Whether the RFQ app and its database are running.", {}, health);

  // ---- Users ----
  read("list_users", "List or search users. Super Admin only.", { q: search, ...paging }, (args) =>
    api("GET", `/users${query(args)}`),
  );
  read("list_assignable_users", "Users an RFQ can be assigned to. Admin and up.", {}, () =>
    api("GET", "/users/assignable"),
  );
  write(
    "create_user",
    "Create a user. Super Admin only.",
    { name: z.string().min(1), email: z.string().email(), role, password: z.string().min(1) },
    (args) => `Create a ${ROLE_NAMES[args.role]} account:\n${list(args)}`,
    (args) => api("POST", "/users", args),
  );
  write(
    "update_user",
    "Change a user's name, email, role or password. Super Admin only.",
    {
      userId: id("User ID"),
      name: z.string().min(1).optional(),
      email: z.string().email().optional(),
      role: role.optional(),
      password: z.string().min(1).optional(),
    },
    async ({ userId, ...changes }) => {
      const user = await api<Json>("GET", `/users/${userId}`);
      return `Change user ${user.name} (${user.email}):\n${list(changes)}`;
    },
    async ({ userId, ...changes }) => {
      const user = await api<Json>("GET", `/users/${userId}`);
      return api("PATCH", `/users/${userId}`, {
        name: user.name,
        email: user.email,
        role: user.role,
        ...given(changes),
      });
    },
  );

  // ---- RFQs ----
  read(
    "list_rfqs",
    "List or search RFQs. Users see only RFQs assigned to them. Email RFQs that nobody has yet are in the unassigned view.",
    {
      view: z.enum(["unassigned", "assigned", "history"]).optional(),
      q: z.string().optional().describe("Internal ID, RFQ No. or DOC No."),
      status: z
        .enum([
          "NEW", "UNASSIGNED", "ASSIGNED", "EXTRACTION", "REVIEW", "SUPPLIER_IDENTIFICATION",
          "SUPPLIER_ENQUIRY", "WAITING_FOR_QUOTES", "SUPPLIER_SELECTION", "COMMERCIAL",
          "QUOTE_READY", "QUOTE_SUBMITTED", "COMPLETED", "CLOSED",
        ])
        .optional(),
      assignedUserId: id("User ID").optional(),
      dateFrom: date.optional(),
      dateTo: date.optional(),
      sort: z.enum(["created", "activity"]).optional(),
      ...paging,
    },
    async (args) => {
      const result = await api<Json>("GET", `/rfqs${query(args)}`);
      const items = result.items.map(({ templateFields: _fields, headerFields: _header, ...rfq }: Json) => rfq);
      return { ...result, items };
    },
  );
  read(
    "get_rfq",
    "One RFQ with its documents, line items, product and supplier matches, enquiries and supplier replies. Line items come in pages.",
    {
      rfqId: id("RFQ ID (the number, not the RFQ-1000 style ID)"),
      linePage: z.number().int().min(1).default(1),
      linesPerPage: z.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_LINES_PER_PAGE),
    },
    async ({ rfqId, linePage, linesPerPage }) => {
      const { activityLog: _log, templateFields, lineItems, ...rfq } = await getRfq(rfqId);
      const start = (linePage - 1) * linesPerPage;
      return {
        ...rfq,
        templateFields: templateFields.map((field: Json) => `${field.key}: ${field.label}`),
        totalLines: lineItems.length,
        linePage,
        lineItems: lineItems.slice(start, start + linesPerPage),
      };
    },
  );
  read(
    "get_rfq_activity",
    "An RFQ's status history and activity log, with AI token use.",
    { rfqId: id("RFQ ID") },
    async ({ rfqId }) => {
      const rfq = await getRfq(rfqId);
      return {
        internalId: rfq.internalId,
        statusHistory: rfq.statusHistory,
        activityLog: rfq.activityLog,
      };
    },
  );
  write(
    "create_rfq",
    "Create an RFQ. Needs an RFQ No. or a DOC No. If one already exists, that RFQ is returned. Admin and up.",
    rfqHeader,
    (args) => `Create an RFQ:\n${list(args)}`,
    async (args) => {
      const rfq = await api<Json>("POST", "/rfqs", given(args));
      return { created: rfq.created, ...rfqSummary(rfq) };
    },
  );
  write(
    "update_rfq_header",
    "Change an RFQ's details. Fields left out stay as they are. Admin and up.",
    { rfqId: id("RFQ ID"), ...rfqHeader },
    async ({ rfqId, ...changes }) =>
      `Change the details of ${rfqName(await getRfq(rfqId))}:\n${list(changes)}`,
    async ({ rfqId, ...changes }) => {
      const rfq = await getRfq(rfqId);
      const saved = await api<Json>("PUT", `/rfqs/${rfqId}`, {
        ...pick(rfq, rfqHeader),
        ...given(changes),
      });
      return { ...rfqSummary(saved), ...pick(saved, rfqHeader) };
    },
  );
  write(
    "assign_rfq",
    "Assign an RFQ to a user, or remove the assignee with null. Admin and up.",
    { rfqId: id("RFQ ID"), userId: z.number().int().positive().nullable() },
    async ({ rfqId, userId }) => {
      const name = rfqName(await getRfq(rfqId));
      return userId === null
        ? `Remove the assignee of ${name}.`
        : `Assign ${name} to ${await userName(userId)}.`;
    },
    async ({ rfqId, userId }) =>
      rfqSummary(await api("POST", `/rfqs/${rfqId}/assign`, { assignedUserId: userId })),
  );
  write(
    "assign_rfqs_bulk",
    "Assign several RFQs to one user. Admin and up.",
    { rfqIds: z.array(id("RFQ ID")).min(1).max(MAX_PAGE_SIZE), userId: id("User ID") },
    async ({ rfqIds, userId }) => {
      const names = await Promise.all(rfqIds.map(async (rfqId) => rfqName(await getRfq(rfqId))));
      return `Assign ${names.length} RFQs to ${await userName(userId)}: ${names.join(", ")}.`;
    },
    ({ rfqIds, userId }) => api("POST", "/rfqs/assign", { rfqIds, assignedUserId: userId }),
  );
  write(
    "set_rfq_outcome",
    "Finish an RFQ. CLOSED stops it without a quote; COMPLETED works only after a quote is submitted. A finished RFQ cannot be changed. Admin and up.",
    { rfqId: id("RFQ ID"), outcome: z.enum(["COMPLETED", "CLOSED"]) },
    async ({ rfqId, outcome }) =>
      `Set ${rfqName(await getRfq(rfqId))} to ${outcome}. It cannot be changed afterwards.`,
    async ({ rfqId, outcome }) =>
      rfqSummary(await api("POST", `/rfqs/${rfqId}/outcome`, { status: outcome })),
  );

  // ---- Documents ----
  read(
    "get_extraction_status",
    "How far reading each of an RFQ's documents has got. Documents are uploaded in the app.",
    { rfqId: id("RFQ ID") },
    async ({ rfqId }) => {
      const rfq = await getRfq(rfqId);
      return {
        status: rfq.status,
        documents: rfq.documents.map((doc: Json) => ({
          id: doc.id,
          fileName: doc.fileName,
          extractionStatus: doc.extractionStatus,
          extractionProgress: doc.extractionProgress,
          extractedLineCount: doc.extractedLineCount,
        })),
      };
    },
  );

  // ---- Line items ----
  write(
    "create_line_item",
    "Add a line item to an RFQ.",
    {
      rfqId: id("RFQ ID"),
      ...lineFields,
      description: z.string().min(1),
      quantity: z.string().min(1).describe('Text, for example "12"'),
    },
    async ({ rfqId, ...line }) =>
      `Add a line item to ${rfqName(await getRfq(rfqId))}:\n${list(line)}`,
    ({ rfqId, ...line }) =>
      api("POST", `/rfqs/${rfqId}/line-items`, { ...given(line), ...lineMakers(line) }),
  );
  write(
    "update_line_item",
    "Change a line item. Fields left out stay as they are.",
    { rfqId: id("RFQ ID"), lineItemId: id("Line item ID"), ...lineFields },
    async ({ rfqId, lineItemId, ...changes }) =>
      `Change ${await describeLine(rfqId, lineItemId)}:\n${list(changes)}`,
    async ({ rfqId, lineItemId, ...changes }) => {
      const line = findLine(await getRfq(rfqId), lineItemId);
      return api("PUT", `/rfqs/${rfqId}/line-items/${lineItemId}`, {
        ...pick(line, lineFields),
        manufacturers: line.manufacturers,
        manufacturer: line.manufacturer,
        partNumber: line.partNumber,
        ...given(changes),
        extraFields: { ...line.extraFields, ...changes.extraFields },
        ...lineMakers(changes),
      });
    },
  );
  const setActive = async (rfqId: number, lineItemId: number, body: Json) => {
    const rfq = await api<Json>("PATCH", `/rfqs/${rfqId}/line-items/${lineItemId}/active`, body);
    const line = findLine(rfq, lineItemId);
    return { id: line.id, isActive: line.isActive, inactiveReason: line.inactiveReason };
  };
  write(
    "deactivate_line_item",
    "Leave a line item out of matching and enquiries. It can be made active again.",
    {
      rfqId: id("RFQ ID"),
      lineItemId: id("Line item ID"),
      reason: z.enum(["DUPLICATE", "NO_BID", "CUSTOMER_SUPPLIED", "MANUAL"]).default("MANUAL"),
    },
    async (args) =>
      `Set ${await describeLine(args.rfqId, args.lineItemId)} inactive. Reason: ${args.reason}.`,
    (args) => setActive(args.rfqId, args.lineItemId, { isActive: false, reason: args.reason }),
  );
  write(
    "activate_line_item",
    "Make an inactive line item active again.",
    { rfqId: id("RFQ ID"), lineItemId: id("Line item ID") },
    async (args) => `Set ${await describeLine(args.rfqId, args.lineItemId)} active.`,
    (args) => setActive(args.rfqId, args.lineItemId, { isActive: true }),
  );

  // ---- Matching ----
  write(
    "start_product_matching",
    "Match an RFQ's line items to catalogue products and suppliers. The RFQ must be in REVIEW. Runs in the background: check get_rfq until productMatchingStatus is COMPLETED.",
    { rfqId: id("RFQ ID") },
    async ({ rfqId }) => {
      const rfq = await getRfq(rfqId);
      return `Start product and supplier matching for ${rfqName(rfq)}, ${rfq.activeLineCount} active lines. Documents and lines are locked afterwards.`;
    },
    async ({ rfqId }) => {
      const rfq = await api<Json>("POST", `/rfqs/${rfqId}/product-match/start`);
      return { ...rfqSummary(rfq), productMatchingStatus: rfq.productMatchingStatus };
    },
  );
  write(
    "confirm_product_match",
    "Confirm one of the suggested catalogue products on a line item.",
    {
      rfqId: id("RFQ ID"),
      lineItemId: id("Line item ID"),
      optionIndex: z.number().int().min(0).default(0).describe("optionIndex from productMatches"),
    },
    async (args) => {
      const rfq = await getRfq(args.rfqId);
      const line = findLine(rfq, args.lineItemId);
      const match = line.productMatches.find(
        (option: Json) => option.optionIndex === args.optionIndex && option.productId,
      );
      if (!match) throw new Error("There is no suggested product with that optionIndex.");
      return `Confirm "${match.productName}" (${match.manufacturerName} ${match.partNumber}) for ${lineName(line)} on ${rfqName(rfq)}.`;
    },
    async (args) => {
      const line = await api<Json>(
        "POST",
        `/rfqs/${args.rfqId}/line-items/${args.lineItemId}/product-match/confirm`,
        { optionIndex: args.optionIndex },
      );
      return { id: line.id, productMatches: line.productMatches, supplierMatches: line.supplierMatches };
    },
  );
  const lineSupplier = {
    rfqId: id("RFQ ID"),
    lineItemId: id("Line item ID"),
    supplierId: id("Supplier ID"),
  };
  const selectSupplier = async (
    args: { rfqId: number; lineItemId: number; supplierId: number },
    selected: boolean,
  ) => {
    const rfq = await api<Json>("PUT", `/rfqs/${args.rfqId}/supplier-selection`, {
      supplierId: args.supplierId,
      lineItemIds: [args.lineItemId],
      selected,
    });
    return { id: args.lineItemId, supplierMatches: findLine(rfq, args.lineItemId).supplierMatches };
  };
  write(
    "confirm_supplier_match",
    "Tick a supplier on a line item so it gets the item in its enquiry. A supplier that was not suggested is added. Works after matching.",
    lineSupplier,
    async (args) => {
      const { name } = await supplierOf(args.supplierId);
      return `Include ${await describeLine(args.rfqId, args.lineItemId)} in the enquiry to ${name}.`;
    },
    async (args) => {
      const line = findLine(await getRfq(args.rfqId), args.lineItemId);
      if (line.supplierMatches.some((match: Json) => match.supplierId === args.supplierId)) {
        return selectSupplier(args, true);
      }
      const saved = await api<Json>(
        "POST",
        `/rfqs/${args.rfqId}/line-items/${args.lineItemId}/supplier-match`,
        { supplierId: args.supplierId },
      );
      return { id: saved.id, supplierMatches: saved.supplierMatches };
    },
  );
  write(
    "reject_supplier_match",
    "Untick a supplier on a line item so it does not get the item in its enquiry.",
    lineSupplier,
    async (args) => {
      const rfq = await getRfq(args.rfqId);
      const line = findLine(rfq, args.lineItemId);
      const match = line.supplierMatches.find((item: Json) => item.supplierId === args.supplierId);
      if (!match) throw new Error("That supplier is not on this line item.");
      return `Leave ${lineName(line)} on ${rfqName(rfq)} out of the enquiry to ${match.supplierName}.`;
    },
    (args) => selectSupplier(args, false),
  );

  // ---- Enquiries and mail ----
  read(
    "preview_enquiry",
    "What each supplier enquiry on an RFQ will contain.",
    { rfqId: id("RFQ ID"), supplierId: id("Only this supplier").optional() },
    async ({ rfqId, supplierId }) => {
      const previews = await api<Json[]>("GET", `/rfqs/${rfqId}/enquiries/preview`);
      return supplierId ? previews.filter((item) => item.supplierId === supplierId) : previews;
    },
  );
  const enquirySummary = (rfq: Json) => ({
    status: rfq.status,
    enquiries: rfq.enquiries.map((enquiry: Json) => ({
      id: enquiry.id,
      supplierName: enquiry.supplierName,
      toEmail: enquiry.toEmail,
      status: enquiry.status,
      itemCount: enquiry.items.length,
    })),
  });
  // Approving is left to people in the app; no tool does it.
  read(
    "get_sourcing_status",
    "Supplier eligibility with reasons and scores, exceptions, shortlist approval, and the version, approval and delivery of each enquiry of an RFQ.",
    { rfqId: id("RFQ ID") },
    ({ rfqId }) => api("GET", `/rfqs/${rfqId}/sourcing`),
  );
  write(
    "submit_shortlist",
    "Send the ticked suppliers of an RFQ to the approver. Approval itself is done by a person in the app.",
    { rfqId: id("RFQ ID") },
    async ({ rfqId }) => `Submit the supplier shortlist of ${rfqName(await getRfq(rfqId))} for approval.`,
    ({ rfqId }) => api("POST", `/rfqs/${rfqId}/shortlist/submit`),
  );
  write(
    "set_enquiry_terms",
    "Set the quote deadline and terms of enquiries. Changing an enquiry that was submitted or approved makes a new version that needs approval again.",
    {
      rfqId: id("RFQ ID"),
      enquiryIds: z.array(id("Enquiry ID")).min(1),
      deadline: z.string().datetime({ offset: true }).describe("ISO time with zone"),
      deliveryTerms: z.string().default(""),
      paymentTerms: z.string().default(""),
      quoteValidityDays: z.number().int().positive().nullable().default(null),
      notes: z.string().default(""),
    },
    async ({ rfqId, enquiryIds, deadline }) =>
      `Set the deadline ${deadline} and the terms of ${enquiryIds.length} enquiries on ${rfqName(await getRfq(rfqId))}.`,
    ({ rfqId, enquiryIds, deadline, ...terms }) =>
      api("PUT", `/rfqs/${rfqId}/enquiries/terms`, { enquiryIds, deadline, terms }),
  );
  write(
    "submit_enquiries",
    "Send prepared enquiries to the approver. Each needs a deadline first.",
    { rfqId: id("RFQ ID"), enquiryIds: z.array(id("Enquiry ID")).min(1) },
    async ({ rfqId, enquiryIds }) =>
      `Submit ${enquiryIds.length} enquiries of ${rfqName(await getRfq(rfqId))} for approval.`,
    ({ rfqId, enquiryIds }) => api("POST", `/rfqs/${rfqId}/enquiries/submit`, { enquiryIds }),
  );
  write(
    "create_enquiry",
    "Prepare draft enquiries for the approved supplier shortlist of an RFQ, or bring them up to date. Fails until the shortlist is approved in the app. Nothing is sent.",
    { rfqId: id("RFQ ID") },
    async ({ rfqId }) =>
      `Build draft enquiries for the ticked suppliers of ${rfqName(await getRfq(rfqId))}. Nothing is sent.`,
    async ({ rfqId }) => enquirySummary(await api("POST", `/rfqs/${rfqId}/enquiries`)),
  );
  write(
    "send_enquiry",
    "Email enquiries to suppliers from the signed-in user's Outlook, which must be connected in the app. Works only for approved enquiries; a version is never sent twice. The email is real when the app runs with MAIL_MODE=live, otherwise simulated.",
    { rfqId: id("RFQ ID"), enquiryIds: z.array(id("Enquiry ID")).min(1) },
    async ({ rfqId, enquiryIds }) => {
      const rfq = await getRfq(rfqId);
      const lines = await Promise.all(enquiryIds.map(async (enquiryId) => {
        const enquiry = rfq.enquiries.find((item: Json) => item.id === enquiryId);
        if (!enquiry) throw new Error(`Enquiry ${enquiryId} is not on ${rfq.internalId}.`);
        const { email } = await supplierOf(enquiry.supplierId);
        return `- ${enquiry.supplierName} <${email || "NO EMAIL SAVED"}>, ${enquiry.items.length} items`;
      }));
      return `SEND EMAIL for ${rfqName(rfq)} to:\n${lines.join("\n")}`;
    },
    async ({ rfqId, enquiryIds }) =>
      enquirySummary(await api("POST", `/rfqs/${rfqId}/enquiries/send`, { enquiryIds })),
  );
  read("check_mail_connection", "Whether the signed-in user's Outlook is connected.", {}, () =>
    api("GET", "/mail/microsoft/status"),
  );
  read(
    "get_rfq_intake_emails",
    "Emails read from the common RFQ mailbox and what became of them. Super Admin only.",
    paging,
    (args) => api("GET", `/mail/rfq-mailbox/emails${query(args)}`),
  );
  write(
    "check_rfq_mailbox_now",
    "Read the common RFQ mailbox now and create RFQs from new emails. It must be connected in the app. Super Admin only.",
    {},
    () => "Read the common RFQ mailbox now. New customer emails become RFQs.",
    () => api("POST", "/mail/rfq-mailbox/check"),
  );

  // ---- Products ----
  const listProducts = (args: Json) => api("GET", `/products${query(args)}`);
  read(
    "list_products",
    "List catalogue products. Admin and up.",
    { q: search, status: masterStatus.optional(), ...paging },
    listProducts,
  );
  read(
    "search_products",
    "Find catalogue products by text. Admin and up.",
    { q: z.string().min(1) },
    listProducts,
  );
  const productOf = (productId: number) => api<Json>("GET", `/products/${productId}`);
  read(
    "get_product",
    "One product with its manufacturers, part numbers and suppliers. Admin and up.",
    { productId: id("Product ID") },
    ({ productId }) => productOf(productId),
  );
  const productFields = {
    category: z.string().optional(),
    model: z.string().optional(),
    technicalSpecification: z.string().optional(),
    status: masterStatus.optional(),
    supplierIds: z.array(id("Supplier ID")).optional(),
  };
  write(
    "create_product",
    "Add a catalogue product. Needs at least one manufacturer with a part number. Admin and up.",
    { partDescription: z.string().min(1), manufacturers: productMakers.min(1), ...productFields },
    (args) => `Create a product:\n${list(args)}`,
    (args) => api("POST", "/products", given(args)),
  );
  write(
    "update_product",
    "Change a product. Lists replace the current ones; fields left out stay. Admin and up.",
    {
      productId: id("Product ID"),
      partDescription: z.string().min(1).optional(),
      manufacturers: productMakers.min(1).optional(),
      ...productFields,
    },
    async ({ productId, ...changes }) =>
      `Change product "${(await productOf(productId)).partDescription}":\n${list(changes)}`,
    async ({ productId, ...changes }) =>
      api("PATCH", `/products/${productId}`, {
        ...productInput(await productOf(productId)),
        ...given(changes),
      }),
  );
  write(
    "link_manufacturer_to_product",
    "Add a manufacturer and part number to a product, or change its part number. Admin and up.",
    {
      productId: id("Product ID"),
      manufacturerId: id("Manufacturer ID"),
      partNumber: z.string().min(1),
    },
    async (args) => {
      const product = await productOf(args.productId);
      const maker = await manufacturerOf(args.manufacturerId);
      return `Set ${maker.name} part number ${args.partNumber} on product "${product.partDescription}".`;
    },
    async ({ productId, ...link }) => {
      const input = productInput(await productOf(productId));
      const others = input.manufacturers.filter(
        (item: Json) => item.manufacturerId !== link.manufacturerId,
      );
      return api("PATCH", `/products/${productId}`, { ...input, manufacturers: [...others, link] });
    },
  );

  // ---- Manufacturers ----
  const manufacturerOf = (manufacturerId: number) =>
    api<Json>("GET", `/manufacturers/${manufacturerId}`);
  const manufacturerFields = {
    country: z.string().optional(),
    canSellDirectly: z.boolean().optional(),
    notes: z.string().optional(),
    status: masterStatus.optional(),
    parentId: z.number().int().positive().nullable().optional().describe("Main manufacturer it is grouped under"),
  };
  read(
    "list_manufacturers",
    "List or search manufacturers. Admin and up.",
    { q: search, country: z.string().optional(), status: masterStatus.optional(), ...paging },
    (args) => api("GET", `/manufacturers${query(args)}`),
  );
  read(
    "get_manufacturer",
    "One manufacturer. Admin and up.",
    { manufacturerId: id("Manufacturer ID") },
    ({ manufacturerId }) => manufacturerOf(manufacturerId),
  );
  write(
    "create_manufacturer",
    "Add a manufacturer. Admin and up.",
    { name: z.string().min(1), ...manufacturerFields },
    (args) => `Create a manufacturer:\n${list(args)}`,
    (args) => api("POST", "/manufacturers", given(args)),
  );
  write(
    "update_manufacturer",
    "Change a manufacturer. Fields left out stay as they are. Admin and up.",
    {
      manufacturerId: id("Manufacturer ID"),
      name: z.string().min(1).optional(),
      ...manufacturerFields,
    },
    async ({ manufacturerId, ...changes }) =>
      `Change manufacturer ${(await manufacturerOf(manufacturerId)).name}:\n${list(changes)}`,
    async ({ manufacturerId, ...changes }) => {
      const { id: _id, parentName: _parent, ...current } = await manufacturerOf(manufacturerId);
      return api("PATCH", `/manufacturers/${manufacturerId}`, { ...current, ...given(changes) });
    },
  );

  // ---- Suppliers ----
  const listSuppliers = (args: Json) => api<{ items: Json[] }>("GET", `/suppliers${query(args)}`);
  /** Users may list suppliers but not open one, so fall back to the list for the name. */
  const supplierOf = async (supplierId: number): Promise<Json> => {
    const { items } = await listSuppliers({ pageSize: MAX_PAGE_SIZE });
    return (
      items.find((item) => item.id === supplierId) ??
      (await api<Json>("GET", `/suppliers/${supplierId}`))
    );
  };
  read(
    "list_suppliers",
    "List suppliers.",
    { q: search, country: z.string().optional(), status: masterStatus.optional(), ...paging },
    listSuppliers,
  );
  read("search_suppliers", "Find suppliers by text.", { q: z.string().min(1) }, listSuppliers);
  read(
    "get_supplier",
    "One supplier with the manufacturers and categories it covers. Admin and up.",
    { supplierId: id("Supplier ID") },
    async ({ supplierId }) => ({
      ...(await api<Json>("GET", `/suppliers/${supplierId}`)),
      capabilities: await api("GET", `/suppliers/${supplierId}/capabilities`),
    }),
  );
  write(
    "create_supplier",
    "Add a supplier. Admin and up.",
    { ...supplierFields, name: z.string().min(1), supplierType: z.enum(["LOCAL", "GLOBAL"]) },
    (args) => `Create a supplier:\n${list(args)}`,
    (args) => api("POST", "/suppliers", given(args)),
  );
  write(
    "update_supplier",
    "Change a supplier. Fields left out stay as they are. Admin and up.",
    { supplierId: id("Supplier ID"), ...supplierFields },
    async ({ supplierId, ...changes }) =>
      `Change supplier ${(await supplierOf(supplierId)).name}:\n${list(changes)}`,
    async ({ supplierId, ...changes }) => {
      const { id: _id, manufacturerName: _name, ...current } = await api<Json>(
        "GET",
        `/suppliers/${supplierId}`,
      );
      return api("PATCH", `/suppliers/${supplierId}`, { ...current, ...given(changes) });
    },
  );
  write(
    "update_supplier_manufacturers",
    "Replace the list of manufacturers a supplier sells. Admin and up.",
    {
      supplierId: id("Supplier ID"),
      manufacturers: z.array(
        z.object({ manufacturerId: id("Manufacturer ID"), sparesAuthorized: z.boolean().default(false) }),
      ),
    },
    async ({ supplierId, manufacturers }) => {
      const names = await Promise.all(
        manufacturers.map(async (link) => (await manufacturerOf(link.manufacturerId)).name),
      );
      return `Replace the manufacturers ${(await supplierOf(supplierId)).name} sells with: ${names.join(", ") || "none"}.`;
    },
    async ({ supplierId, manufacturers }) =>
      api("PUT", `/suppliers/${supplierId}/capabilities`, {
        ...(await capabilitiesInput(supplierId)),
        manufacturers,
      }),
  );
  write(
    "update_supplier_categories",
    "Replace the list of product categories a supplier covers. Admin and up.",
    { supplierId: id("Supplier ID"), categories: z.array(z.string().min(1)) },
    async ({ supplierId, categories }) =>
      `Replace the categories of ${(await supplierOf(supplierId)).name} with: ${categories.join(", ") || "none"}.`,
    async ({ supplierId, categories }) =>
      api("PUT", `/suppliers/${supplierId}/capabilities`, {
        ...(await capabilitiesInput(supplierId)),
        categories,
      }),
  );

  // ---- Templates ----
  const templateOf = (templateId: number) => api<Json>("GET", `/templates/${templateId}`);
  read(
    "list_templates",
    "List RFQ templates.",
    { includeInactive: z.boolean().optional() },
    (args) => api("GET", `/templates${query(args)}`),
  );
  read("get_field_catalog", "Fields a template can use. Admin and up.", {}, () =>
    api("GET", "/templates/field-catalog"),
  );
  write(
    "create_template",
    "Create an RFQ template. The 8 default fields are always included. Admin and up.",
    {
      name: z.string().min(1),
      description: z.string().optional(),
      fields: templateFields.default([]),
    },
    (args) => `Create an RFQ template:\n${list(args)}`,
    (args) => api("POST", "/templates", given(args)),
  );
  write(
    "update_template",
    "Change an RFQ template. A given field list replaces the current one. RFQs already using it keep their copy. Admin and up.",
    {
      templateId: id("Template ID"),
      name: z.string().min(1).optional(),
      description: z.string().optional(),
      status: masterStatus.optional(),
      fields: templateFields.optional(),
    },
    async ({ templateId, ...changes }) =>
      `Change template ${(await templateOf(templateId)).name}:\n${list(changes)}`,
    async ({ templateId, ...changes }) =>
      api("PUT", `/templates/${templateId}`, {
        ...templateInput(await templateOf(templateId)),
        ...given(changes),
      }),
  );
  write(
    "set_primary_template",
    "Make a template the primary one, listed first. Admin and up.",
    { templateId: id("Template ID") },
    async ({ templateId }) => `Make ${(await templateOf(templateId)).name} the primary template.`,
    ({ templateId }) => api("PATCH", `/templates/${templateId}/primary`, { isPrimary: true }),
  );
  write(
    "choose_rfq_template",
    "Choose the template of an RFQ. With reextract, all documents are read again and the extracted lines are replaced.",
    { rfqId: id("RFQ ID"), templateId: id("Template ID"), reextract: z.boolean().default(false) },
    async ({ rfqId, templateId, reextract }) => {
      const templates = await api<Json[]>("GET", "/templates");
      const template = templates.find((item) => item.id === templateId);
      if (!template) throw new Error(`Template ${templateId} was not found or is inactive.`);
      return `Use template ${template.name} for ${rfqName(await getRfq(rfqId))}.${reextract ? " All documents are read again and the extracted lines are REPLACED. This uses AI." : ""}`;
    },
    async (args) =>
      rfqSummary(
        await api("PUT", `/rfqs/${args.rfqId}/template`, {
          templateId: args.templateId,
          reextract: args.reextract,
        }),
      ),
  );

  return count;
};
