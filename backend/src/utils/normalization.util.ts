interface CourseAliasDefinition {
  canonicalKey: string;
  displayName: string;
  aliases: readonly string[];
  dbSearchTokens: readonly string[];
}

const UNICODE_WHITESPACE_REGEX = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000\uFEFF]/g;
const LOWERCASE_TITLE_WORDS = new Set(["and", "of", "the", "in", "for"]);

export const BSC_NURSING_CANONICAL_KEY = "bscnursing";
export const BSC_NURSING_DISPLAY_NAME = "BSc Nursing";
export const BSC_NURSING_CODE_ALIASES = new Set(["bscn", "bscnursing"]);

const COURSE_ALIAS_DEFINITIONS: readonly CourseAliasDefinition[] = [
  {
    canonicalKey: BSC_NURSING_CANONICAL_KEY,
    displayName: BSC_NURSING_DISPLAY_NAME,
    aliases: [
      "bscnursing",
      "bscinnursing",
      "bscnursinghons",
      "bachelorofscienceinnursing",
      "bachelorofsciencenursing",
      "bachelorofscienceinnursinghons",
      "bachelorofsciencenursinghons",
    ],
    dbSearchTokens: ["nursing", "bscn"],
  },
  {
    canonicalKey: "mscnursing",
    displayName: "MSc Nursing",
    aliases: [
      "mscnursing",
      "mscinnursing",
      "masterofscienceinnursing",
      "masterofsciencenursing",
    ],
    dbSearchTokens: ["nursing", "mscn"],
  },
  {
    canonicalKey: "postbasicbscnursing",
    displayName: "Post Basic BSc Nursing",
    aliases: [
      "postbasicbscnursing",
      "pbbscnursing",
      "postbasicbachelorofscienceinnursing",
      "postbasicbachelorofsciencenursing",
    ],
    dbSearchTokens: ["nursing"],
  },
  {
    canonicalKey: "gnm",
    displayName: "GNM",
    aliases: [
      "gnm",
      "gnmnursing",
      "generalnursingandmidwifery",
      "generalnursingmidwifery",
      "generalnursingandmidwiferygnm",
    ],
    dbSearchTokens: ["gnm", "midwifery", "nursing"],
  },
  {
    canonicalKey: "anm",
    displayName: "ANM",
    aliases: [
      "anm",
      "anmnursing",
      "auxiliarynursingandmidwifery",
      "auxiliarynursingmidwifery",
      "auxiliarynursemidwifery",
      "auxiliarynursingandmidwiferyanm",
    ],
    dbSearchTokens: ["anm", "midwifery", "nursing"],
  },
  {
    canonicalKey: "bca",
    displayName: "BCA",
    aliases: [
      "bca",
      "bachelorofcomputerapplication",
      "bachelorofcomputerapplications",
    ],
    dbSearchTokens: ["bca", "b.c.a", "b c a", "computer application"],
  },
  {
    canonicalKey: "mca",
    displayName: "MCA",
    aliases: [
      "mca",
      "masterofcomputerapplication",
      "masterofcomputerapplications",
    ],
    dbSearchTokens: ["mca", "m.c.a", "m c a", "computer application"],
  },
  {
    canonicalKey: "mba",
    displayName: "MBA",
    aliases: ["mba", "masterofbusinessadministration"],
    dbSearchTokens: ["mba", "m.b.a", "m b a", "business administration"],
  },
  {
    canonicalKey: "bba",
    displayName: "BBA",
    aliases: ["bba", "bachelorofbusinessadministration"],
    dbSearchTokens: ["bba", "b.b.a", "b b a", "business administration"],
  },
  {
    canonicalKey: "btech",
    displayName: "B.Tech",
    aliases: ["btech", "bacheloroftechnology"],
    dbSearchTokens: ["tech"],
  },
  {
    canonicalKey: "mtech",
    displayName: "M.Tech",
    aliases: ["mtech", "masteroftechnology"],
    dbSearchTokens: ["tech"],
  },
  {
    canonicalKey: "bcom",
    displayName: "B.Com",
    aliases: ["bcom", "bachelorofcommerce"],
    dbSearchTokens: ["com"],
  },
  {
    canonicalKey: "mcom",
    displayName: "M.Com",
    aliases: ["mcom", "masterofcommerce"],
    dbSearchTokens: ["com"],
  },
  {
    canonicalKey: "bsc",
    displayName: "BSc",
    aliases: ["bsc", "bachelorofscience"],
    dbSearchTokens: ["bsc", "b.sc", "b sc", "b. sc", "bachelor of science"],
  },
  {
    canonicalKey: "msc",
    displayName: "MSc",
    aliases: ["msc", "masterofscience"],
    dbSearchTokens: ["msc", "m.sc", "m sc", "m. sc", "master of science"],
  },
];

const COURSE_ALIAS_BY_COMPACT_KEY = new Map<string, CourseAliasDefinition>();
for (const def of COURSE_ALIAS_DEFINITIONS) {
  COURSE_ALIAS_BY_COMPACT_KEY.set(def.canonicalKey, def);
  for (const alias of def.aliases) {
    COURSE_ALIAS_BY_COMPACT_KEY.set(alias, def);
  }
}

export function normalizeText(value?: string | null): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .normalize("NFKC")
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
      return lower.replace(
        /(^|[-/(])([a-z])/g,
        (_, sep: string, ch: string) => sep + ch.toUpperCase()
      );
    })
    .join(" ");
}

export function resolveCourseAlias(value?: string | null): {
  canonicalKey: string;
  displayName: string;
  isKnownAlias: boolean;
} {
  const cleaned = normalizeText(value);
  if (!cleaned) {
    return { canonicalKey: "", displayName: "", isKnownAlias: false };
  }

  const compact = normalizeCompactKey(cleaned);
  const direct = COURSE_ALIAS_BY_COMPACT_KEY.get(compact);
  if (direct) {
    return {
      canonicalKey: direct.canonicalKey,
      displayName: direct.displayName,
      isKnownAlias: true,
    };
  }

  return {
    canonicalKey: compact,
    displayName: cleaned,
    isKnownAlias: false,
  };
}

export function normalizeCourseName(value?: string | null): string {
  return resolveCourseAlias(value).canonicalKey;
}

export function formatCourseDisplayName(value?: string | null): string {
  return resolveCourseAlias(value).displayName;
}

export function isBscNursingCourse(
  name?: string | null,
  code?: string | null
): boolean {
  const resolved = resolveCourseAlias(name);
  if (resolved.canonicalKey === BSC_NURSING_CANONICAL_KEY) {
    return true;
  }
  // Only rely on verified code aliases when course name does not explicitly designate another course
  if (resolved.isKnownAlias) {
    return false;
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

  const queryResolved = resolveCourseAlias(queryText);
  const targetResolved = resolveCourseAlias(courseName);
  const queryCompact = normalizeCompactKey(queryText);
  const targetCompact = normalizeCompactKey(courseName);
  const codeCompact = normalizeCompactKey(courseCode);

  if (
    targetResolved.canonicalKey === queryResolved.canonicalKey ||
    (codeCompact && codeCompact === queryCompact)
  ) {
    return true;
  }

  // Prevent distinct known degrees (e.g. MSc Nursing vs Diploma in Nursing) from substring-matching known degree queries
  if (queryResolved.isKnownAlias) {
    return false;
  }

  return Boolean(
    queryCompact.length >= 2 &&
      (targetResolved.canonicalKey.includes(queryResolved.canonicalKey) ||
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
  const def = COURSE_ALIAS_BY_COMPACT_KEY.get(resolved.canonicalKey);
  if (def) {
    return [...def.dbSearchTokens];
  }

  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (words.length > 0) {
    words.sort((a, b) => b.length - a.length);
    return [words[0]!];
  }

  return [cleaned];
}

export function normalizeStateName(value?: string | null): string {
  return normalizeText(value).toLowerCase();
}

export function formatStateDisplayName(value?: string | null): string {
  return formatDisplayName(value);
}

export function normalizeDistrictName(value?: string | null): string {
  return normalizeText(value).toLowerCase();
}

export function formatDistrictDisplayName(value?: string | null): string {
  return formatDisplayName(value);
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
    if (!cleanedField) {
      return false;
    }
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
