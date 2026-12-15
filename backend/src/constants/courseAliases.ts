export interface CourseAliasDefinition {
  canonicalKey: string;
  displayName: string;
  aliases: readonly string[];
  dbSearchTokens: readonly string[];
}

export const COURSE_ALIAS_DEFINITIONS: readonly CourseAliasDefinition[] = [
  {
    canonicalKey: "bscnursing",
    displayName: "BSc Nursing",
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
    aliases: [
      "mba",
      "masterofbusinessadministration",
    ],
    dbSearchTokens: ["mba", "m.b.a", "m b a", "business administration"],
  },
  {
    canonicalKey: "bba",
    displayName: "BBA",
    aliases: [
      "bba",
      "bachelorofbusinessadministration",
    ],
    dbSearchTokens: ["bba", "b.b.a", "b b a", "business administration"],
  },
  {
    canonicalKey: "btech",
    displayName: "B.Tech",
    aliases: [
      "btech",
      "bacheloroftechnology",
    ],
    dbSearchTokens: ["tech"],
  },
  {
    canonicalKey: "mtech",
    displayName: "M.Tech",
    aliases: [
      "mtech",
      "masteroftechnology",
    ],
    dbSearchTokens: ["tech"],
  },
  {
    canonicalKey: "bcom",
    displayName: "B.Com",
    aliases: [
      "bcom",
      "bachelorofcommerce",
    ],
    dbSearchTokens: ["com"],
  },
  {
    canonicalKey: "mcom",
    displayName: "M.Com",
    aliases: [
      "mcom",
      "masterofcommerce",
    ],
    dbSearchTokens: ["com"],
  },
  {
    canonicalKey: "bsc",
    displayName: "BSc",
    aliases: [
      "bsc",
      "bachelorofscience",
    ],
    dbSearchTokens: ["bsc", "b.sc", "b sc", "b. sc", "bachelor of science"],
  },
  {
    canonicalKey: "msc",
    displayName: "MSc",
    aliases: [
      "msc",
      "masterofscience",
    ],
    dbSearchTokens: ["msc", "m.sc", "m sc", "m. sc", "master of science"],
  },
] as const;

export const COURSE_ALIAS_BY_COMPACT_KEY = new Map<string, CourseAliasDefinition>();

for (const def of COURSE_ALIAS_DEFINITIONS) {
  COURSE_ALIAS_BY_COMPACT_KEY.set(def.canonicalKey, def);
  for (const alias of def.aliases) {
    COURSE_ALIAS_BY_COMPACT_KEY.set(alias, def);
  }
}

export const BSC_NURSING_CANONICAL_KEY = "bscnursing";
export const BSC_NURSING_DISPLAY_NAME = "BSc Nursing";
export const BSC_NURSING_CODE_ALIASES = new Set(["bscn", "bscnursing"]);
