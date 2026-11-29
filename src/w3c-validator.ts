// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import {
  cancelResponseBody,
  getErrorMessage,
  readResponseText,
} from "./network.js";
import { PACKAGE_VERSION } from "./version.js";
import { withEphemeralNuChecker } from "./nu-ephemeral.js";

export interface W3CMessage {
  type: string;
  subType?: string;
  lastLine?: number;
  lastColumn?: number;
  firstLine?: number;
  firstColumn?: number;
  message: string;
  extract?: string;
}

export type W3CMessageSeverity = "error" | "warning" | "info";
export type HtmlValidationMediaType = "text/html" | "application/xhtml+xml";

export interface HtmlValidationResult {
  messages: W3CMessage[];
  total: number;
  truncated: boolean;
  counts: Record<W3CMessageSeverity, number>;
  checker?: "w3c_remote" | "nu_local";
}
export type HtmlCheckerMode = "auto" | "remote" | "local";

export function getW3CMessageSeverity(
  message: Pick<W3CMessage, "type" | "subType">,
): W3CMessageSeverity {
  const type = message.type.trim().toLowerCase();
  if (type === "error" || type === "non-document-error") return "error";
  if (type === "warning" || (type === "info" && message.subType?.trim().toLowerCase() === "warning")) {
    return "warning";
  }
  return "info";
}

export interface CSSMessage {
  line: number;
  type: string;
  message: string;
  context?: string;
  compatibility?: "known-validator-limitation";
}

export interface CssValidationResult {
  messages: CSSMessage[];
  total: number;
  truncated: boolean;
  counts: {
    error: number;
    warning?: number;
    compatibilityLimitation: number;
  };
}

const VALIDATOR_TIMEOUT_MS = 20_000;
const MAX_HTML_BYTES = 2_000_000;
export const MAX_CSS_VALIDATION_BYTES = 128_000;
const MAX_VALIDATOR_RESPONSE_BYTES = 5_000_000;
const USER_AGENT = `mcp-web-validator/${PACKAGE_VERSION} (+https://digestseo.com/validator-mcp/)`;
export const MAX_VALIDATION_MESSAGES = 200;
const MAX_HTML_EXTRACT_CHARS = 500;
const MAX_DIAGNOSTIC_MESSAGE_CHARS = 1_000;
const MAX_CSS_CONTEXT_CHARS = 500;
const MAX_DIAGNOSTIC_SUBTYPE_CHARS = 64;

function boundDiagnosticText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 3)}...` : text;
}

function isKnownCssValidatorLimitation(type: string | undefined, message: string): boolean {
  if (type?.trim().toLowerCase() !== "at-rule") return false;
  const normalized = message.trim().toLowerCase().replace(/[“”"'‘’]/g, "");
  return normalized === "unrecognized at-rule @container";
}

function normalizeCssDiagnosticMessage(value: unknown, fallback: string): string {
  const message = typeof value === "string" ? value.trim() : "";
  return boundDiagnosticText(message || fallback, MAX_DIAGNOSTIC_MESSAGE_CHARS);
}

function normalizeCssDiagnosticLine(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function assertContentSize(content: string, maxBytes: number, label: string): void {
  const size = Buffer.byteLength(content, "utf8");
  if (size > maxBytes) {
    throw new Error(`${label} exceeds the ${maxBytes}-byte validation limit`);
  }
}

function normalizeW3CMessage(message: unknown): W3CMessage {
  if (typeof message !== "object" || message === null) {
    throw new Error("W3C HTML validator returned a malformed message");
  }

  const candidate = message as Record<string, unknown>;
  if (typeof candidate.type !== "string" || typeof candidate.message !== "string" || !candidate.message.trim()) {
    throw new Error("W3C HTML validator returned a malformed message");
  }
  const type = candidate.type.trim().toLowerCase();
  if (!["error", "warning", "info", "non-document-error"].includes(type)) {
    throw new Error("W3C HTML validator returned a malformed message");
  }

  const normalized: W3CMessage = {
    type,
    message: boundDiagnosticText(candidate.message, MAX_DIAGNOSTIC_MESSAGE_CHARS),
  };

  for (const field of ["lastLine", "lastColumn", "firstLine", "firstColumn"] as const) {
    if (typeof candidate[field] === "number" && Number.isSafeInteger(candidate[field]) && candidate[field] >= 0) {
      normalized[field] = candidate[field];
    }
  }

  if (typeof candidate.extract === "string") {
    normalized.extract = boundDiagnosticText(candidate.extract, MAX_HTML_EXTRACT_CHARS);
  }

  if (typeof candidate.subType === "string") {
    normalized.subType = boundDiagnosticText(candidate.subType.trim(), MAX_DIAGNOSTIC_SUBTYPE_CHARS);
  }

  return normalized;
}

function normalizeNuHtmlPayload(text: string): HtmlValidationResult {
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== "object" || !("messages" in data)
    || !Array.isArray(data.messages)) {
    throw new Error("W3C HTML validator returned an invalid response shape");
  }
  const normalized = data.messages.map(normalizeW3CMessage);
  if (normalized.some((item) => item.type === "non-document-error")) {
    throw new Error("W3C HTML validator could not complete validation (non-document-error)");
  }
  const counts: HtmlValidationResult["counts"] = { error: 0, warning: 0, info: 0 };
  for (const item of normalized) counts[getW3CMessageSeverity(item)] += 1;
  return {
    messages: normalized.slice(0, MAX_VALIDATION_MESSAGES),
    total: normalized.length,
    truncated: normalized.length > MAX_VALIDATION_MESSAGES,
    counts,
  };
}

/** Only a user-configured loopback Nu HTTP service may receive local fallback markup. */
function configuredLocalNuUrl(): string | undefined {
  const setting = process.env.MCP_WEB_VALIDATOR_NU_LOCAL_URL?.trim();
  if (!setting) return undefined;
  let url: URL;
  try {
    url = new URL(setting);
  } catch {
    throw new Error("MCP_WEB_VALIDATOR_NU_LOCAL_URL is not a valid URL");
  }
  if (url.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(url.hostname)
    || url.username || url.password || url.hash
    || !["/", "/nu/"].includes(url.pathname)
    || [...url.searchParams.keys()].some((key) => key !== "out")) {
    throw new Error("MCP_WEB_VALIDATOR_NU_LOCAL_URL must be an HTTP loopback-only Nu endpoint");
  }
  url.search = "?out=json";
  return url.href;
}

function isTransientNuFailure(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!(error instanceof Error)) return false;
  return /(?:timeout|timed out|abort|fetch failed|HTTP status (?:206|408|429|5\d\d))/i.test(error.message);
}

async function validateHtmlAtLocalNu(
  html: string,
  mediaType: HtmlValidationMediaType,
  url: string,
): Promise<HtmlValidationResult> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": mediaType + "; charset=utf-8", "User-Agent": USER_AGENT },
    body: html,
    redirect: "error",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok || response.status === 206) {
    await cancelResponseBody(response);
    throw new Error("Local Nu HTML checker returned HTTP status " + response.status);
  }
  return {
    ...normalizeNuHtmlPayload(await readResponseText(response, MAX_VALIDATOR_RESPONSE_BYTES)),
    checker: "nu_local",
  };
}

function configuredLocalNuJava(): string | undefined {
  const java = process.env.MCP_WEB_VALIDATOR_NU_JAVA_PATH?.trim();
  return java || undefined;
}

async function validateHtmlAtAvailableLocalNu(
  html: string,
  mediaType: HtmlValidationMediaType,
  httpUrl?: string,
  javaExecutable?: string,
): Promise<HtmlValidationResult> {
  if (httpUrl) return validateHtmlAtLocalNu(html, mediaType, httpUrl);
  if (javaExecutable) {
    return withEphemeralNuChecker(javaExecutable,
      (url) => validateHtmlAtLocalNu(html, mediaType, url));
  }
  throw new Error(
    "Local Nu requires MCP_WEB_VALIDATOR_NU_JAVA_PATH (on-demand Java 17+ runtime) " +
    "or MCP_WEB_VALIDATOR_NU_LOCAL_URL (loopback service)",
  );
}

/** Validates HTML/XHTML using the W3C Nu HTML Checker API and retains bounded-output metadata. */
export async function validateHtmlContentDetailed(
  htmlContent: string,
  mediaType: HtmlValidationMediaType = "text/html",
  checker: HtmlCheckerMode = "auto",
): Promise<HtmlValidationResult> {
  const url = "https://validator.w3.org/nu/?out=json";

  try {
    assertContentSize(htmlContent, MAX_HTML_BYTES, "HTML content");
    const local = checker !== "remote" ? configuredLocalNuUrl() : undefined;
    const localJava = checker !== "remote" ? configuredLocalNuJava() : undefined;
    if (checker === "local") {
      return await validateHtmlAtAvailableLocalNu(htmlContent, mediaType, local, localJava);
    }
    try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": `${mediaType}; charset=utf-8`,
        "User-Agent": USER_AGENT,
      },
      body: htmlContent,
      redirect: "error",
      signal: AbortSignal.timeout(VALIDATOR_TIMEOUT_MS),
    });

    // A partial JSON payload can look clean while omitting validator diagnostics.
    if (!response.ok || response.status === 206) {
      await cancelResponseBody(response);
      throw new Error(`W3C HTML validator returned HTTP status ${response.status}`);
    }

    return normalizeNuHtmlPayload(await readResponseText(response, MAX_VALIDATOR_RESPONSE_BYTES));
    } catch (cause) {
      if (checker !== "auto" || !(local || localJava) || !isTransientNuFailure(cause)) throw cause;
      return await validateHtmlAtAvailableLocalNu(htmlContent, mediaType, local, localJava);
    }
  } catch (error: unknown) {
    throw new Error(`HTML validation failed: ${getErrorMessage(error)}`);
  }
}

/** Backwards-compatible convenience API returning capped diagnostics only. */
export async function validateHtmlContent(
  htmlContent: string,
  mediaType: HtmlValidationMediaType = "text/html",
  checker: HtmlCheckerMode = "auto",
): Promise<W3CMessage[]> {
  return (await validateHtmlContentDetailed(htmlContent, mediaType, checker)).messages;
}

/** Validates CSS using the W3C Jigsaw CSS Validator API and retains bounded-output metadata. */
export async function validateCssContentDetailed(cssContent: string): Promise<CssValidationResult> {
  const url = "https://jigsaw.w3.org/css-validator/validator";

  try {
    assertContentSize(cssContent, MAX_CSS_VALIDATION_BYTES, "CSS content");
    const form = new FormData();
    form.set("text", cssContent);
    form.set("output", "json");
    form.set("warning", "2");
    form.set("profile", "css3svg");

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "User-Agent": USER_AGENT,
      },
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(VALIDATOR_TIMEOUT_MS),
    });

    // Incomplete upstream diagnostics cannot establish a valid CSS verdict.
    if (!response.ok || response.status === 206) {
      await cancelResponseBody(response);
      throw new Error(`W3C CSS validator returned HTTP status ${response.status}`);
    }

    const text = await readResponseText(response, MAX_VALIDATOR_RESPONSE_BYTES);

    // An empty upstream response is indeterminate and must never be presented as a clean result.
    if (!text || text.trim() === "") {
      throw new Error("W3C CSS validator returned an empty response");
    }

    const data = JSON.parse(text) as {
      cssvalidation?: {
        validity?: boolean;
        errors?: Array<{
          line?: unknown;
          message: string;
          context?: string;
          type?: string;
        }>;
        warnings?: Array<{
          line?: unknown;
          message: string;
          context?: string;
          type?: string;
        }>;
      };
    };

    if (!data.cssvalidation || typeof data.cssvalidation !== "object") {
      throw new Error("W3C CSS validator returned an invalid response shape");
    }
    if (typeof data.cssvalidation.validity !== "boolean") {
      throw new Error("W3C CSS validator returned an invalid response shape");
    }
    if (("errors" in data.cssvalidation && !Array.isArray(data.cssvalidation.errors))
      || ("warnings" in data.cssvalidation && !Array.isArray(data.cssvalidation.warnings))) {
      throw new Error("W3C CSS validator returned an invalid response shape");
    }

    const errors = data.cssvalidation.errors || [];
    const warnings = data.cssvalidation.warnings || [];
    if (data.cssvalidation.validity === false && errors.length === 0) {
      throw new Error("W3C CSS validator reported invalid CSS without error diagnostics");
    }
    const normalizedErrors = errors.map((err) => {
      const message = normalizeCssDiagnosticMessage(err.message, "Unknown CSS validation error");
      return {
        line: normalizeCssDiagnosticLine(err.line),
        type: "error",
        message,
        context: typeof err.context === "string" && err.context
          ? boundDiagnosticText(err.context, MAX_CSS_CONTEXT_CHARS) : undefined,
        ...(isKnownCssValidatorLimitation(err.type, message)
          ? { compatibility: "known-validator-limitation" as const }
          : {}),
      };
    });
    const normalizedWarnings = warnings.map((warning) => ({
      line: normalizeCssDiagnosticLine(warning.line),
      type: "warning",
      message: normalizeCssDiagnosticMessage(warning.message, "Unknown CSS validation warning"),
      context: typeof warning.context === "string" && warning.context
        ? boundDiagnosticText(warning.context, MAX_CSS_CONTEXT_CHARS) : undefined,
    }));
    const normalized = [...normalizedErrors, ...normalizedWarnings];
    const compatibilityLimitation = normalizedErrors.filter(
      (message) => message.compatibility === "known-validator-limitation",
    ).length;
    return {
      messages: normalized.slice(0, MAX_VALIDATION_MESSAGES),
      total: normalized.length,
      truncated: normalized.length > MAX_VALIDATION_MESSAGES,
      counts: {
        error: normalizedErrors.length - compatibilityLimitation,
        warning: normalizedWarnings.length,
        compatibilityLimitation,
      },
    };
  } catch (error: unknown) {
    throw new Error(`CSS validation failed: ${getErrorMessage(error)}`);
  }
}

/** Backwards-compatible convenience API returning capped CSS diagnostics only. */
export async function validateCssContent(cssContent: string): Promise<CSSMessage[]> {
  return (await validateCssContentDetailed(cssContent)).messages;
}
