export const labels = ["Confirmed", "Unclear", "Missing", "Assumed"] as const;
export type PointLabel = (typeof labels)[number];

export const categories = [
  "goal",
  "deliverable",
  "feature",
  "scope",
  "style",
  "content",
  "deadline",
  "budget",
  "platform",
  "integration",
  "domain",
  "acceptance",
  "language",
  /** Something the client said they do not want ("No blog needed"). */
  "exclusion",
  "other",
] as const;
export type PointCategory = (typeof categories)[number];
export type Impact = "high" | "medium" | "low";
export type PointSource = "request" | "client reply" | "assumption";

export interface BriefPoint {
  id: string;
  point: string;
  category: PointCategory;
  label: PointLabel;
  quotedSpan: string;
  source: PointSource;
  rationale: string;
  impact: Impact;
  verified: boolean;
  editedValue: string;
  /** The AI could not tell what the client meant, so the client is asked to explain in their own words. */
  needsMeaning?: boolean;
  /** The request says both this and the opposite ("with online payments" … "I don't want online payments"). */
  conflictsWith?: string;
}

export interface ClientQuestion {
  id: string;
  pointId: string;
  prompt: string;
  whyWeAsk: string;
  impact: Impact;
}

export interface AnalysisResult {
  points: BriefPoint[];
  questions: ClientQuestion[];
  usedFallback: boolean;
  /** Why the rules-only analyser was used, e.g. "no API key". Never contains request text or secrets. */
  fallbackReason?: string;
  piiWarnings: string[];
  /** The language the client wrote in. The brief is always in English; quotes stay in this language. */
  language?: "en" | "hi" | "hinglish" | "ml" | "ta";
  /** English translations of the client's words, for the English copy of the agreed brief. */
  translations?: Record<string, string>;
  /** The order of the numbered questions last copied for the client, so their numbered answers are read against the list they actually received. */
  sentOrder?: PointCategory[];
}

export interface ModelPoint {
  point: string;
  category: PointCategory;
  label: PointLabel;
  quotedSpan: string;
  rationale?: string;
  /** The model was not confident it understood this phrase. */
  unsure?: boolean;
}