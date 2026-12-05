import type { BriefPoint, ModelPoint } from "./types";

export function verifyModelPoints(
  candidates: ModelPoint[],
  source: string,
): BriefPoint[] {
  return candidates.map((candidate, index) => {
    const hasExactQuote =
      candidate.quotedSpan.length > 0 && source.includes(candidate.quotedSpan);
    const label =
      candidate.label === "Assumed"
        ? "Assumed"
        : candidate.label === "Confirmed" && !hasExactQuote
          ? candidate.quotedSpan
            ? "Unclear"
            : "Missing"
          : candidate.label;

    return {
      id: `point-${index}-${candidate.category}`,
      point: candidate.point,
      category: candidate.category,
      label,
      quotedSpan: hasExactQuote ? candidate.quotedSpan : "",
      source: "request",
      rationale:
        label === "Unclear" && candidate.label === "Confirmed"
          ? "The proposed quote was not found verbatim in the request."
          : candidate.rationale ?? "",
      impact: impactFor(candidate.category),
      verified: false,
      editedValue: candidate.point,
    };
  });
}

export function impactFor(category: string): BriefPoint["impact"] {
  if (["scope", "deliverable", "deadline", "budget", "platform"].includes(category)) {
    return "high";
  }
  if (["feature", "content", "integration", "acceptance", "domain"].includes(category)) {
    return "medium";
  }
  return "low";
}