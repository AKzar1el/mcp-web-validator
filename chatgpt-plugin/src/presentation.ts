// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { z } from "zod";

export const resultKindSchema = z.enum(["html", "css", "seo", "schema", "links", "report", "site"]);
export const resultStatusSchema = z.enum([
  "passed",
  "needs_attention",
  "partial",
  "failed",
  "not_applicable",
]);

export const metricToneSchema = z.enum(["error", "warning", "info", "success"]);
export const overviewMetricSchema = z.object({
  key: z.string(),
  label: z.string(),
  value: z.number().int().nonnegative(),
  tone: metricToneSchema,
});

export const overviewSchema = z.object({
  kind: resultKindSchema,
  status: resultStatusSchema,
  title: z.string(),
  headline: z.string(),
  detail: z.string(),
  total: z.number().int().nonnegative(),
  shown: z.number().int().nonnegative(),
  truncated: z.boolean(),
  counts: z.array(overviewMetricSchema),
  next_action: z.string().optional(),
});

export type ResultKind = z.infer<typeof resultKindSchema>;
export type ResultStatus = z.infer<typeof resultStatusSchema>;
export type OverviewMetric = z.infer<typeof overviewMetricSchema>;
export type ResultOverview = z.infer<typeof overviewSchema>;

export interface PresentableFinding {
  severity: "error" | "warning" | "info";
  message: string;
  line?: number;
  column?: number;
  label?: string;
}

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 } as const;
const MAX_FINDINGS_IN_CONTENT = 3;
const MAX_MESSAGE_LENGTH = 220;
const MAX_LOCATION_LENGTH = 120;
const MAX_OVERVIEW_LENGTH = 1200;

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function collapseWhitespace(value: string, maxLength = MAX_MESSAGE_LENGTH): string {
  const compact = value.replace(/\s+/g, " ").trim();
  return compact.length <= maxLength
    ? compact
    : `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Escapes untrusted prose while preserving surrounding application-authored Markdown. */
function markdownText(value: string, maxLength = MAX_MESSAGE_LENGTH): string {
  return collapseWhitespace(value, maxLength)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\\/g, "\\\\")
    .replace(/([`*_[\]{}()#+\-.!|~])/g, "\\$1");
}

/** Keep ordinary prose/URLs readable while neutralizing Markdown constructs. */
function markdownOverviewText(value: string): string {
  return collapseWhitespace(value, MAX_OVERVIEW_LENGTH)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\\/g, "\\\\")
    .replace(/([`*_[\]{}()!|~])/g, "\\$1")
    .replace(/^(#{1,6})(?=\s)/, "\\$1")
    .replace(/^([+-])(?=\s)/, "\\$1")
    .replace(/^(\d+)([.)])(?=\s)/, (_match, number: string, mark: string) => `${number}\\${mark}`);
}

/** Wraps untrusted locations in a code span that embedded backticks cannot close. */
function markdownCode(value: string, maxLength = MAX_LOCATION_LENGTH): string {
  const compact = collapseWhitespace(value, maxLength);
  const longestBacktickRun = Math.max(
    0,
    ...Array.from(compact.matchAll(/`+/g), (match) => match[0].length),
  );
  const delimiter = "`".repeat(longestBacktickRun + 1);
  const content = compact.startsWith("`") || compact.endsWith("`")
    ? ` ${compact} `
    : compact;
  return `${delimiter}${content}${delimiter}`;
}

function findingLocation(finding: PresentableFinding): string | undefined {
  if (finding.line !== undefined && finding.column !== undefined) {
    return `Line ${finding.line}, column ${finding.column}`;
  }
  if (finding.line !== undefined) return `Line ${finding.line}`;
  return finding.label;
}

/** Builds concise model-facing Markdown while detailed data stays in structuredContent. */
export function contentForOverview(
  overview: ResultOverview,
  findings: PresentableFinding[] = [],
) {
  // Overview prose can contain a fetched URL, so escape it just like findings.
  const sections = [markdownOverviewText(overview.headline)];
  if (overview.detail && overview.detail !== overview.headline) {
    sections.push(markdownOverviewText(overview.detail));
  }

  const actionable = findings
    .map((finding, index) => ({ finding, index }))
    .filter(({ finding }) => finding.severity !== "info")
    .sort(
      (left, right) =>
        SEVERITY_ORDER[left.finding.severity] - SEVERITY_ORDER[right.finding.severity]
        || left.index - right.index,
    )
    .slice(0, MAX_FINDINGS_IN_CONTENT)
    .map(({ finding }) => {
      const severity = finding.severity === "error" ? "Error" : "Warning";
      const location = findingLocation(finding);
      const prefix = location ? `${severity} · ${markdownCode(location)}` : severity;
      return `- **${prefix}:** ${markdownText(finding.message)}`;
    });

  if (actionable.length > 0) sections.push(`**Fix first**\n${actionable.join("\n")}`);
  if (overview.next_action) sections.push(`**Next step:** ${markdownOverviewText(overview.next_action)}`);

  return [{ type: "text" as const, text: sections.join("\n\n") }];
}
