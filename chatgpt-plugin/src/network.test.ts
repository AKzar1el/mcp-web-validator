// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPublicHtml, fetchPublicText, probePublicHttp, PublicHtmlFetchError, readBoundedResponseText } from "./network";
import { checkBrokenLinksDetailed } from "./audits";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("explicit external HTTP transport configuration", () => {
  it("blocks all hosted live HTTP fetch paths before any network request", async () => {
    vi.stubEnv("MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP", "true");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const target = "http://example.com/";
    await expect(fetchPublicHtml(target)).rejects.toMatchObject({ code: "blocked_url" });
    await expect(fetchPublicText(target, { allowedOrigin: target.slice(0, -1), maxBytes: 1024, acceptedContentTypes: ["text/plain"] })).rejects.toMatchObject({ code: "blocked_url" });
    await expect(probePublicHttp(target)).rejects.toMatchObject({ code: "blocked_url" });
    const result = await checkBrokenLinksDetailed('<a href="http://example.com/">HTTP</a>', undefined, 1);
    expect(result.links[0]).toMatchObject({ status: "blocked", ok: false, message: expect.stringContaining("disabled by default") });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("permits deliberately configured HTTP without allowing private targets or HTTPS downgrades", async () => {
    vi.stubEnv("MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP", "1");
    const fetchMock = vi.fn(async (target: URL) => target.protocol === "https:"
      ? new Response(null, { status: 302, headers: { location: "http://example.com/insecure" } })
      : htmlResponse());
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPublicHtml("http://example.com/")).resolves.toMatchObject({ finalUrl: "http://example.com/" });
    await expect(fetchPublicHtml("http://127.0.0.1/")).rejects.toMatchObject({ code: "blocked_url" });
    await expect(fetchPublicHtml("https://example.com/")).rejects.toMatchObject({ code: "redirect" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

function htmlResponse(html = "<!doctype html><title>Example</title>", init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  if (!headers.has("content-type")) headers.set("content-type", "text/html; charset=utf-8");
  return new Response(html, { ...init, headers });
}

describe("readBoundedResponseText identity Content-Length", () => {
  it.each(["2", "8"])("rejects an identity byte-count mismatch (declared %s, actual 5)", async (length) => {
    const response = new Response("hello", { headers: { "content-length": length } });
    await expect(readBoundedResponseText(response, 1024, "too large"))
      .rejects.toThrow(`Response body length (5 bytes) does not match Content-Length (${length} bytes)`);
  });

  it("rejects a nonzero declared identity length for an absent body", async () => {
    const response = new Response(null, { headers: { "content-length": "5" } });
    await expect(readBoundedResponseText(response, 1024, "too large"))
      .rejects.toThrow("Response body length (0 bytes) does not match Content-Length (5 bytes)");
  });

  it("accepts an exact identity body length", async () => {
    const response = new Response("hello", { headers: { "content-length": "5" } });
    await expect(readBoundedResponseText(response, 1024, "too large")).resolves.toBe("hello");
  });

  it.each([
    { name: "decoded gzip", headers: new Headers({ "content-length": "8", "content-encoding": "gzip" }) },
    { name: "chunked identity", headers: new Headers({ "content-length": "8", "transfer-encoding": "chunked" }) },
    { name: "unsafe length", headers: new Headers({ "content-length": "9007199254740992" }) },
  ])("does not compare non-comparable $name length headers", async ({ headers }) => {
    const response = new Response("hello", { headers });
    await expect(readBoundedResponseText(response, 1024, "too large")).resolves.toBe("hello");
  });

  it("still enforces streaming byte caps for chunked identity responses", async () => {
    const response = new Response("hello", {
      headers: { "content-length": "2", "transfer-encoding": "chunked" },
    });
    await expect(readBoundedResponseText(response, 3, "too large")).rejects.toThrow("too large");
  });
});

describe("fetchPublicHtml", () => {
  it("fetches one normalized public HTML page without forwarding user credentials", async () => {
    const fetchMock = vi.fn(async (_target: RequestInfo | URL, _init?: RequestInit) => htmlResponse());
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com:443/page?q=1#fragment")).resolves.toMatchObject({
      requestedUrl: "https://example.com/page?q=1",
      finalUrl: "https://example.com/page?q=1",
      redirectsFollowed: 0,
      status: 200,
      contentType: "text/html",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [target, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(target)).toBe("https://example.com/page?q=1");
    expect(init).toMatchObject({
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
    });
    expect(init?.headers).toEqual({
      accept: "text/html,application/xhtml+xml;q=0.9",
      "user-agent": expect.stringContaining("DigestSEO-Web-Validator/0.6.0"),
    });
  });

  it("accepts XHTML and decodes its XML-declared character encoding", async () => {
    const prefix = '<?xml version="1.0" encoding="windows-1252"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Caf';
    const suffix = "</title></head><body /></html>";
    const body = new Uint8Array([
      ...new TextEncoder().encode(prefix),
      0xe9,
      ...new TextEncoder().encode(suffix),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "application/xhtml+xml" },
    })));

    await expect(fetchPublicHtml("https://example.com/page.xhtml")).resolves.toMatchObject({
      html: `${prefix}\u00e9${suffix}`,
      contentType: "application/xhtml+xml",
    });
  });
  it("preserves the final X-Robots-Tag value for live SEO analysis", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse(undefined, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "x-robots-tag": "noindex, follow",
      },
    })));

    await expect(fetchPublicHtml("https://example.com/header-noindex")).resolves.toMatchObject({
      xRobotsTag: "noindex, follow",
    });
  });

  it("decodes HTML using the HTTP-declared character encoding", async () => {
    const body = new Uint8Array([
      60, 116, 105, 116, 108, 101, 62, 67, 97, 102, 233, 60, 47, 116, 105, 116, 108, 101, 62,
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "text/html; charset=windows-1252" },
    })));

    await expect(fetchPublicHtml("https://example.com/legacy")).resolves.toMatchObject({
      html: "<title>Café</title>",
    });
  });

  it("gives an HTML BOM precedence over a conflicting HTTP charset", async () => {
    const body = new Uint8Array([
      0xef, 0xbb, 0xbf,
      ...new TextEncoder().encode("<title>Caf\u00e9</title>"),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "text/html; charset=windows-1252" },
    })));

    await expect(fetchPublicHtml("https://example.com/html-bom-conflict")).resolves.toMatchObject({
      html: "<title>Caf\u00e9</title>",
    });
  });
  it("decodes an early HTML meta charset when HTTP omits one", async () => {
    const body = new Uint8Array([
      ...new TextEncoder().encode('<meta charset="windows-1252"><title>Caf'),
      0xe9,
      ...new TextEncoder().encode("</title>"),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "text/html" },
    })));

    await expect(fetchPublicHtml("https://example.com/meta-charset")).resolves.toMatchObject({
      html: '<meta charset="windows-1252"><title>Caf\u00e9</title>',
    });
  });

  it("keeps HTTP charset precedence over an HTML meta charset", async () => {
    const body = new TextEncoder().encode('<meta charset="windows-1252"><title>Caf\u00e9</title>');
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "text/html; charset=utf-8" },
    })));

    await expect(fetchPublicHtml("https://example.com/http-charset-wins")).resolves.toMatchObject({
      html: '<meta charset="windows-1252"><title>Caf\u00e9</title>',
    });
  });

  it("falls back to an early HTML meta charset when HTTP declares an unsupported charset", async () => {
    const body = new Uint8Array([
      ...new TextEncoder().encode('<meta charset="windows-1252"><title>Caf'),
      0xe9,
      ...new TextEncoder().encode("</title>"),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, {
      headers: { "content-type": "text/html; charset=definitely-not-an-encoding" },
    })));

    await expect(fetchPublicHtml("https://example.com/unsupported-charset-meta")).resolves.toMatchObject({
      html: '<meta charset="windows-1252"><title>Caf\u00e9</title>',
    });
  });

  it("falls back to UTF-8 when HTTP declares an unsupported charset and HTML has no usable meta charset", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("<title>Caf\u00e9</title>", {
      headers: { "content-type": "text/html; charset=definitely-not-an-encoding" },
    })));

    await expect(fetchPublicHtml("https://example.com/unsupported-charset-default")).resolves.toMatchObject({
      html: "<title>Caf\u00e9</title>",
    });
  });

  it.each([
    "ftp://example.com/file",
    "https://user:password@example.com/",
    "https://example.com:8443/",
    "http://example.com:443/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://[::ffff:127.0.0.1]/",
    "https://service.internal/",
    "https://service.test/",
    "https://web-validator-mcp.digestseo.com/mcp",
  ])("rejects blocked destination %s before fetching", async (url) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml(url)).rejects.toBeInstanceOf(PublicHtmlFetchError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows relative redirects and records the final URL", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "/final" } }))
      .mockResolvedValueOnce(htmlResponse());
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com/start")).resolves.toMatchObject({
      requestedUrl: "https://example.com/start",
      finalUrl: "https://example.com/final",
      redirectsFollowed: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects a redirect to a private destination before the second fetch", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com/start")).rejects.toMatchObject({
      code: "blocked_url",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects HTTPS downgrade redirects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(null, { status: 302, headers: { location: "http://example.com/insecure" } }),
      ),
    );

    await expect(fetchPublicHtml("https://example.com/start")).rejects.toMatchObject({
      code: "redirect",
      message: expect.stringContaining("HTTPS-to-HTTP"),
    });
  });

  it("rejects a crawl redirect that leaves the locked website origin before a second fetch", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "https://public.example.org/page" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com/start", { allowedOrigin: "https://example.com" }))
      .rejects.toMatchObject({ code: "scope" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects redirect loops and redirect chains longer than three hops", async () => {
    const loopFetch = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "/loop" } }),
    );
    vi.stubGlobal("fetch", loopFetch);
    await expect(fetchPublicHtml("https://example.com/loop")).rejects.toMatchObject({ code: "redirect" });

    const chainFetch = vi.fn(async (target: URL) => {
      const step = Number(new URL(target).pathname.slice(1) || "0");
      return new Response(null, { status: 302, headers: { location: `/${step + 1}` } });
    });
    vi.stubGlobal("fetch", chainFetch);
    await expect(fetchPublicHtml("https://example.com/0")).rejects.toMatchObject({
      code: "redirect",
      message: expect.stringContaining("3-redirect"),
    });
    expect(chainFetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["application/json", "{}"],
    ["text/plain", "plain text"],
  ])("rejects non-HTML content type %s", async (contentType, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { headers: { "content-type": contentType } })),
    );

    await expect(fetchPublicHtml("https://example.com/page")).rejects.toMatchObject({
      code: "content_type",
    });
  });

  it("rejects HTTP failures, empty HTML, and oversized declared bodies", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("error", { status: 404 })));
    await expect(fetchPublicHtml("https://example.com/not-found")).rejects.toMatchObject({
      code: "http_status",
    });

    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("   ")));
    await expect(fetchPublicHtml("https://example.com/empty")).rejects.toMatchObject({ code: "empty" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => htmlResponse("small", { headers: { "content-length": String(1024 * 1024 + 1) } })),
    );
    await expect(fetchPublicHtml("https://example.com/large")).rejects.toMatchObject({ code: "too_large" });
  });

  it("accepts small transparently decoded compressed HTML despite its larger wire length", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("<title>Small</title>", {
      headers: { "content-encoding": "gzip", "content-length": String(1024 * 1024 + 1) },
    })));

    await expect(fetchPublicHtml("https://example.com/compressed")).resolves.toMatchObject({
      html: "<title>Small</title>",
    });
  });

  it("keeps the declared-length early rejection for identity-encoded HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("<title>Small</title>", {
      headers: { "content-encoding": "identity", "content-length": String(1024 * 1024 + 1) },
    })));

    await expect(fetchPublicHtml("https://example.com/identity")).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("still enforces the streamed byte cap for decoded compressed HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("x".repeat(1024 * 1024 + 1), {
      headers: { "content-encoding": "gzip", "content-length": "20" },
    })));

    await expect(fetchPublicHtml("https://example.com/large-compressed")).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it.each([true, false])("rejects partial HTTP 206 HTML with content-range header present=%s", async (hasRange) => {
    const headers: Record<string, string> = { "content-type": "text/html" };
    if (hasRange) headers["content-range"] = "bytes 0-39/100";
    const fetchMock = vi.fn(async () => new Response("<html><title>Incomplete</title></html>", {
      status: 206,
      headers,
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com/partial")).rejects.toMatchObject({
      code: "http_status",
      status: 206,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects HTTP 206 after a valid redirect instead of treating partial HTML as a complete page", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "/partial" } }))
      .mockResolvedValueOnce(htmlResponse("<html><title>Partial</title></html>", { status: 206 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicHtml("https://example.com/start")).rejects.toMatchObject({
      code: "http_status",
      status: 206,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects streamed bodies and decoded HTML beyond their separate limits", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("x".repeat(1024 * 1024 + 1))));
    await expect(fetchPublicHtml("https://example.com/bytes")).rejects.toMatchObject({ code: "too_large" });

    vi.stubGlobal("fetch", vi.fn(async () => htmlResponse("x".repeat(200_001))));
    await expect(fetchPublicHtml("https://example.com/characters")).rejects.toMatchObject({
      code: "too_large",
      message: expect.stringContaining("200,000-character"),
    });
  });

  it("applies one timeout across the entire fetch", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn((_target: URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
      ),
    );

    const pending = fetchPublicHtml("https://example.com/slow");
    const assertion = expect(pending).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
  });
});

describe("fetchPublicText", () => {
  const textOptions = {
    allowedOrigin: "https://example.com",
    acceptedContentTypes: ["text/plain"],
    maxBytes: 1_024,
    maxRedirects: 5,
  } as const;

  it("rejects an identity Content-Length mismatch in gzip-sitemap decoding", async () => {
    const xml = "<urlset><url><loc>https://example.com/</loc></url></urlset>";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(xml, {
      headers: { "content-type": "application/gzip", "content-length": String(xml.length + 2) },
    })));

    await expect(fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    })).rejects.toMatchObject({ code: "fetch_failed" });
  });

  it("does not compare chunked Content-Length when decoding sitemap text", async () => {
    const xml = "<urlset><url><loc>https://example.com/</loc></url></urlset>";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(xml, {
      headers: {
        "content-type": "application/gzip",
        "content-length": String(xml.length + 2),
        "transfer-encoding": "chunked",
      },
    })));
    await expect(fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    })).resolves.toMatchObject({ text: xml });
  });

  it("rejects partial HTTP 206 sitemap payloads rather than auditing incomplete XML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response("<urlset><url><loc>https://example.com/incomplete</loc></url>", {
        status: 206,
        headers: { "content-type": "application/xml", "content-range": "bytes 0-60/128" },
      }),
    ));
    await expect(fetchPublicText("https://example.com/map.xml", {
      ...textOptions, acceptedContentTypes: ["application/xml"],
    })).rejects.toMatchObject({ code: "http_status" });
  });

  it("never accepts gzip media types for an ordinary non-gzip URL", async () => {
    const fetchMock = vi.fn(async () =>
      new Response("not XML", { headers: { "content-type": "application/gzip" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPublicText("https://example.com/map.xml", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    })).rejects.toMatchObject({ code: "content_type" });
  });

  it("caps compressed gzip bytes before expanding a sitemap", async () => {
    const compressed = await new Response(
      new Blob(["<urlset><url><loc>https://example.com/page</loc></url></urlset>"])
        .stream().pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer();
    const fetchMock = vi.fn(async () =>
      new Response(compressed, { headers: { "content-type": "application/gzip" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], maxBytes:8,
      allowGzipSitemap: true,
    })).rejects.toMatchObject({ code: "too_large" });
  });

  it("rejects corrupted gzip bytes instead of interpreting them as sitemap XML", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x01]), {
        headers: { "content-type": "application/gzip" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    })).rejects.toMatchObject({ code: "fetch_failed" });
  });


  it("accepts an already decoded gzip sitemap from Fetch without decompressing it twice", async () => {
    const xml = "<urlset><url><loc>https://example.com/page</loc></url></urlset>";
    // Network fetch may transparently decode a gzip HTTP response while
    // preserving the Content-Encoding header (Node/Undici behavior).
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(xml, {
        headers: { "content-type": "application/gzip", "content-encoding": "gzip" },
      }),
    ));
    const result = await fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    });
    expect(result.text).toBe(xml);
  });

  it("accepts a small decoded gzip sitemap despite a larger retained wire content length", async () => {
    const xml = "<urlset><url><loc>https://example.com/page</loc></url></urlset>";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(xml, {
      headers: {
        "content-type": "application/gzip",
        "content-encoding": "gzip",
        "content-length": "4096",
      },
    })));

    const result = await fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    });
    expect(result.text).toBe(xml);
  });

  it("still rejects oversized already decoded gzip transport bodies", async () => {
    const xml = "<urlset>" + " ".repeat(1100) + "</urlset>";
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(xml, {
        headers: { "content-type": "application/gzip", "content-encoding": "gzip", "content-length": "12" },
      }),
    ));
    await expect(fetchPublicText("https://example.com/map.xml.gz", {
      ...textOptions, acceptedContentTypes: ["application/xml"], allowGzipSitemap: true,
    })).rejects.toMatchObject({ code: "too_large" });
  });

  it("keeps redirects on the locked origin by default", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "https://robots.example.net/policy.txt" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicText("https://example.com/robots.txt", textOptions)).rejects.toMatchObject({
      code: "scope",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still requires the initial request to match the locked origin when cross-origin redirects are allowed", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicText("https://robots.example.net/policy.txt", {
      ...textOptions,
      allowCrossOriginRedirects: true,
    })).rejects.toMatchObject({ code: "scope" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still blocks private redirect targets when cross-origin redirects are explicitly allowed", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicText("https://example.com/robots.txt", {
      ...textOptions,
      allowCrossOriginRedirects: true,
    })).rejects.toMatchObject({ code: "blocked_url" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
