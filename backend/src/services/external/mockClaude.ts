import type Anthropic from "@anthropic-ai/sdk";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import {
  columnKeyFor,
  normalText,
  parseBuyLines,
  parseHeader,
  tableColumns,
} from "./mockDocumentReader.js";

/**
 * TEST MODE. Answers the app's Claude calls with fixed rules and no network.
 * It reads text documents only: scans and images return nothing.
 */

type Params = Pick<
  Anthropic.MessageCreateParamsNonStreaming,
  "messages" | "tools" | "model"
>;

const ITEMS_PER_DELTA = 10;
const DELTA_DELAY_MS = 60;
const CHARS_PER_TOKEN = 4;

const promptParts = (params: Params) => {
  const documents: string[] = [];
  const texts: string[] = [];
  params.messages.forEach((message) => {
    if (typeof message.content === "string") {
      texts.push(message.content);
      return;
    }
    message.content.forEach((block) => {
      if (block.type === "text") texts.push(block.text);
      if (block.type === "document" && block.source.type === "text") {
        documents.push(block.source.data);
      }
    });
  });
  return { document: documents.join("\n"), prompt: texts.join("\n") };
};

const extraSchemas = (tool: Anthropic.Tool | undefined) => {
  const items = (tool?.input_schema.properties as
    | { items?: { items?: { properties?: Record<string, unknown> } } }
    | undefined)?.items?.items?.properties;
  return ((items?.extraFields as { properties?: Record<string, { type?: string; items?: { type?: string } }> })
    ?.properties ?? {});
};

const extraValues = (
  schemas: ReturnType<typeof extraSchemas>,
  labelled: Record<string, string>,
) =>
  Object.fromEntries(
    Object.entries(schemas).map(([key, schema]) => {
      const value =
        Object.entries(labelled).find(
          ([label]) =>
            columnKeyFor(label) === key ||
            normalText(label) === normalText(key.replace(/^custom_/, "")),
        )?.[1] ?? "";
      if (schema.type !== "array") return [key, value];
      return [key, value && schema.items?.type === "string" ? [value] : []];
    }),
  );

const lineItems = (params: Params) => {
  const { document } = promptParts(params);
  const schemas = extraSchemas(params.tools?.[0] as Anthropic.Tool | undefined);
  const hasExtras = Object.keys(schemas).length > 0;
  return {
    items: parseBuyLines(document).map(({ labelled, ...item }) => ({
      ...item,
      ...(hasExtras ? { extraFields: extraValues(schemas, labelled) } : {}),
    })),
  };
};

type PickItem = {
  key: string;
  description: string;
  productName: string;
  manufacturer: string;
  partNumber: string;
  candidates: {
    productId: number;
    manufacturerId: number;
    productName: string;
    manufacturerName: string;
    partNumber: string;
  }[];
};

const words = (value: string) =>
  new Set(value.toLowerCase().match(/[a-z]{3,}/g) ?? []);

const overlap = (left: string, right: string) => {
  const a = words(left);
  const b = words(right);
  if (!a.size || !b.size) return 0;
  return [...a].filter((word) => b.has(word)).length / Math.min(a.size, b.size);
};

const MIN_NAME_OVERLAP = 0.6;

const catalogPicks = (prompt: string) => {
  const { items } = JSON.parse(prompt.slice(prompt.indexOf('{"items"'))) as {
    items: PickItem[];
  };
  return {
    picks: items.map((item) => {
      const sameMaker = item.candidates.filter(
        (candidate) =>
          !item.manufacturer ||
          normalText(candidate.manufacturerName) === normalText(item.manufacturer),
      );
      const part = normalText(item.partNumber);
      const pick =
        sameMaker.find(
          (candidate) => part && normalText(candidate.partNumber) === part,
        ) ??
        (part
          ? undefined
          : sameMaker.find(
              (candidate) =>
                overlap(candidate.productName, `${item.productName} ${item.description}`) >=
                MIN_NAME_OVERLAP,
            ));
      return {
        key: item.key,
        productId: pick?.productId ?? null,
        manufacturerId: pick?.manufacturerId ?? null,
      };
    }),
  };
};

const rfqEmail = (prompt: string) => {
  const value = (label: string) =>
    new RegExp(`${label}\\s*:\\s*([^;\\n]+)`, "i").exec(prompt)?.[1]?.trim() ?? "";
  return {
    is_rfq: /\b(rfq|quotation|enquiry|tender|invited)\b/i.test(
      prompt.slice(prompt.indexOf("Subject:")),
    )
      ? "yes"
      : "no",
    customerRfqNumber: value("RFQ No"),
    docNumber: value("DOC No"),
    customer: value("Customer"),
    companyName: value("Company"),
    buyerEmail: value("Buyer Email"),
    closingDate: value("Closing Date"),
    closingTime: value("Closing Time"),
    deliveryDate: value("Delivery Date"),
    deliveryLocation: value("Delivery Location"),
    deliveryAddress: value("Delivery Address"),
  };
};

const fieldSuggestions = (document: string) => {
  const catalog = new Set(
    listFieldCatalog(FIELD_LEVELS.LINE).map((entry) => entry.key),
  );
  const matched: Record<string, string>[] = [];
  const suggested: Record<string, unknown>[] = [];
  tableColumns(document).forEach(({ label, sample }) => {
    const key = columnKeyFor(label);
    const catalogKey = key === "maker" || key === "part" ? "manufacturers" : key;
    if (catalogKey && catalog.has(catalogKey)) {
      if (matched.some((row) => row.key === catalogKey)) return;
      matched.push({ key: catalogKey, printedLabel: label, sampleValue: sample });
      return;
    }
    suggested.push({
      label,
      printedLabel: label,
      printedOn: "EACH_LINE",
      dataType: "TEXT",
      description: `The value printed under "${label}" for this buy line, copied as printed.`,
      customerInternal: false,
      matchRole: "NONE",
      sampleValue: sample,
    });
  });
  return { matched, suggested };
};

const REPLY_BODY_MARK = "Email:\n";

const replySummary = (prompt: string) => {
  const body = prompt.slice(prompt.indexOf(REPLY_BODY_MARK) + REPLY_BODY_MARK.length);
  const sentences = body.replace(/\s+/g, " ").match(/[^.!?]+[.!?]/g) ?? [body];
  return `[Test mode] ${sentences.slice(0, 3).join("").trim()}`;
};

const toolAnswer = (name: string, params: Params): unknown => {
  const { document, prompt } = promptParts(params);
  switch (name) {
    case "save_line_items":
      return lineItems(params);
    case "save_rfq_header":
      return parseHeader(document);
    case "save_rfq_email":
      return rfqEmail(prompt);
    case "pick_catalog_matches":
      return catalogPicks(prompt);
    case "save_field_suggestions":
      return fieldSuggestions(document);
    default:
      throw new Error(`Test-mode AI has no rule for ${name}.`);
  }
};

const toMessage = (params: Params) => {
  const { document, prompt } = promptParts(params);
  const tool = params.tools?.[0] as Anthropic.Tool | undefined;
  const input = tool ? toolAnswer(tool.name, params) : undefined;
  const text = tool ? "" : replySummary(prompt);
  return {
    id: "msg_mock",
    type: "message",
    role: "assistant",
    model: params.model,
    content: tool
      ? [{ type: "tool_use", id: "toolu_mock", name: tool.name, input }]
      : [{ type: "text", text }],
    stop_reason: tool ? "tool_use" : "end_turn",
    // Estimated from text length; nothing is billed in test mode.
    usage: {
      input_tokens: Math.ceil((document.length + prompt.length) / CHARS_PER_TOKEN),
      output_tokens: Math.ceil((text || JSON.stringify(input)).length / CHARS_PER_TOKEN),
    },
  };
};

const toStream = (params: Params) => {
  const message = toMessage(params);
  const items = (message.content[0] as { input: { items: unknown[] } }).input.items;
  const delta = (partial_json: string) => ({
    type: "content_block_delta",
    delta: { type: "input_json_delta", partial_json },
  });
  return {
    async *[Symbol.asyncIterator]() {
      yield delta('{"items":[');
      for (let start = 0; start < items.length; start += ITEMS_PER_DELTA) {
        await new Promise((resolve) => setTimeout(resolve, DELTA_DELAY_MS));
        const batch = items.slice(start, start + ITEMS_PER_DELTA);
        yield delta(
          `${start ? "," : ""}${batch.map((item) => JSON.stringify(item)).join(",")}`,
        );
      }
      yield delta("]}");
    },
    finalMessage: async () => message,
  };
};

export const createMockClaude = () => ({
  messages: {
    create: async (params: Params) => toMessage(params),
    stream: toStream,
  },
});
