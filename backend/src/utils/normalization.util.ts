import { QuotaType } from "@prisma/client";
import {
  BSC_NURSING_CANONICAL_KEY,
  BSC_NURSING_CODE_ALIASES,
  COURSE_ALIAS_BY_COMPACT_KEY,
} from "../constants/courseAliases.js";

const UNICODE_WHITESPACE_REGEX = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g;
const LOWERCASE_TITLE_WORDS = new Set(["and", "of", "the", "in", "for"]);

export function normalizeText(value?: string | null): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .replace(UNICODE_WHITESPACE_REGEX, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCompactKey(value?: string | null): string {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return "";
  }
  return cleaned.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function formatDisplayName(value?: string | null): string {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return "";
  }
  return cleaned
    .split(" ")
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index > 0 && LOWERCASE_TITLE_WORDS.has(lower)) {
        return lower;
      }
      return lower.replace(/(^|[-/(])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
    })
    .join(" ");
}

export function resolveCourseAlias(value?: string | null): {
  normalizedKey: string;
  displayName: string;
  isKnownAlias: boolean;
} {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return { normalizedKey: "", displayName: "", isKnownAlias: false };
  }

  const compact = normalizeCompactKey(cleaned);
  const direct = COURSE_ALIAS_BY_COMPACT_KEY.get(compact);
  if (direct) {
    return {
      normalizedKey: direct.canonicalKey,
      displayName: direct.displayName,
      isKnownAlias: true,
    };
  }

  // Handle full-name prefix variants with specializations such as
  // "Bachelor of Science in Nursing (Honours)" vs explicit "Post Basic..." / "MSc..."
  if (
    compact.startsWith("bachelorofscienceinnursing") ||
    compact.startsWith("bachelorofsciencenursing")
  ) {
    const remainder = compact
      .replace(/^bachelorofsciencei?n?nursing/, "")
      .trim();
    if (!remainder || remainder === "hons" || remainder === "honours") {
      return {
        normalizedKey: BSC_NURSING_CANONICAL_KEY,
        displayName: "BSc Nursing",
        isKnownAlias: true,
      };
    }
    return {
      normalizedKey: `bscnursing${remainder}`,
      displayName: cleaned,
      isKnownAlias: false,
    };
  }

  return {
    normalizedKey: compact,
    displayName: cleaned,
    isKnownAlias: false,
  };
}

export function normalizeCourseName(value?: string | null): string {
  return resolveCourseAlias(value).normalizedKey;
}

export function formatCourseDisplayName(value?: string | null): string {
  return resolveCourseAlias(value).displayName;
}

export function isBscNursingCourse(
  name?: string | null,
  code?: string | null
): boolean {
  const normalizedName = normalizeCourseName(name);
  if (normalizedName === BSC_NURSING_CANONICAL_KEY) {
    return true;
  }
  const normalizedCode = normalizeCompactKey(code);
  return Boolean(normalizedCode && BSC_NURSING_CODE_ALIASES.has(normalizedCode));
}

export function matchesCourseQuery(
  courseName?: string | null,
  courseCode?: string | null,
  queryCourse?: string | null
): boolean {
  const queryText = normalizeText(queryCourse);
  if (!queryText) {
    return true;
  }

  if (isBscNursingCourse(queryText)) {
    return isBscNursingCourse(courseName, courseCode);
  }

  const queryNormalized = normalizeCourseName(queryText);
  const queryCompact = normalizeCompactKey(queryText);
  const targetNormalized = normalizeCourseName(courseName);
  const targetCompact = normalizeCompactKey(courseName);
  const codeCompact = normalizeCompactKey(courseCode);

  if (targetNormalized === queryNormalized || (codeCompact && codeCompact === queryCompact)) {
    return true;
  }

  return Boolean(
    queryCompact.length > 0 &&
      (targetNormalized.includes(queryNormalized) ||
        targetCompact.includes(queryCompact) ||
        codeCompact.includes(queryCompact))
  );
}

export function buildCoursePreFilterTokens(query?: string | null): string[] {
  const cleaned = normalizeText(query);
  if (!cleaned) {
    return [];
  }

  if (isBscNursingCourse(cleaned)) {
    return ["nursing", "bscn"];
  }

  const resolved = resolveCourseAlias(cleaned);
  const def = COURSE_ALIAS_BY_COMPACT_KEY.get(resolved.normalizedKey);
  if (def) {
    return [...def.dbSearchTokens];
  }

  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length > 0) {
    // Pick longest descriptive token so DB pre-filtering stays narrow while catching punctuation diffs
    words.sort((a, b) => b.length - a.length);
    return [words[0]!];
  }

  return [cleaned];
}

export function normalizeStateName(value?: string | null): string {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return "";
  }
  return cleaned.toLowerCase();
}

export function formatStateDisplayName(value?: string | null): string {
  return formatDisplayName(value);
}

export function normalizeDistrictName(value?: string | null): string {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return "";
  }
  return cleaned.toLowerCase();
}

export function formatDistrictDisplayName(value?: string | null): string {
  return formatDisplayName(value);
}

export function normalizeCollegeName(value?: string | null): string {
  return normalizeCompactKey(value);
}

export function normalizeDepartmentName(value?: string | null): string {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return "";
  }
  return normalizeCompactKey(cleaned.replace(/&/g, " and "));
}

export function normalizeDegreeType(value?: string | null): string {
  const compact = normalizeCompactKey(value);
  if (!compact) return "";
  if (compact === "ug" || compact === "undergraduate") return "ug";
  if (compact === "pg" || compact === "postgraduate") return "pg";
  if (compact === "diploma") return "diploma";
  return compact;
}

export function normalizeSeatCategoryName(value?: string | null): QuotaType | null {
  const compact = normalizeCompactKey(value);
  if (!compact) return null;
  if (
    compact === "general" ||
    compact === "generalmerit" ||
    compact === "generalquota" ||
    compact === "generalmeritquota" ||
    compact === "merit" ||
    compact === "meritquota"
  ) {
    return QuotaType.GENERAL;
  }
  if (compact === "management" || compact === "managementquota" || compact === "mgmt" || compact === "mgmtquota") {
    return QuotaType.MANAGEMENT;
  }
  if (compact === "nri" || compact === "nriquota") {
    return QuotaType.NRI;
  }
  if (compact === "scholarship" || compact === "scholarshipquota") {
    return QuotaType.SCHOLARSHIP;
  }
  if (
    compact === "reserved" ||
    compact === "reservedquota" ||
    compact === "reservedscst" ||
    compact === "scst" ||
    compact === "scstquota"
  ) {
    return QuotaType.RESERVED;
  }
  if (compact === "consultancy" || compact === "consultancyquota") {
    return QuotaType.CONSULTANCY;
  }
  return null;
}

export function matchesNormalizedText(
  haystacks: Array<string | null | undefined>,
  query?: string | null
): boolean {
  const queryText = normalizeText(query);
  if (!queryText) {
    return true;
  }

  const queryLower = queryText.toLowerCase();
  const queryCompact = normalizeCompactKey(queryText);

  return haystacks.some((field) => {
    const cleanedField = normalizeText(field);
    if (!cleanedField) return false;
    if (cleanedField.toLowerCase().includes(queryLower)) {
      return true;
    }
    const fieldCompact = normalizeCompactKey(cleanedField);
    return Boolean(queryCompact && fieldCompact.includes(queryCompact));
  });
}

export function buildTextSearchTokens(query?: string | null): string[] {
  const cleaned = normalizeText(query);
  if (!cleaned) {
    return [];
  }
  const tokens = cleaned
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (tokens.length === 0) {
    return [cleaned];
  }
  tokens.sort((a, b) => b.length - a.length);
  return [tokens[0]!];
}
