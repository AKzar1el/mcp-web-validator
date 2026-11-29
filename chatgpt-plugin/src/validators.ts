// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import postcss, { CssSyntaxError } from "postcss";
import { SERVICE_USER_AGENT } from "./constants";
import { readBoundedResponseText, type HtmlMediaType } from "./network";

export interface ValidationMessage {
  type: "error" | "warning" | "info";
  message: string;
  line?: number;
  column?: number;
}

export interface CssValidationMessage {
  line: number;
  message: string;
  context?: string;
}

export interface HtmlValidationResult {
  messages: ValidationMessage[];
  total: number;
  truncated: boolean;
  counts: Record<ValidationMessage["type"], number>;
}

const VALIDATOR_TIMEOUT_MS = 15_000;
const MAX_VALIDATION_MESSAGES = 200;
const MAX_VALIDATOR_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_DIAGNOSTIC_MESSAGE_CHARS = 1_000;

async function withValidatorTimeout<T>(action: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VALIDATOR_TIMEOUT_MS);
  try {
    return await action(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function validateHtmlDetailedWithSignal(
  html: string,
  signal: AbortSignal,
  mediaType: HtmlMediaType,
): Promise<HtmlValidationResult> {
  // Workers do not support redirect: "error". Use "manual" and reject all
  // non-success statuses below so submitted markup is never reposted on a redirect.
  let response: Response;
  try {
    response = await fetch("https://html5.validator.nu/?out=json", {
    method: "POST",
    headers: {
      "content-type": `${mediaType}; charset=utf-8`,
      "user-agent": SERVICE_USER_AGENT,
    },
    body: html,
    redirect: "manual",
    signal,
    });
  } catch (cause) {
    if (signal.aborted || (cause instanceof Error
      && (cause.name === "AbortError" || cause.name === "TimeoutError"))) throw cause;
    response = await fetch("https://validator.w3.org/nu/?out=json", {
      method: "POST",
      headers: { "content-type": mediaType + "; charset=utf-8", "user-agent": SERVICE_USER_AGENT },
      body: html,
      redirect: "manual",
      signal,
    });
  }
  // One fixed alternate Nu endpoint using the SAME 15-second deadline.
  // Do not retry malformed diagnostics, redirects or incomplete 206 results.
  if ([429, 500, 502, 503, 504].includes(response.status) && !signal.aborted) {
    try { await response.body?.cancel(); } catch { /* already closed */ }
    response = await fetch("https://validator.w3.org/nu/?out=json", {
      method: "POST",
      headers: { "content-type": mediaType + "; charset=utf-8", "user-agent": SERVICE_USER_AGENT },
      body: html,
      redirect: "manual",
      signal,
    });
  }
  // A partial Nu response may omit diagnostics and must not yield a clean verdict.
  if (!response.ok || response.status === 206) {
    try {
      await response.body?.cancel();
    } catch {
      // The upstream body may already be closed.
    }
    throw new Error(`The W3C HTML validator returned HTTP ${response.status}.`);
  }

  const rawPayload = await readBoundedResponseText(
    response,
    MAX_VALIDATOR_RESPONSE_BYTES,
    "The Nu HTML Checker response exceeded the 2 MiB limit.",
  );
  let data: unknown;
  try {
    data = JSON.parse(rawPayload);
  } catch {
    throw new Error("The Nu HTML Checker returned invalid JSON.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The Nu HTML Checker returned an invalid JSON payload.");
  }

  const rawMessages = (data as { messages?: unknown }).messages;
  if (!Array.isArray(rawMessages)) {
    throw new Error("The Nu HTML Checker returned an invalid messages payload.");
  }

  const messages: ValidationMessage[] = [];
  const counts: HtmlValidationResult["counts"] = { error: 0, warning: 0, info: 0 };
  for (const rawItem of rawMessages) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      throw new Error("The Nu HTML Checker returned a malformed validation message.");
    }
    const item = rawItem as {
      type?: unknown;
      subType?: unknown;
      message?: unknown;
      lastLine?: unknown;
      lastColumn?: unknown;
    };
    const normalizedType = typeof item.type === "string" ? item.type.trim().toLowerCase() : "";
    const normalizedSubType = typeof item.subType === "string" ? item.subType.trim().toLowerCase() : "";
    if (normalizedType === "non-document-error") {
      throw new Error("The Nu HTML Checker could not complete validation (non-document-error).");
    }
    if (!["error", "warning", "info"].includes(normalizedType)
      || typeof item.message !== "string" || !item.message.trim()) {
      throw new Error("The Nu HTML Checker returned a malformed validation message.");
    }
    const type: ValidationMessage["type"] =
      normalizedType === "error"
        ? "error"
        : normalizedType === "warning" || (normalizedType === "info" && normalizedSubType === "warning")
          ? "warning"
          : "info";
    counts[type] += 1;
    if (messages.length >= MAX_VALIDATION_MESSAGES) continue;

    messages.push({
      type,
      message: item.message.length > MAX_DIAGNOSTIC_MESSAGE_CHARS
        ? `${item.message.slice(0, MAX_DIAGNOSTIC_MESSAGE_CHARS - 3)}...`
        : item.message,
      line: typeof item.lastLine === "number" && Number.isSafeInteger(item.lastLine) && item.lastLine >= 0
        ? item.lastLine
        : undefined,
      column: typeof item.lastColumn === "number" && Number.isSafeInteger(item.lastColumn) && item.lastColumn >= 0
        ? item.lastColumn
        : undefined,
    });
  }

  return {
    messages,
    total: rawMessages.length,
    truncated: rawMessages.length > MAX_VALIDATION_MESSAGES,
    counts,
  };
}

/** Sends supplied markup to the Nu HTML Checker and retains cap metadata. */
export async function validateHtmlDetailed(
  html: string,
  mediaType: HtmlMediaType = "text/html",
): Promise<HtmlValidationResult> {
  return withValidatorTimeout((signal) => validateHtmlDetailedWithSignal(html, signal, mediaType));
}

/** Backwards-compatible convenience API returning capped diagnostics only. */
export async function validateHtml(
  html: string,
  mediaType: HtmlMediaType = "text/html",
): Promise<ValidationMessage[]> {
  return (await validateHtmlDetailed(html, mediaType)).messages;
}

/** Parses supplied CSS locally and returns syntax diagnostics without a network request. */
export function validateCss(css: string): CssValidationMessage[] {
  try {
    postcss.parse(css);
    return [];
  } catch (cause) {
    if (cause instanceof CssSyntaxError) {
      return [{
        line: cause.line ?? 0,
        message: cause.reason || "CSS syntax error.",
        context: "Local CSS syntax parser",
      }];
    }
    throw cause;
  }
}
