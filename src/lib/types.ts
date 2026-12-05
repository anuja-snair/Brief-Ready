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
}

export interface ModelPoint {
  point: string;
  category: PointCategory;
  label: PointLabel;
  quotedSpan: string;
  rationale?: string;
}