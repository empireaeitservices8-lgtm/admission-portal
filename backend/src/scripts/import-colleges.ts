import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { connectDatabase, disconnectDatabase, prisma } from "../config/database";
import { logger } from "../utils/logger";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function generateCode(name: string, city: string, idx: number): string {
  const prefix = name
    .replace(/[^a-zA-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  const cityPart = city
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 3)
    .toUpperCase();
  return `${prefix || "COL"}-${cityPart || "IND"}-${String(idx + 1).padStart(3, "0")}`.slice(
    0,
    50
  );
}

async function main() {
  const csvPath = path.resolve(process.cwd(), "data/colleges.csv");
  if (!fs.existsSync(csvPath)) {
    throw new Error(`CSV file not found at ${csvPath}`);
  }

  const raw = fs.readFileSync(csvPath, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    logger.warn("No data rows found in colleges.csv");
    return;
  }

  const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().trim());
  const idxOf = (names: string[]) =>
    names.map((n) => headers.indexOf(n)).find((i) => i !== -1) ?? -1;

  const nameIdx = idxOf(["name", "college_name", "college"]);
  const codeIdx = idxOf(["code", "college_code"]);
  const cityIdx = idxOf(["city", "district"]);
  const stateIdx = idxOf(["state"]);
  const countryIdx = idxOf(["country"]);
  const accIdx = idxOf(["accreditation", "naac"]);
  const webIdx = idxOf(["website", "url"]);

  if (nameIdx === -1 || cityIdx === -1 || stateIdx === -1) {
    throw new Error("CSV must include name, city, and state columns");
  }

  const records = lines
    .slice(1)
    .map((line, idx) => {
      const cols = parseCsvLine(line);
      const name = cols[nameIdx]?.trim() ?? "";
      const city = cols[cityIdx]?.trim() ?? "";
      const state = cols[stateIdx]?.trim() ?? "";
      if (!name || !city || !state) return null;

      const rawCode = codeIdx !== -1 ? cols[codeIdx]?.trim() : "";
      return {
        name,
        code: (rawCode || generateCode(name, city, idx)).toUpperCase(),
        city,
        state,
        country: (countryIdx !== -1 ? cols[countryIdx]?.trim() : "") || "India",
        accreditation: (accIdx !== -1 ? cols[accIdx]?.trim() : "") || null,
        website: (webIdx !== -1 ? cols[webIdx]?.trim() : "") || null,
        isActive: true,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  await connectDatabase();

  let inserted = 0;
  for (let i = 0; i < records.length; i += 500) {
    const batch = records.slice(i, i + 500);
    const res = await prisma.college.createMany({
      data: batch,
      skipDuplicates: true,
    });
    inserted += res.count;
  }

  logger.info("College CSV import complete", {
    totalRows: records.length,
    inserted,
    skippedDuplicates: records.length - inserted,
  });
}

main()
  .catch((err) => {
    logger.error("Import failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });

