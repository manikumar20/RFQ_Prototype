import type Anthropic from "@anthropic-ai/sdk";
import { FIELD_LEVELS, listFieldCatalog } from "../../config/fieldCatalog.js";
import { LINE_TAG } from "../rfq/documentLines.js";
import {
  lineFieldValues,
  valueInText,
} from "../rfq/fieldEvidence.js";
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

type TaggedLine = { tag: string; text: string };

const taggedLines = (document: string): TaggedLine[] =>
  document.split("\n").flatMap((line) => {
    const tag = LINE_TAG.exec(line);
    return tag ? [{ tag: `L${tag[1]}`, text: line.slice(tag[0].length) }] : [];
  });

const withoutTags = (document: string) =>
  document
    .split("\n")
    .map((line) => line.replace(LINE_TAG, ""))
    .join("\n");

/** The rules either read a value or leave it empty, so one figure fits all. */
const MOCK_CONFIDENCE = 0.9;
/** How far below its first line a buy line's other values are looked for. */
const BLOCK_LINES = 40;

const sourcesFor = (
  values: Record<string, string>,
  block: TaggedLine[],
  document: TaggedLine[],
) =>
  Object.entries(values).flatMap(([key, value]) => {
    const holds = (line: TaggedLine) => valueInText(key, value, line.text);
    const found = block.find(holds) ?? document.find(holds);
    return found ? [`${key} ${found.tag} ${MOCK_CONFIDENCE}`] : [];
  });

const lineItems = (params: Params) => {
  const { document } = promptParts(params);
  const tagged = taggedLines(document);
  const schemas = extraSchemas(params.tools?.[0] as Anthropic.Tool | undefined);
  const hasExtras = Object.keys(schemas).length > 0;
  let from = 0;
  return {
    items: parseBuyLines(withoutTags(document)).map(({ labelled, ...read }) => {
      const item = {
        ...read,
        ...(hasExtras ? { extraFields: extraValues(schemas, labelled) } : {}),
      };
      const start = tagged.findIndex(
        (line, index) =>
          index >= from &&
          valueInText("short_description", item.description, line.text),
      );
      if (start >= 0) from = start + 1;
      const block =
        start >= 0 ? tagged.slice(start, start + BLOCK_LINES) : tagged;
      return { ...item, sources: sourcesFor(lineFieldValues(item), block, tagged) };
    }),
  };
};

const withHeaderSources = (
  values: Record<string, string>,
  document: string,
) => ({
  ...values,
  sources: sourcesFor(
    Object.fromEntries(Object.entries(values).filter(([, value]) => value)),
    [],
    taggedLines(document),
  ),
});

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

/** Reads the quotation the simulated suppliers send (see mockMail.ts). */
const quote = (document: string) => {
  const rows = document.split("\n").map((line) => line.split("\t").map((cell) => cell.trim()));
  const head = rows.findIndex((row) => row.some((cell) => /^unit price$/i.test(cell)));
  const column = (label: RegExp) => (rows[head] ?? []).findIndex((cell) => label.test(cell));
  const at = {
    item: column(/^item$/i),
    unitPrice: column(/^unit price$/i),
    quantity: column(/^qty$/i),
    unit: column(/^unit$/i),
    leadTimeDays: column(/^lead time/i),
    deviation: column(/^deviation/i),
    currency: column(/^currency$/i),
  };
  const body = head < 0 ? [] : rows.slice(head + 1);
  const end = body.findIndex((row) => !row[at.item]);
  const items = body.slice(0, end < 0 ? undefined : end);
  const term = (label: string) =>
    rows.find((row) => row[0]?.toLowerCase() === label.toLowerCase())?.[1] ?? "";
  const { currency, ...cells } = at;
  return {
    currency: items[0]?.[currency] ?? "",
    validUntil: term("Valid until"),
    deliveryTerms: term("Delivery terms"),
    paymentTerms: term("Payment terms"),
    freight: term("Freight"),
    taxes: term("Duties and taxes"),
    exclusions: term("Exclusions"),
    lines: items.map((row) =>
      Object.fromEntries(Object.entries(cells).map(([key, index]) => [key, row[index] ?? ""])),
    ),
  };
};

const RESULTS_MARK = "Results:\n";

/** The best supplier of each line, taken from the results in the prompt. */
const rankingText = (prompt: string) =>
  `[Test mode] ${prompt
    .slice(prompt.indexOf(RESULTS_MARK) + RESULTS_MARK.length)
    .split("\n")
    .map((line) => `${line.replaceAll("; ", ". ")}.`)
    .join("\n")}`;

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
      return withHeaderSources(
        {
          ...Object.fromEntries(
            listFieldCatalog(FIELD_LEVELS.RFQ).map((field) => [field.key, ""]),
          ),
          ...parseHeader(withoutTags(document)),
        },
        document,
      );
    case "save_rfq_email": {
      const { is_rfq, ...fields } = rfqEmail(withoutTags(prompt));
      return { is_rfq, ...withHeaderSources(fields, prompt) };
    }
    case "pick_catalog_matches":
      return catalogPicks(prompt);
    case "save_quote":
      return quote(document);
    case "save_field_suggestions":
      return fieldSuggestions(withoutTags(document));
    default:
      throw new Error(`Test-mode AI has no rule for ${name}.`);
  }
};

const toMessage = (params: Params) => {
  const { document, prompt } = promptParts(params);
  const tool = params.tools?.[0] as Anthropic.Tool | undefined;
  const input = tool ? toolAnswer(tool.name, params) : undefined;
  const text = tool ? "" : prompt.includes(RESULTS_MARK) ? rankingText(prompt) : replySummary(prompt);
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
