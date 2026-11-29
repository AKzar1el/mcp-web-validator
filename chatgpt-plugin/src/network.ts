// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { getEncoding } from "encoding-sniffer/sniffer";
import { HTML_MAX_LENGTH, SERVICE_USER_AGENT } from "./constants";
import { toPublicHttpUrl } from "./audits";
import { allowsPublicNetworkTransport, INSECURE_HTTP_DISABLED } from "../../src/network-protocol.js";
import {
  deliveryResponseHeaders,
  MAX_DELIVERY_HOPS,
  type DeliveryInputHop,
} from "./modules/http-crawl/http-delivery";

const MAX_PUBLIC_URL_LENGTH = 2_048;
const MAX_PUBLIC_HTML_BYTES = 1024 * 1024;
const MAX_PUBLIC_HTML_REDIRECTS = 3;
const PUBLIC_HTML_TIMEOUT_MS = 12_000;
const HTML_ENCODING_SNIFF_BYTES = 1_024;
const SERVICE_HOSTNAME = "web-validator-mcp.digestseo.com";
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export type HtmlMediaType = "text/html" | "application/xhtml+xml";

export interface FetchedPublicHtml {
  html: string;
  requestedUrl: string;
  finalUrl: string;
  redirectsFollowed: number;
  status: number;
  contentType: HtmlMediaType;
  /** Final response indexing directives for live SEO analysis. */
  xRobotsTag?: string;
}

export interface FetchedPublicText {
  text: string;
  requestedUrl: string;
  finalUrl: string;
  redirectsFollowed: number;
  status: number;
  contentType: string;
}

export interface FetchPublicHtmlOptions {
  /** Restricts the requested URL and every redirect to this exact origin. */
  allowedOrigin?: string;
  /** Reject an HTML redirect target before its next network request. */
  allowRedirect?: (target: URL) => boolean | Promise<boolean>;
  /** Optional per-HTTP-attempt budget callback. */
  beforeRequest?: () => Promise<void>;
}

export interface FetchPublicTextOptions {
  /** Restricts the requested URL to this exact origin. Redirects stay there unless explicitly allowed below. */
  allowedOrigin: string;
  acceptedContentTypes: readonly string[];
  maxBytes: number;
  maxRedirects?: number;
  timeoutMs?: number;
  /** Allows validated public redirect hops to leave allowedOrigin. Intended for standards-defined cases such as robots.txt. */
  allowCrossOriginRedirects?: boolean;
  /** Opt in only for gzip sitemap URLs; never decompress arbitrary HTML/robots bodies. */
  allowGzipSitemap?: boolean;
  /** Optional per-HTTP-attempt budget callback. */
  beforeRequest?: () => Promise<void>;
}

export type PublicHtmlFetchErrorCode =
  | "invalid_url"
  | "blocked_url"
  | "scope"
  | "robots"
  | "redirect"
  | "http_status"
  | "content_type"
  | "too_large"
  | "timeout"
  | "empty"
  | "fetch_failed";

export class PublicHtmlFetchError extends Error {
  override readonly name = "PublicHtmlFetchError";

  constructor(
    readonly code: PublicHtmlFetchErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

function requirePublicPageUrl(value: string, baseUrl?: string): URL {
  if (value.length === 0 || value.length > MAX_PUBLIC_URL_LENGTH) {
    throw new PublicHtmlFetchError(
      "invalid_url",
      `URL must contain between 1 and ${MAX_PUBLIC_URL_LENGTH} characters.`,
    );
  }

  const url = toPublicHttpUrl(value, baseUrl);
  if (!url) {
    throw new PublicHtmlFetchError(
      "blocked_url",
      "Use a public HTTP(S) URL without credentials or a custom port.",
    );
  }
  if (url.hostname.toLowerCase() === SERVICE_HOSTNAME) {
    throw new PublicHtmlFetchError("blocked_url", "The MCP service cannot fetch itself.");
  }

  url.hash = "";
  return url;
}

function requireAllowedOrigin(url: URL, allowedOrigin: string | undefined): void {
  if (allowedOrigin && url.origin !== allowedOrigin) {
    throw new PublicHtmlFetchError(
      "scope",
      "Crawl resources must remain on the authorized website origin.",
    );
  }
}

function requireSecureTransport(url: URL): void {
  if (!allowsPublicNetworkTransport(url)) {
    throw new PublicHtmlFetchError("blocked_url", INSECURE_HTTP_DISABLED);
  }
}

async function cancelQuietly(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Best-effort connection cleanup; the stream may already be closed.
  }
}

function getDeclaredCharacterEncoding(contentType: string | null): string | undefined {
  if (!contentType) return undefined;
  const match = /(?:^|;)\s*charset\s*=\s*(?:"([^"]*)"|([^;\s]*))/i.exec(contentType);
  if (!match) return undefined;
  return (match[1] ?? match[2] ?? "").trim();
}

function isSupportedCharacterEncoding(encoding: string): boolean {
  try {
    new TextDecoder(encoding);
    return true;
  } catch {
    return false;
  }
}

function getXmlBomCharacterEncoding(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0xfe && bytes[3] === 0xff) {
      return "utf-32be";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0x00 && bytes[3] === 0x00) {
      return "utf-32le";
    }
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return "utf-8";
  }
  if (bytes.length >= 2) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return "utf-16be";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return "utf-16le";
    }
  }
  return undefined;
}

function getHtmlBomCharacterEncoding(bytes: Uint8Array): string | undefined {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return "utf-8";
  }
  if (bytes.length >= 2) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return "utf-16be";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return "utf-16le";
    }
  }
  return undefined;
}

function getXmlCharacterEncoding(bytes: Uint8Array): string {
  const bomEncoding = getXmlBomCharacterEncoding(bytes);
  if (bomEncoding) {
    return bomEncoding;
  }
  if (bytes.length >= 4) {
    if (bytes[0] === 0x00 && bytes[1] === 0x3c && bytes[2] === 0x00 && bytes[3] === 0x3f) {
      return "utf-16be";
    }
    if (bytes[0] === 0x3c && bytes[1] === 0x00 && bytes[2] === 0x3f && bytes[3] === 0x00) {
      return "utf-16le";
    }
  }

  const declarationBytes = bytes.subarray(0, HTML_ENCODING_SNIFF_BYTES);
  let declaration = "";
  for (const byte of declarationBytes) {
    declaration += byte < 0x80 ? String.fromCharCode(byte) : "\ufffd";
  }
  const match = /^<\?xml\s+[^?]*\bencoding\s*=\s*(["'])([^"']+)\1/i.exec(declaration);
  return match?.[2].trim() || "utf-8";
}

/** Only identity, non-transfer-encoded bodies have comparable exact byte lengths. */
function exactIdentityContentLength(response: Response): number | undefined {
  const contentEncoding = response.headers.get("content-encoding")?.trim().toLowerCase();
  if ((contentEncoding && contentEncoding !== "identity") || response.headers.has("transfer-encoding")) {
    return undefined;
  }
  const value = response.headers.get("content-length");
  if (value === null || !/^\d+$/.test(value.trim())) return undefined;
  const length = Number(value);
  return Number.isSafeInteger(length) ? length : undefined;
}

function assertExactIdentityBodyLength(actual: number, declared: number | undefined): void {
  if (declared !== undefined && actual !== declared) {
    throw new Error(`Response body length (${actual} bytes) does not match Content-Length (${declared} bytes)`);
  }
}

/** Reads a response body without ever buffering more than the configured cap. */
export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  tooLargeMessage: string,
  encoding?: string,
  sniffHtmlEncoding = false,
  sniffXmlEncoding = false,
  preferXmlBom = false,
  preferHtmlBom = false,
): Promise<string> {
  const declaredLength = exactIdentityContentLength(response);
  if (declaredLength !== undefined && declaredLength > maxBytes) {
    await cancelQuietly(response);
    throw new Error(tooLargeMessage);
  }

  if (!response.body) {
    assertExactIdentityBodyLength(0, declaredLength);
    return "";
  }

  const reader = response.body.getReader();
  let totalBytes = 0;
  let text = "";
  let decoder: TextDecoder | undefined;
  let pendingChunks: Uint8Array[] = [];
  let pendingBytes = 0;

  const createDecoder = async (encodingLabel: string): Promise<TextDecoder> => {
    try {
      return new TextDecoder(encodingLabel, { fatal: false });
    } catch {
      await reader.cancel();
      throw new Error(`Unsupported response character encoding "${encodingLabel}"`);
    }
  };

  const startDecoder = async (): Promise<void> => {
    if (decoder) return;
    let encodingLabel = encoding ?? "utf-8";
    if ((encoding === undefined && (sniffHtmlEncoding || sniffXmlEncoding)) || preferXmlBom || preferHtmlBom) {
      const sniffLength = Math.min(pendingBytes, HTML_ENCODING_SNIFF_BYTES);
      const sniffBytes = new Uint8Array(sniffLength);
      let copied = 0;
      for (const chunk of pendingChunks) {
        if (copied >= sniffLength) break;
        const length = Math.min(chunk.byteLength, sniffLength - copied);
        sniffBytes.set(chunk.subarray(0, length), copied);
        copied += length;
      }
      if (preferXmlBom) {
        encodingLabel = getXmlBomCharacterEncoding(sniffBytes) ?? encodingLabel;
      } else if (preferHtmlBom) {
        encodingLabel = getHtmlBomCharacterEncoding(sniffBytes) ?? encodingLabel;
      } else {
        encodingLabel = sniffXmlEncoding
          ? getXmlCharacterEncoding(sniffBytes)
          : getEncoding(sniffBytes, {
              maxBytes: HTML_ENCODING_SNIFF_BYTES,
              defaultEncoding: "utf-8",
            });
      }
    }
    decoder = await createDecoder(encodingLabel);
    for (const chunk of pendingChunks) {
      text += decoder.decode(chunk, { stream: true });
    }
    pendingChunks = [];
    pendingBytes = 0;
  };

  if (!preferXmlBom && !preferHtmlBom && (encoding !== undefined || (!sniffHtmlEncoding && !sniffXmlEncoding))) {
    await startDecoder();
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel(tooLargeMessage);
        throw new Error(tooLargeMessage);
      }

      if (!decoder) {
        pendingChunks.push(value);
        pendingBytes += value.byteLength;
        if (pendingBytes >= HTML_ENCODING_SNIFF_BYTES) {
          await startDecoder();
        }
      } else {
        text += decoder.decode(value, { stream: true });
      }
    }
    await startDecoder();
    if (!decoder) {
      throw new Error("Response decoder was not initialized");
    }
    assertExactIdentityBodyLength(totalBytes, declaredLength);
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}


/** Gzip sitemap payloads bound both the bytes exposed by Fetch and any gzip expansion.
 * Fetch may transparently decode Content-Encoding:gzip while preserving wire
 * headers; sniff the exposed bytes before attempting a second decompression.
 */
async function readBoundedGzipResponseText(
  response: Response,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<string> {
  const declaredLength = exactIdentityContentLength(response);
  if (declaredLength !== undefined && declaredLength > maxBytes) {
    await cancelQuietly(response);
    throw new Error(tooLargeMessage);
  }
  if (!response.body) {
    assertExactIdentityBodyLength(0, declaredLength);
    return "";
  }

  // At the sitemap cap (1 MiB), holding the encoded representation avoids
  // a stream-peek race while remaining independently bounded in memory.
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel(tooLargeMessage);
        throw new Error(tooLargeMessage);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  assertExactIdentityBodyLength(totalBytes, declaredLength);
  const bytes = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, cursor);
    cursor += chunk.byteLength;
  }

  const gzipSignature = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (gzipSignature) {
    if (bytes.length < 3 || bytes[2] !== 0x08) {
      throw new Error("The resource contains an invalid gzip header.");
    }
    const compressed = new Blob([bytes.buffer as ArrayBuffer]).stream();
    const expanded = compressed.pipeThrough(
      new DecompressionStream("gzip") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>,
    );
    return readBoundedResponseText(new Response(expanded), maxBytes, tooLargeMessage);
  }

  // Node/Undici fetch may expose an already decompressed body alongside a
  // stale Content-Encoding:gzip header. Do not decode it a second time.
  const coding = response.headers.get("content-encoding")?.toLowerCase() ?? "";
  const transportDecoded = coding.split(",").some((part) => part.trim() === "gzip");
  const prefix = new TextDecoder("utf-8").decode(bytes.subarray(0, 256))
    .replace(/^\uFEFF/, "").trimStart();
  const looksLikeSitemap = /^(?:<|https?:\/\/)/i.test(prefix);
  if (!transportDecoded && !looksLikeSitemap) {
    throw new Error("The resource is neither gzip-encoded nor decoded sitemap text.");
  }
  return readBoundedResponseText(new Response(bytes.buffer as ArrayBuffer), maxBytes, tooLargeMessage);
}

/** Fetches one bounded public HTML document while validating every redirect. */
export async function fetchPublicHtml(
  value: string,
  options: FetchPublicHtmlOptions = {},
): Promise<FetchedPublicHtml> {
  const requestedUrl = requirePublicPageUrl(value);
  requireSecureTransport(requestedUrl);
  requireAllowedOrigin(requestedUrl, options.allowedOrigin);
  let currentUrl = requestedUrl;
  const visited = new Set<string>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUBLIC_HTML_TIMEOUT_MS);

  try {
    for (let redirectsFollowed = 0; ; redirectsFollowed += 1) {
      requireSecureTransport(currentUrl);
      requireAllowedOrigin(currentUrl, options.allowedOrigin);
      if (visited.has(currentUrl.href)) {
        throw new PublicHtmlFetchError("redirect", "The page returned a redirect loop.");
      }
      visited.add(currentUrl.href);

      await options.beforeRequest?.();
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          accept: "text/html,application/xhtml+xml;q=0.9",
          "user-agent": SERVICE_USER_AGENT,
        },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await cancelQuietly(response);
        if (!location) {
          throw new PublicHtmlFetchError("redirect", "The page returned a redirect without a destination.");
        }
        if (redirectsFollowed >= MAX_PUBLIC_HTML_REDIRECTS) {
          throw new PublicHtmlFetchError(
            "redirect",
            `The page exceeded the ${MAX_PUBLIC_HTML_REDIRECTS}-redirect limit.`,
          );
        }

        const nextUrl = requirePublicPageUrl(location, currentUrl.href);
        requireAllowedOrigin(nextUrl, options.allowedOrigin);
        if (options.allowRedirect && !(await options.allowRedirect(nextUrl))) {
          throw new PublicHtmlFetchError("robots", "The HTML redirect target is disallowed by robots.txt.");
        }
        if (currentUrl.protocol === "https:" && nextUrl.protocol === "http:") {
          throw new PublicHtmlFetchError("redirect", "An HTTPS-to-HTTP redirect was blocked.");
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!response.ok || response.status === 206) {
        const status = response.status;
        await cancelQuietly(response);
        throw new PublicHtmlFetchError("http_status", `The page returned HTTP ${status}.`, status);
      }

      const contentTypeHeader = response.headers.get("content-type");
      const contentType = contentTypeHeader
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase();
      if (contentType !== "text/html" && contentType !== "application/xhtml+xml") {
        await cancelQuietly(response);
        throw new PublicHtmlFetchError(
          "content_type",
          "The URL must return an HTML page with a text/html or application/xhtml+xml content type.",
        );
      }

      let html: string;
      try {
        const declaredEncoding = getDeclaredCharacterEncoding(contentTypeHeader);
        const isXhtml = contentType === "application/xhtml+xml";
        const shouldSniffHtmlEncoding = !isXhtml && (
          declaredEncoding === undefined || !isSupportedCharacterEncoding(declaredEncoding)
        );
        const shouldSniffXmlEncoding = isXhtml && declaredEncoding === undefined;
        const shouldPreferXmlBom = isXhtml && declaredEncoding !== undefined;
        const shouldPreferHtmlBom = !isXhtml
          && declaredEncoding !== undefined
          && isSupportedCharacterEncoding(declaredEncoding);
        html = await readBoundedResponseText(
          response,
          MAX_PUBLIC_HTML_BYTES,
          "The page exceeds the 1 MiB download limit.",
          shouldSniffHtmlEncoding || shouldSniffXmlEncoding ? undefined : declaredEncoding,
          shouldSniffHtmlEncoding,
          shouldSniffXmlEncoding,
          shouldPreferXmlBom,
          shouldPreferHtmlBom,
        );
      } catch (cause) {
        if (cause instanceof Error && cause.message.includes("1 MiB")) {
          throw new PublicHtmlFetchError("too_large", cause.message);
        }
        if (cause instanceof Error && cause.message.startsWith("Unsupported response character encoding")) {
          throw new PublicHtmlFetchError(
            "content_type",
            "The page declares an unsupported character encoding.",
          );
        }
        throw cause;
      }
      if (!html.trim()) {
        throw new PublicHtmlFetchError("empty", "The page returned empty HTML.");
      }
      if (html.length > HTML_MAX_LENGTH) {
        throw new PublicHtmlFetchError(
          "too_large",
          `The page exceeds the ${HTML_MAX_LENGTH.toLocaleString("en-US")}-character HTML limit.`,
        );
      }

      return {
        html,
        requestedUrl: requestedUrl.href,
        finalUrl: currentUrl.href,
        redirectsFollowed,
        status: response.status,
        contentType,
        xRobotsTag: response.headers.get("x-robots-tag")?.trim() || undefined,
      };
    }
  } catch (cause) {
    if (cause instanceof PublicHttpProbeBudgetError) throw cause;
    if (cause instanceof PublicHtmlFetchError) throw cause;
    if (controller.signal.aborted) {
      throw new PublicHtmlFetchError("timeout", "The page fetch timed out after 12 seconds.");
    }
    throw new PublicHtmlFetchError("fetch_failed", "The public page could not be fetched.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * V01: inspect a bounded same-origin redirect chain without reading HTML.
 * Only safe query-free redirect targets are followed; the last 3xx still
 * supplies evidence when its target is blocked or outside the crawl scope.
 */
/** A live request-budget denial must not be recorded as a website outage. */
export class PublicHttpProbeBudgetError extends Error {
  override readonly name = "PublicHttpProbeBudgetError";
}

export async function probePublicHttp(
  value: string,
  beforeRequest?: () => Promise<void>,
): Promise<DeliveryInputHop[]> {
  const initial = requirePublicPageUrl(value);
  requireSecureTransport(initial);
  if (initial.search || initial.hash) {
    throw new PublicHtmlFetchError("invalid_url", "HTTP delivery probes require a query-free URL.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PUBLIC_HTML_TIMEOUT_MS);
  const observations: DeliveryInputHop[] = [];
  const visited = new Set<string>();
  let current = initial;
  try {
    while (observations.length < MAX_DELIVERY_HOPS) {
      requireSecureTransport(current);
      requireAllowedOrigin(current, initial.origin);
      if (visited.has(current.href)) break;
      visited.add(current.href);
      await beforeRequest?.();
      const response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
        headers: { accept: "*/*", "user-agent": SERVICE_USER_AGENT },
      });
      observations.push({
        url: current.href,
        status_code: response.status,
        method: "GET",
        headers: deliveryResponseHeaders(response.headers),
      });
      await cancelQuietly(response);
      if (!REDIRECT_STATUSES.has(response.status) || observations.length >= MAX_DELIVERY_HOPS) break;
      const location = response.headers.get("location");
      if (!location) break;
      let next: URL;
      try {
        next = requirePublicPageUrl(location, current.href);
      } catch {
        break;
      }
      if (location.includes("?") || location.includes("#") ||
        next.href.includes("?") || next.origin !== initial.origin ||
        (current.protocol === "https:" && next.protocol === "http:")) break;
      current = next;
    }
    return observations;
  } catch (cause) {
    if (cause instanceof PublicHttpProbeBudgetError) throw cause;
    if (cause instanceof PublicHtmlFetchError) throw cause;
    if (controller.signal.aborted) {
      throw new PublicHtmlFetchError("timeout", "HTTP delivery probe timed out.");
    }
    throw new PublicHtmlFetchError("fetch_failed", "The public HTTP delivery probe could not be completed.");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches a small public text resource (for example robots.txt or a sitemap)
 * with the same URL, redirect, credential, timeout, and response-size guards
 * as the public HTML fetcher. Callers lock the initial request to a crawl origin;
 * redirects remain same-origin unless a standards-specific caller opts in.
 */
export async function fetchPublicText(
  value: string,
  options: FetchPublicTextOptions,
): Promise<FetchedPublicText> {
  const requestedUrl = requirePublicPageUrl(value);
  requireSecureTransport(requestedUrl);
  requireAllowedOrigin(requestedUrl, options.allowedOrigin);
  const maxRedirects = options.maxRedirects ?? MAX_PUBLIC_HTML_REDIRECTS;
  const allowCrossOriginRedirects = options.allowCrossOriginRedirects ?? false;
  let currentUrl = requestedUrl;
  const visited = new Set<string>();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? PUBLIC_HTML_TIMEOUT_MS);

  try {
    for (let redirectsFollowed = 0; ; redirectsFollowed += 1) {
      requireSecureTransport(currentUrl);
      if (!allowCrossOriginRedirects) requireAllowedOrigin(currentUrl, options.allowedOrigin);
      if (visited.has(currentUrl.href)) {
        throw new PublicHtmlFetchError("redirect", "The resource returned a redirect loop.");
      }
      visited.add(currentUrl.href);

      await options.beforeRequest?.();
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        credentials: "omit",
        cache: "no-store",
        signal: controller.signal,
        headers: {
          accept: options.acceptedContentTypes.join(", "),
          "user-agent": SERVICE_USER_AGENT,
        },
      });

      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        await cancelQuietly(response);
        if (!location) {
          throw new PublicHtmlFetchError("redirect", "The resource returned a redirect without a destination.");
        }
        if (redirectsFollowed >= maxRedirects) {
          throw new PublicHtmlFetchError(
            "redirect",
            `The resource exceeded the ${maxRedirects}-redirect limit.`,
          );
        }

        const nextUrl = requirePublicPageUrl(location, currentUrl.href);
        if (!allowCrossOriginRedirects) requireAllowedOrigin(nextUrl, options.allowedOrigin);
        if (currentUrl.protocol === "https:" && nextUrl.protocol === "http:") {
          throw new PublicHtmlFetchError("redirect", "An HTTPS-to-HTTP redirect was blocked.");
        }
        currentUrl = nextUrl;
        continue;
      }

      if (!response.ok || response.status === 206) {
        const status = response.status;
        await cancelQuietly(response);
        throw new PublicHtmlFetchError("http_status", `The resource returned HTTP ${status}.`, status);
      }

      const contentType = response.headers
        .get("content-type")
        ?.split(";", 1)[0]
        .trim()
        .toLowerCase() ?? "";
      const gzipSitemap = options.allowGzipSitemap === true && currentUrl.pathname.toLowerCase().endsWith(".gz");
      const gzipMediaType = contentType === "application/gzip" || contentType === "application/x-gzip"
        || contentType === "application/octet-stream";
      if (!options.acceptedContentTypes.includes(contentType) && !(gzipSitemap && gzipMediaType)) {
        await cancelQuietly(response);
        throw new PublicHtmlFetchError("content_type", "The resource returned an unsupported content type.");
      }

      let text: string;
      try {
        text = await (gzipSitemap ? readBoundedGzipResponseText : readBoundedResponseText)(
          response,
          options.maxBytes,
          "The resource exceeds the configured download limit.",
        );
      } catch (cause) {
        if (cause instanceof Error && cause.message.includes("configured download limit")) {
          throw new PublicHtmlFetchError("too_large", cause.message);
        }
        throw cause;
      }
      if (!text.trim()) {
        throw new PublicHtmlFetchError("empty", "The resource was empty.");
      }

      return {
        text,
        requestedUrl: requestedUrl.href,
        finalUrl: currentUrl.href,
        redirectsFollowed,
        status: response.status,
        contentType,
      };
    }
  } catch (cause) {
    if (cause instanceof PublicHttpProbeBudgetError) throw cause;
    if (cause instanceof PublicHtmlFetchError) throw cause;
    if (controller.signal.aborted) {
      throw new PublicHtmlFetchError("timeout", "The resource fetch timed out after 12 seconds.");
    }
    throw new PublicHtmlFetchError("fetch_failed", "The public resource could not be fetched.");
  } finally {
    clearTimeout(timer);
  }
}
