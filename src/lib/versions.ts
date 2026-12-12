import { decisionChecklist } from "./rules";
import type { BriefPoint, PointCategory } from "./types";

/**
 * Version history for a brief. A new version is saved after each review, each merged
 * client reply, each burst of edits and each restore, so every change can be traced,
 * compared and undone. Restoring never deletes anything: it adds a new version.
 */

export type VersionCause = "review" | "reply" | "edit" | "restore";

export interface BriefVersion {
  id: string;
  number: number;
  at: number;
  cause: VersionCause;
  /** The client's reply for "reply", the restored version for "restore"; empty otherwise. */
  note: string;
  points: BriefPoint[];
  /** Plain-language list of what changed since the previous version. */
  changes: string[];
}

export const maxVersions = 20;

export const causeLabel: Record<VersionCause, string> = {
  review: "Request reviewed",
  reply: "Client reply",
  edit: "Your edits",
  restore: "Restored",
};

const order = decisionChecklist.map((item) => item.category);

export function titleOfCategory(category: PointCategory): string {
  return decisionChecklist.find((item) => item.category === category)?.title ?? "Other";
}

/** How one decision reads in a version, e.g. "20 January", "unclear (“ASAP”)", "missing". */
export function describeCategory(points: BriefPoint[], category: PointCategory): string {
  const items = points.filter((point) => point.category === category);
  if (!items.length) return "not mentioned";
  return items.map((point) => {
    const value = point.editedValue || point.point;
    if (point.label === "Missing") return "missing";
    if (point.label === "Unclear") return point.quotedSpan ? `unclear (“${point.quotedSpan}”)` : "unclear";
    if (point.label === "Assumed") return `${value} (${point.verified ? "suggestion checked" : "suggestion"})`;
    return value;
  }).join("; ");
}

function categoriesIn(...lists: BriefPoint[][]): PointCategory[] {
  const present = new Set(lists.flat().map((point) => point.category));
  const known = order.filter((category) => present.has(category));
  const other = [...present].filter((category) => !order.includes(category));
  return [...known, ...other];
}

export interface CompareRow {
  category: PointCategory;
  title: string;
  before: string;
  after: string;
  changed: boolean;
}

/** One row per decision, for side-by-side comparison of two versions. */
export function compareRows(before: BriefPoint[], after: BriefPoint[]): CompareRow[] {
  return categoriesIn(before, after).map((category) => {
    const a = describeCategory(before, category);
    const b = describeCategory(after, category);
    return { category, title: titleOfCategory(category), before: a, after: b, changed: a !== b };
  });
}

export function changesBetween(before: BriefPoint[], after: BriefPoint[]): string[] {
  return compareRows(before, after).filter((row) => row.changed).map((row) => `${row.title}: ${row.before} → ${row.after}`);
}

export function tallyOf(points: BriefPoint[]): string {
  const count = (label: BriefPoint["label"]) => points.filter((point) => point.label === label).length;
  const parts = [`${count("Confirmed")} stated`, `${count("Unclear")} vague`, `${count("Missing")} missing`];
  if (count("Assumed")) parts.push(`${count("Assumed")} suggested`);
  return parts.join(", ");
}

/**
 * Adds a version unless nothing changed. Edits with no visible change are skipped,
 * so ticking and unticking, or saving twice, never fills the history with copies.
 */
export function addVersion(list: BriefVersion[], points: BriefPoint[], cause: VersionCause, note = "", at = Date.now()): BriefVersion[] {
  const last = list.at(-1);
  const changes = last ? changesBetween(last.points, points) : [tallyOf(points)];
  if (last && !changes.length) return list;
  const number = (last?.number ?? 0) + 1;
  const version: BriefVersion = {
    id: `v${number}-${at.toString(36)}`,
    number,
    at,
    cause,
    note: note.slice(0, 2000),
    points: structuredClone(points),
    changes,
  };
  return [...list, version].slice(-maxVersions);
}

export function sanitiseVersions(value: unknown): BriefVersion[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is BriefVersion => Boolean(item)
    && typeof item === "object"
    && typeof (item as BriefVersion).number === "number"
    && typeof (item as BriefVersion).at === "number"
    && Array.isArray((item as BriefVersion).points)
    && ["review", "reply", "edit", "restore"].includes((item as BriefVersion).cause))
    .map((item) => ({
      ...item,
      id: typeof item.id === "string" ? item.id : `v${item.number}`,
      note: typeof item.note === "string" ? item.note : "",
      changes: Array.isArray(item.changes) ? item.changes.filter((line) => typeof line === "string") : [],
    }))
    .slice(-maxVersions);
}
