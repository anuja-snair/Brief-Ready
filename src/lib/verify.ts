import type { BriefPoint, ModelPoint } from "./types";

export function verifyModelPoints(
  candidates: ModelPoint[],
  source: string,
): BriefPoint[] {
  // Hindi, Malayalam and Tamil text can be encoded in more than one way; compare a single form.
  const text = source.normalize("NFC");
  return candidates.map((candidate, index) => {
    const quote = candidate.quotedSpan.normalize("NFC");
    const hasExactQuote = quote.length > 0 && text.includes(quote);
    // Not sure what the client meant: never guess. Keep their words and ask them.
    if (candidate.unsure && hasExactQuote && candidate.label !== "Missing") {
      return {
        id: `point-${index}-${candidate.category}`,
        point: candidate.point,
        category: candidate.category,
        label: "Unclear" as const,
        quotedSpan: quote,
        source: "request" as const,
        rationale: "Not sure what the client means here, so they are asked to explain.",
        impact: impactFor(candidate.category),
        verified: false,
        editedValue: candidate.point,
        needsMeaning: true,
      };
    }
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
      quotedSpan: hasExactQuote ? quote : "",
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
  if (["feature", "content", "integration", "acceptance", "domain", "language"].includes(category)) {
    return "medium";
  }
  return "low";
}