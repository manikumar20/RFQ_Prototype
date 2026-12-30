import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

/**
 * Reads the documents of a labelled test set with the real extraction and
 * reports how many fields are right. A report, not a gate: it always exits 0
 * when it could run.
 *
 *   npm run accuracy --workspace backend -- <folder with labels.json>
 *
 * The file format is described in samples/rfq/accuracy/README.md.
 */

const TARGET = 0.95;
const MISTAKES_SHOWN = 40;
const PARALLEL = 3;

const labelsSchema = z.object({
  cases: z
    .array(
      z.object({
        file: z.string().min(1),
        lines: z.array(z.record(z.string().nullable())),
      }),
    )
    .min(1),
});

const folder = path.resolve(process.argv[2] ?? "../samples/rfq/accuracy");

// Measuring must not write to any database. Usage records are simply not kept.
process.env.DATABASE_URL = "postgres://nobody@127.0.0.1:1/not_used";
const warn = console.error;
console.error = (...args: unknown[]) => {
  if (!String(args[0]).includes("ai_calls") && !String(args[0]).includes("AI call")) warn(...args);
};

const { env } = await import("../src/config/env.js");
const { DEFAULT_TEMPLATE_FIELDS, findLineField } = await import("../src/config/fieldCatalog.js");
const { extractLineItemsFromFile } = await import("../src/services/rfq/lineItemExtraction.js");
const { lineFieldValues } = await import("../src/services/rfq/fieldEvidence.js");
const { accuracyOf, scoreLines } = await import("../src/services/rfq/accuracyScore.js");
type FieldResult = import("../src/services/rfq/accuracyScore.js").FieldResult;

const { cases } = labelsSchema.parse(
  JSON.parse(await fs.readFile(path.join(folder, "labels.json"), "utf8")),
);

const templateFor = (keys: string[]) => {
  const extra = [...new Set(keys)].filter(
    (key) => !DEFAULT_TEMPLATE_FIELDS.some((field) => field.key === key),
  );
  return [
    ...DEFAULT_TEMPLATE_FIELDS,
    ...extra.map((key) => {
      const field = findLineField(key);
      if (!field) throw new Error(`"${key}" in labels.json is not a field of the catalogue.`);
      return { ...field, required: false as const, showToSupplier: false };
    }),
  ];
};

const readCase = async (entry: (typeof cases)[number]) => {
  const file = path.resolve(folder, entry.file);
  const found: ReturnType<typeof lineFieldValues>[] = [];
  await extractLineItemsFromFile(
    file,
    path.basename(file),
    async (items) => {
      found.push(...items.map(lineFieldValues));
    },
    undefined,
    undefined,
    templateFor(entry.lines.flatMap((line) => Object.keys(line))) as never,
  );
  return scoreLines(entry.lines, found);
};

const percent = (value: number | null) => (value === null ? "-" : `${(value * 100).toFixed(1)}%`);
const results: { file: string; rows: FieldResult[]; error?: string }[] = new Array(cases.length);
let next = 0;
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    while (next < cases.length) {
      const index = next++;
      const entry = cases[index]!;
      try {
        results[index] = { file: entry.file, rows: await readCase(entry) };
      } catch (error) {
        // A document that cannot be read has none of its fields right.
        results[index] = {
          file: entry.file,
          rows: scoreLines(entry.lines, []),
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
  }),
);

const all = results.flatMap((entry) => entry.rows.map((row) => ({ ...row, file: entry.file })));
console.log(`AI mode: ${env.aiMode}`);
if (env.aiMode === "mock") {
  console.log("Simulated AI: this only shows that the script works. It says nothing about accuracy.");
}
console.log("\nPer document");
for (const entry of results) {
  console.log(`  ${percent(accuracyOf(entry.rows)).padStart(6)}  ${entry.file}${entry.error ? `  FAILED: ${entry.error}` : ""}`);
}
console.log("\nPer field");
for (const key of [...new Set(all.map((row) => row.key))].sort()) {
  const rows = all.filter((row) => row.key === key);
  console.log(`  ${percent(accuracyOf(rows)).padStart(6)}  ${key} (${rows.length})`);
}
const mistakes = all.filter((row) => row.verdict !== "CORRECT");
if (mistakes.length) console.log("\nMistakes");
for (const row of mistakes.slice(0, MISTAKES_SHOWN)) {
  console.log(
    `  ${row.verdict.padEnd(8)} ${row.file}, line ${row.line}, ${row.key}: expected ${JSON.stringify(row.expected)}, read ${JSON.stringify(row.found)}`,
  );
}
if (mistakes.length > MISTAKES_SHOWN) console.log(`  and ${mistakes.length - MISTAKES_SHOWN} more`);

const count = (verdict: string) => all.filter((row) => row.verdict === verdict).length;
const accuracy = accuracyOf(all);
console.log(
  `\n${percent(accuracy)} of ${all.length} fields correct. Target ${percent(TARGET)}: ${accuracy !== null && accuracy >= TARGET ? "reached" : "not reached"}.`,
);
console.log(`Missing ${count("MISSING")}, wrong ${count("WRONG")}, invented ${count("INVENTED")}.`);
process.exit(0);
