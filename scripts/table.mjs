const pad = (cell, width, column) => (column === 0 ? String(cell).padEnd(width) : String(cell).padStart(width));

/** Prints rows of cells in columns, the first row as the header. */
export function printTable(rows) {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => String(row[column]).length)));
  const [header, ...body] = rows.map((row) => row.map((cell, column) => pad(cell, widths[column], column)).join("  "));
  console.log([header, widths.map((width) => "-".repeat(width)).join("  "), ...body].join("\n"));
}
