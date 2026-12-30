/**
 * Reads CSV text into rows of trimmed cells. Handles quoted cells with commas,
 * line breaks and doubled quotes. Each row keeps the line it starts on.
 */
export const parseCsv = (
  text: string,
): { line: number; cells: string[] }[] => {
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ line: rowLine, cells });
    cells = [];
    cell = "";
  };

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (char === "\n") line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (char === ",") {
      cells.push(cell.trim());
      cell = "";
    } else if (char === "\n") {
      endRow();
      rowLine = line;
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error(`The quote opened on line ${rowLine} is never closed.`);
  endRow();
  return rows;
};
