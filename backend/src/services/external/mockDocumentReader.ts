/** Rule-based reader behind the test-mode AI: tables, numbered lists and label blocks. */

export const normalText = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");

const UNITS: Record<string, string> = {
  ea: "PCS", each: "PCS", no: "PCS", nos: "PCS", pc: "PCS", pcs: "PCS", pce: "PCS",
  piece: "PCS", pieces: "PCS", set: "SET", sets: "SET", kit: "KIT", kits: "KIT",
  kg: "KG", kgs: "KG", m: "M", mtr: "M", meter: "M", meters: "M", metre: "M",
  l: "L", ltr: "L", box: "BOX", boxes: "BOX", roll: "ROLL", rolls: "ROLL",
  pair: "PAIR", pairs: "PAIR", pail: "PAIL", can: "CAN", drum: "DRUM", pack: "PACK", len: "LEN", length: "LEN", lengths: "LEN",
};
const UNIT_PATTERN = Object.keys(UNITS)
  .sort((left, right) => right.length - left.length)
  .join("|");
const unitCode = (value: string) =>
  UNITS[normalText(value)] ?? value.trim().toUpperCase();

const COLUMN_ALIASES: Record<string, string> = {
  line_no: "item,itemno,line,lineno,lineitem,srno,sno,sn,slno,pos,position",
  short_description:
    "description,shorttext,itemdescription,materialdescription,shortdescription,articledesignation,details",
  product_name: "product,productname,itemname",
  quantity: "qty,quantity,reqqty,qtyreq,orderqty",
  uom: "uom,unit,units,unitofmeasure",
  currency: "currency,curr,ccy",
  technical_specification:
    "technicalspecification,specification,spec,specs,techspec,specnotes,remarks,remarksspec,notes",
  maker: "manufacturer,manufacturers,maker,make,brand,mfr,oem",
  part:
    "partno,partnumber,mpn,pn,mfrpartno,manufacturerpartnumber,mfrpartnumber,makercode,oempn,modelsku",
  material_code: "materialno,materialnumber,itemcode,materialcode,stockcode,customermaterialcode",
  material_class: "materialclass,class",
  tag_number: "tag,tagno,tagnumber",
  drawing_number: "drawingno,dwgno,drawing,drawingnumber",
  equipment_name: "equipment,equipmentname",
  equipment_manufacturer: "equipmentmanufacturer,eqptmaker",
  impa_code: "impa,impacode",
  oem_model_number: "model,modelno,oemmodelnumber",
  requested_delivery_date: "deliverydate,needbydate,requesteddeliverydate",
  item_scope: "scope,itemscope",
};
const KEY_BY_HEADING = new Map(
  Object.entries(COLUMN_ALIASES).flatMap(([key, names]) =>
    names.split(",").map((name) => [name, key] as const),
  ),
);

export const columnKeyFor = (label: string) =>
  KEY_BY_HEADING.get(normalText(label)) ?? "";

type Maker = { name: string; partNumber: string };

export type MockBuyLine = {
  customerItemNumber: string;
  description: string;
  productName: string;
  manufacturers: Maker[];
  manufacturer: string;
  partNumber: string;
  quantity: string;
  unitOfMeasure: string;
  currency: string;
  technicalSpecification: string;
  /** Every labelled value of the line, for template fields. */
  labelled: Record<string, string>;
};

const linesOf = (text: string) =>
  // Word table cells arrive as "\n\t"; put each row back on one line. In Excel
  // text ("# Sheet") a leading tab is just an empty first cell.
  (/^# /.test(text) ? text : text.replace(/[ ]*\n\t/g, "\t"))
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ""));

const currencyOf = (text: string) =>
  /\b(?:currency|ccy)\b[\s:|]*([A-Z]{3})\b/i.exec(text)?.[1]?.toUpperCase() ?? "";

const makersOf = (names: string, parts: string): Maker[] => {
  const split = (value: string, pattern: RegExp) =>
    value.split(pattern).map((entry) => entry.trim()).filter(Boolean);
  const nameList = split(names, /\s*\/?\s*\bAlt:\s*/i);
  const partList = nameList.length > 1 ? split(parts, /\s+\/\s+/) : [parts.trim()];
  if (!names.trim() && !parts.trim()) return [];
  return (nameList.length ? nameList : [""]).map((name, index) => ({
    name,
    partNumber: partList[index] ?? "",
  }));
};

const buyLine = (input: {
  no: string;
  description: string;
  makers: Maker[];
  quantity: string;
  unit: string;
  spec: string;
  currency: string;
  labelled?: Record<string, string>;
}): MockBuyLine => {
  const description = input.description.replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();
  return {
    customerItemNumber: input.no.trim(),
    description,
    productName: (description.split(/\bP\/N\b|\s\(/)[0] ?? description).trim(),
    manufacturers: input.makers,
    manufacturer: input.makers[0]?.name ?? "",
    partNumber: input.makers[0]?.partNumber ?? "",
    quantity: input.quantity.replace(/,/g, "").trim(),
    unitOfMeasure: input.unit ? unitCode(input.unit) : "",
    currency: input.currency,
    technicalSpecification: input.spec.replace(/\s+/g, " ").trim(),
    labelled: input.labelled ?? {},
  };
};

type Table = { labels: string[]; rows: string[][] };

const MIN_HEADINGS = 3;

const findTable = (lines: string[]): Table | null => {
  const cells = lines.map((line) => line.split("\t").map((cell) => cell.trim()));
  const known = (row: string[] | undefined) =>
    (row ?? []).filter((cell) => columnKeyFor(cell)).length;
  const at = cells.findIndex((row) => known(row) >= MIN_HEADINGS);
  if (at < 0) return null;
  const labels = [...(cells[at] ?? [])];
  let bodyAt = at + 1;
  const second = cells[bodyAt] ?? [];
  // A second heading row under merged cells ("Order Details" over Qty / Unit).
  if (!second[0] && known(second) >= 2) {
    second.forEach((cell, index) => {
      if (cell) labels[index] = cell;
    });
    bodyAt += 1;
  }
  return { labels, rows: cells.slice(bodyAt) };
};

const isTableRow = (table: Table, row: string[]) => {
  const cell = (key: string) =>
    row[table.labels.findIndex((label) => columnKeyFor(label) === key)] ?? "";
  return (
    /^[\d.,]+(?:\s*[a-z]+)?$/i.test(cell("quantity")) ||
    // A numbered item whose quantity is missing or odd is still an item.
    (/^\d[\d.]*$/.test(cell("line_no")) && Boolean(cell("short_description")))
  );
};

const fromTable = (table: Table, currency: string): MockBuyLine[] => {
  const keys = table.labels.map(columnKeyFor);
  return table.rows.flatMap((row) => {
    if (!isTableRow(table, row)) return [];
    const cell = (key: string) => row[keys.indexOf(key)] ?? "";
    const description = cell("short_description") || cell("product_name");
    if (!description) return [];
    const quantity = /^([\d.,]+)\s*([a-z]*)$/i.exec(cell("quantity"));
    return [
      buyLine({
        no: cell("line_no"),
        description,
        makers: makersOf(cell("maker"), cell("part")),
        quantity: quantity?.[1] ?? cell("quantity"),
        unit: cell("uom") || (quantity?.[2] ?? ""),
        spec: cell("technical_specification"),
        currency: cell("currency").toUpperCase() || currency,
        labelled: Object.fromEntries(
          table.labels.map((label, index) => [label, row[index] ?? ""]),
        ),
      }),
    ];
  });
};

/** PDF tables lose their columns: read number first, then unit, quantity and part from the right. */
const PRINTED_ROW = new RegExp(`^(\\d+)\\t(.+)\\t([\\d.,]+)\\t(${UNIT_PATTERN})$`, "i");

const fromPrintedRows = (lines: string[], currency: string): MockBuyLine[] => {
  const found: MockBuyLine[] = [];
  let spec: string[] | null = null;
  const close = () => {
    const last = found[found.length - 1];
    if (last && spec) last.technicalSpecification = spec.join(" ").replace(/\s+/g, " ").trim();
    spec = null;
  };
  lines.forEach((line) => {
    const match = PRINTED_ROW.exec(line);
    if (!match) {
      if (/^Spec:/i.test(line)) spec = [line.replace(/^Spec:\s*/i, "")];
      else if (/^(item\t|-{5,}|page\b|commercial|terms|please|quotation)/i.test(line)) close();
      else spec?.push(line);
      return;
    }
    close();
    const middle = (match[2] ?? "").split("\t");
    let partNumber = middle.pop() ?? "";
    let maker = middle.pop() ?? "";
    const glued = partNumber.indexOf("~");
    if (glued >= 0) {
      maker = `${maker} ${partNumber.slice(0, glued)}`;
      partNumber = partNumber.slice(glued + 1);
    }
    const clipped = maker.lastIndexOf("~");
    if (clipped >= 0) {
      middle.push(maker.slice(0, clipped));
      maker = maker.slice(clipped + 1);
    } else {
      while (/^[A-Z][a-z]+$/.test(middle[middle.length - 1] ?? "") && middle.length > 1) {
        maker = `${middle.pop()} ${maker}`;
      }
    }
    found.push(
      buyLine({
        no: match[1] ?? "",
        description: middle.join(" "),
        makers: makersOf(maker, partNumber),
        quantity: match[3] ?? "",
        unit: match[4] ?? "",
        spec: "",
        currency,
      }),
    );
  });
  close();
  return found;
};

const BLOCK_START = /^(?:(?:line|item)\s+(\d+)\s*[:.)-]\s*|(\d+)[.)]\s+|(\d+\.\d+)\s+)(\S.*)$/i;
const QUANTITY = new RegExp(`([\\d.,]+)\\s*(${UNIT_PATTERN})\\b`, "i");
const TRAILING_QUANTITY = new RegExp(
  `\\s*(?:[—–:,-]|\\s)\\s*(?:qty:?\\s*)?([\\d.,]+)\\s*(${UNIT_PATTERN})\\.?$`,
  "i",
);

const makersInBlock = (body: string): Maker[] => {
  const sap = [
    ...body.matchAll(
      /Manufacturer Part Number:\s*(\S+)\s+Manufacturer number:\s*\S+\s*-\s*(.+?)(?=\s+Manufacturer Part Number:|\s+Class:|\s+Characteristics:|$)/gi,
    ),
  ];
  if (sap.length) {
    return sap.map((match) => ({
      name: (match[2] ?? "").trim(),
      partNumber: match[1] ?? "",
    }));
  }
  const name = /\b(?:make|brand|manufacturer|maker)\s*:\s*([^\t|,\n]+)/i.exec(body)?.[1] ?? "";
  const part =
    /\b(?:model\s*\/\s*p\/n|model|p\/n|part\s*no\.?|mpn)\s*:\s*([^\t|,\n]+)/i.exec(body)?.[1] ?? "";
  return makersOf(name, part);
};

const fromBlocks = (lines: string[], currency: string): MockBuyLine[] => {
  const blocks: { no: string; title: string; body: string[] }[] = [];
  lines.forEach((line) => {
    const start = BLOCK_START.exec(line.trim());
    if (start) {
      blocks.push({
        no: start[1] ?? start[2] ?? start[3] ?? "",
        title: start[4] ?? "",
        body: [],
      });
    } else if (/^(commercial terms|terms|regards|please|thank)/i.test(line.trim())) {
      blocks.push({ no: "", title: "", body: [] });
    } else blocks[blocks.length - 1]?.body.push(line.trim());
  });
  return blocks.flatMap((block) => {
    const body = block.body.join("\n");
    const inTitle = TRAILING_QUANTITY.exec(block.title);
    const inBody = QUANTITY.exec(
      /quantity\b[^\n\d]*([^\n]+)/i.exec(body)?.[1] ?? "",
    );
    const quantity = inTitle ?? inBody;
    if (!quantity || !block.title) return [];
    const labelled = Object.fromEntries(
      block.body.flatMap((line) => {
        const pair = /^([^:\t]{2,40})[:\t]\s*(.+)$/.exec(line);
        return pair ? [[pair[1] ?? "", pair[2] ?? ""]] : [];
      }),
    );
    const spec =
      /(?:specification|characteristics)\s*:\s*([^\n]+)/i.exec(body)?.[1] ??
      block.body
        .filter((line) => line && !/^(make|brand|required quantity|quantity|description|need by|internalnote)/i.test(line))
        .join(" ");
    return [
      buyLine({
        no: block.no,
        description: inTitle ? block.title.slice(0, inTitle.index) : block.title,
        makers: makersInBlock(body),
        quantity: quantity[1] ?? "",
        unit: quantity[2] ?? "",
        spec,
        currency,
        labelled,
      }),
    ];
  });
};

/** Email lines such as "12 EA Ball valve 2in" or "- Gasket 4in x 20 pcs". */
const fromLooseLines = (lines: string[], currency: string): MockBuyLine[] => {
  const first = new RegExp(`^(?:[-*•]\\s*)?([\\d.,]+)\\s*(${UNIT_PATTERN})\\b\\.?\\s*(?:of|x|-)?\\s*(.{3,})$`, "i");
  return lines.flatMap((raw) => {
    const line = raw.trim().replace(/^[-*•]\s*/, "");
    const leading = first.exec(line);
    const trailing = TRAILING_QUANTITY.exec(line);
    if (!leading && !trailing) return [];
    return [
      buyLine({
        no: "",
        description: leading ? (leading[3] ?? "") : line.slice(0, trailing?.index).replace(/\s+x$/i, ""),
        makers: [],
        quantity: (leading?.[1] ?? trailing?.[1]) || "",
        unit: (leading?.[2] ?? trailing?.[2]) || "",
        spec: "",
        currency,
      }),
    ];
  });
};

export const parseBuyLines = (text: string): MockBuyLine[] => {
  const lines = linesOf(text);
  const currency = currencyOf(text);
  const table = findTable(lines);
  const tableLines = table ? fromTable(table, currency) : [];
  const printed = fromPrintedRows(lines, currency);
  const readers = [
    // PDF headings can look like a table while its rows have lost their columns.
    () => (printed.length > tableLines.length ? printed : tableLines),
    () => fromBlocks(lines, currency),
    () => fromLooseLines(lines, currency),
  ];
  for (const read of readers) {
    const found = read();
    if (found.length) return found;
  }
  return [];
};

export const tableColumns = (text: string) => {
  const lines = linesOf(text);
  const table = findTable(lines);
  if (table) {
    const row = table.rows.find((cells) => isTableRow(table, cells));
    if (row) {
      return table.labels
        .map((label, index) => ({ label, sample: row[index] ?? "" }))
        .filter((column) => column.label);
    }
  }
  const [line] = parseBuyLines(text);
  if (!line) return [];
  return [
    { label: "Item", sample: line.customerItemNumber },
    { label: "Description", sample: line.description },
    { label: "Quantity", sample: `${line.quantity} ${line.unitOfMeasure}` },
    { label: "Manufacturer", sample: line.manufacturer },
  ].filter((column) => column.sample.trim());
};

const MONTHS = "jan,feb,mar,apr,may,jun,jul,aug,sep,oct,nov,dec".split(",");
const isoDate = (value: string) => {
  const pad = (part: string) => part.padStart(2, "0");
  const yearFirst = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(value);
  if (yearFirst) return `${yearFirst[1]}-${pad(yearFirst[2] ?? "")}-${pad(yearFirst[3] ?? "")}`;
  const dayFirst = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(value);
  if (dayFirst) return `${dayFirst[3]}-${pad(dayFirst[2] ?? "")}-${pad(dayFirst[1] ?? "")}`;
  const named = /(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s](\d{4})/i.exec(value);
  const month = MONTHS.indexOf((named?.[2] ?? "").toLowerCase()) + 1;
  return named && month ? `${named[3]}-${pad(String(month))}-${pad(named[1] ?? "")}` : "";
};

export const parseHeader = (text: string): Record<string, string> => {
  const head = linesOf(text).slice(0, 40).join("\n");
  const value = (labels: string) =>
    new RegExp(`(?:^|[\\n\\t|]|\\s{2,})(?:${labels})\\s*[:\\t]\\s*([^\\n\\t|]+?)(?=\\s{2,}|[\\n\\t|]|$)`, "i")
      .exec(head)?.[1]
      ?.trim() ?? "";
  const firstLine = head
    .split("\n")
    .map((line) => line.replace(/^#\s*/, "").split(/\t|\s[—–]\s/)[0]?.trim() ?? "")
    .filter(Boolean);
  const terms = value("incoterms?|delivery terms|delivery|terms");
  const term = /^(EXW|FCA|FOB|CFR|CIF|CIP|CPT|DAP|DPU|DDP|DDU|FOR)\b\s*(.*)$/i.exec(terms);
  const contact = value("buyer contact|contact|buyer");
  const sheetTitle = /^# /.test(head) ? (firstLine[1] ?? "") : (firstLine[0] ?? "");
  return {
    rfq_number: value("rfq no\\.?|rfq reference|rfq number|tender no\\.?|ref|event name"),
    customer_name: value("customer") || sheetTitle,
    buyer_name: (contact.split(",")[0] ?? "").trim(),
    buyer_email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(head)?.[0] ?? "",
    issue_date: isoDate(value("date|issue date|rfq date")),
    closing_datetime: isoDate(value("closing date|closing|submission deadline|due date|reply by")),
    rfq_currency: currencyOf(head),
    incoterm: term?.[1]?.toUpperCase() ?? "",
    delivery_location: term?.[2]?.trim() ?? "",
  };
};
