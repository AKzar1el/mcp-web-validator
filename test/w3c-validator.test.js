// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import test from "node:test";
import {
  getW3CMessageSeverity,
  validateCssContent,
  validateHtmlContent,
} from "../dist/w3c-validator.js";

test("Nu non-document-error messages retain error severity", () => {
  assert.equal(
    getW3CMessageSeverity({ type: "non-document-error" }),
    "error",
  );
});

test("Nu non-document-error makes HTML validation indeterminate even alongside document errors", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    messages: [
      { type: "error", message: "Missing alt" },
      { type: "non-document-error", message: "Internal checker failure" },
    ],
  });
  try {
    await assert.rejects(
      validateHtmlContent("<html><body><img></body></html>"),
      /HTML validation failed: W3C HTML validator could not complete validation/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing HTML validator messages fail instead of producing a clean result", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({}), { status: 200 });

  try {
    await assert.rejects(
      validateHtmlContent("<!doctype html><html><title>Example</title></html>"),
      /HTML validation failed: W3C HTML validator returned an invalid response shape/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("partial Nu responses cannot certify HTML validation as clean", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ messages: [] }, { status: 206 });
  try {
    await assert.rejects(
      validateHtmlContent("<!doctype html><html><title>Example</title></html>"),
      /HTML validation failed: W3C HTML validator returned HTTP status 206/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("malformed HTML validator messages fail instead of being silently dropped", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      messages: [
        { type: "error", message: "Bad element" },
        { type: "error" },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

  try {
    await assert.rejects(
      validateHtmlContent("<!doctype html><html><body></body></html>"),
      /HTML validation failed: W3C HTML validator returned a malformed message/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("empty Nu diagnostic messages fail closed instead of producing unhelpful success output", async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const message of ["", "  \n \t"]) {
      globalThis.fetch = async () => Response.json({
        messages: [{ type: "info", message }],
      });
      await assert.rejects(
        validateHtmlContent("<!doctype html><html><title>Example</title></html>"),
        /HTML validation failed: W3C HTML validator returned a malformed message/,
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("unknown Nu message types fail closed instead of being counted as informational", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    messages: [{ type: "validation-aborted", message: "The checker could not finish" }],
  });
  try {
    await assert.rejects(
      validateHtmlContent("<!doctype html><html><title>Example</title></html>"),
      /HTML validation failed: W3C HTML validator returned a malformed message/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator normalizes upstream messages to the advertised contract", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      messages: [
        {
          type: "error",
          message: "Bad element",
          firstLine: 4,
          firstColumn: 2,
          lastLine: 4,
          lastColumn: 9,
          extract: "<badtag>",
          subType: "warning",
          url: "https://example.com/",
          hiliteStart: 1,
          hiliteLength: 8,
          offset: 0,
        },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

  try {
    const messages = await validateHtmlContent("<!doctype html><html><body></body></html>");
    assert.deepEqual(messages, [
      {
        type: "error",
        message: "Bad element",
        firstLine: 4,
        firstColumn: 2,
        lastLine: 4,
        lastColumn: 9,
        extract: "<badtag>",
        subType: "warning",
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator omits unsafe and negative upstream source locations", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    messages: [
      {
        type: "error",
        message: "Invalid heading",
        firstLine: -2,
        firstColumn: 3,
        lastLine: Number.MAX_SAFE_INTEGER + 1,
        lastColumn: -1,
      },
    ],
  });

  try {
    const messages = await validateHtmlContent("<!doctype html><title>Test</title>");
    assert.deepEqual(messages, [{ type: "error", message: "Invalid heading", firstColumn: 3 }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator bounds oversized source extracts without losing diagnostic counts", async () => {
  const originalFetch = globalThis.fetch;
  const longExtract = `<main>${"x".repeat(10_000)}</main>`;
  globalThis.fetch = async () => Response.json({
    messages: [
      { type: "error", message: "Missing required attribute", extract: longExtract },
      { type: "warning", message: "Review this element", extract: "<img>" },
    ],
  });

  try {
    const { validateHtmlContentDetailed } = await import("../dist/w3c-validator.js");
    const result = await validateHtmlContentDetailed("<!doctype html><title>Test</title>");
    assert.equal(result.messages[0].extract?.length, 500);
    assert.equal(result.messages[0].extract?.endsWith("..."), true);
    assert.equal(result.messages[1].extract, "<img>");
    assert.equal(result.messages[0].message, "Missing required attribute");
    assert.equal(result.total, 2);
    assert.deepEqual(result.counts, { error: 1, warning: 1, info: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator bounds oversized diagnostic text and normalizes accepted type tokens", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    messages: [{
      type: `  ${" ".repeat(3_000)}ERROR `,
      message: "M".repeat(10_000),
      subType: "W".repeat(1_000),
    }],
  });

  try {
    const { validateHtmlContentDetailed } = await import("../dist/w3c-validator.js");
    const result = await validateHtmlContentDetailed("<!doctype html><title>Test</title>");
    assert.equal(result.messages[0].type, "error");
    assert.equal(result.messages[0].message.length, 1_000);
    assert.equal(result.messages[0].message.endsWith("..."), true);
    assert.equal(result.messages[0].subType.length, 64);
    assert.deepEqual(result.counts, { error: 1, warning: 0, info: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator reports full totals when structured diagnostics are capped", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    messages: Array.from({ length: 205 }, (_, index) => ({
      type: "error",
      message: `Issue ${index + 1}`,
    })),
  });

  try {
    const validatorModule = await import("../dist/w3c-validator.js");
    assert.equal(typeof validatorModule.validateHtmlContentDetailed, "function");
    const result = await validatorModule.validateHtmlContentDetailed("<!doctype html><title>Test</title>");
    assert.equal(result.messages.length, 200);
    assert.equal(result.total, 205);
    assert.equal(result.truncated, true);
    assert.deepEqual(result.counts, { error: 205, warning: 0, info: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("HTML validator preserves XHTML media type for Nu checker requests", async () => {
  const originalFetch = globalThis.fetch;
  let observedContentType;
  globalThis.fetch = async (_url, init) => {
    observedContentType = new Headers(init?.headers).get("content-type");
    return Response.json({ messages: [] });
  };

  try {
    const validatorModule = await import("../dist/w3c-validator.js");
    await validatorModule.validateHtmlContentDetailed(
      '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Example</title></head><body /></html>',
      "application/xhtml+xml",
    );
    assert.equal(observedContentType, "application/xhtml+xml; charset=utf-8");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("empty CSS validator responses fail instead of producing a clean result", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("  \n", { status: 200 });

  try {
    await assert.rejects(
      validateCssContent("body { color: black; }"),
      /CSS validation failed: W3C CSS validator returned an empty response/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("partial Jigsaw responses cannot certify CSS validation as clean", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json(
    { cssvalidation: { validity: true, errors: [], warnings: [] } },
    { status: 206 },
  );
  try {
    await assert.rejects(
      validateCssContent("body { color: black; }"),
      /CSS validation failed: W3C CSS validator returned HTTP status 206/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("missing CSS validator envelope fails instead of producing a clean result", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({}), { status: 200 });

  try {
    await assert.rejects(
      validateCssContent("body { color: black; }"),
      /CSS validation failed: W3C CSS validator returned an invalid response shape/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator rejects an empty diagnostics object instead of reporting success", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ cssvalidation: {} });

  try {
    await assert.rejects(
      validateCssContent("body { color: black; }"),
      /CSS validation failed: W3C CSS validator returned an invalid response shape/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator rejects null diagnostic arrays instead of hiding indeterminate results", async () => {
  const originalFetch = globalThis.fetch;

  try {
    for (const field of ["errors", "warnings"]) {
      globalThis.fetch = async () => Response.json({
        cssvalidation: { validity: true, errors: [], warnings: [], [field]: null },
      });
      await assert.rejects(
        validateCssContent("body { color: black; }"),
        /CSS validation failed: W3C CSS validator returned an invalid response shape/,
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator refuses to report clean when the upstream validity verdict is missing or malformed", async () => {
  const originalFetch = globalThis.fetch;

  try {
    for (const validity of [undefined, "true", 0, null]) {
      globalThis.fetch = async () => Response.json({
        cssvalidation: { validity, errors: [], warnings: [] },
      });
      await assert.rejects(
        validateCssContent("body { color: black; }"),
        /CSS validation failed: W3C CSS validator returned an invalid response shape/,
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator preserves a genuine clean upstream verdict", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: { validity: true, errors: [], warnings: [] },
  });

  try {
    assert.deepEqual(await validateCssContent("body { color: black; }"), []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Jigsaw invalid status with no reported errors must not be scored clean", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: { validity: false, errors: [], warnings: [] },
  });

  try {
    await assert.rejects(
      validateCssContent("body { unknown-property: yes; }"),
      /CSS validation failed: W3C CSS validator reported invalid CSS without error diagnostics/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("CSS validator reports full totals when structured diagnostics are capped", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: {
      validity: false,
      errors: Array.from({ length: 205 }, (_, index) => ({
        line: index + 1,
        type: "property",
        message: `Issue ${index + 1}`,
        context: ".card",
      })),
    },
  });

  try {
    const validatorModule = await import("../dist/w3c-validator.js");
    assert.equal(typeof validatorModule.validateCssContentDetailed, "function");
    const result = await validatorModule.validateCssContentDetailed("body { color: black; }");
    assert.equal(result.messages.length, 200);
    assert.equal(result.total, 205);
    assert.equal(result.truncated, true);
    assert.deepEqual(result.counts, { error: 205, warning: 0, compatibilityLimitation: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator bounds diagnostic messages and source contexts without hiding counts", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: {
      validity: false,
      errors: [{ line: 2, type: "property", message: "E".repeat(10_000), context: "C".repeat(10_000) }],
      warnings: [{ line: 3, message: "W".repeat(10_000), context: "S".repeat(10_000) }],
    },
  });

  try {
    const { validateCssContentDetailed } = await import("../dist/w3c-validator.js");
    const result = await validateCssContentDetailed("body { color: invalid; }");
    assert.equal(result.messages.length, 2);
    for (const diagnostic of result.messages) {
      assert.equal(diagnostic.message.length, 1_000);
      assert.equal(diagnostic.message.endsWith("..."), true);
      assert.equal(diagnostic.context.length, 500);
      assert.equal(diagnostic.context.endsWith("..."), true);
    }
    assert.deepEqual(result.counts, { error: 1, warning: 1, compatibilityLimitation: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator requests and preserves Jigsaw warnings without reclassifying them as errors", async () => {
  const originalFetch = globalThis.fetch;
  let observedWarningLevel;
  globalThis.fetch = async (_url, init) => {
    observedWarningLevel = init?.body?.get?.("warning");
    return Response.json({
      cssvalidation: {
        validity: true,
        errors: [],
        warnings: [
          {
            line: 1,
            type: "no-generic-family",
            message: "You are encouraged to offer a generic family as a last alternative",
            context: "p",
          },
        ],
      },
    });
  };

  try {
    const validatorModule = await import("../dist/w3c-validator.js");
    const result = await validatorModule.validateCssContentDetailed("p { font-family: Arial; }");
    assert.equal(observedWarningLevel, "2");
    assert.deepEqual(result.messages, [
      {
        line: 1,
        type: "warning",
        message: "You are encouraged to offer a generic family as a last alternative",
        context: "p",
      },
    ]);
    assert.deepEqual(result.counts, { error: 0, warning: 1, compatibilityLimitation: 0 });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator supplies readable fallback text for blank upstream diagnostics", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: {
      validity: false,
      errors: [{ line: 3, type: "property", message: " \n\t " }],
      warnings: [{ line: 4, message: " \t " }],
    },
  });

  try {
    const messages = await validateCssContent("p { color: invalid; }");
    assert.deepEqual(messages.map(({ line, type, message }) => ({ line, type, message })), [
      { line: 3, type: "error", message: "Unknown CSS validation error" },
      { line: 4, type: "warning", message: "Unknown CSS validation warning" },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator normalizes untrusted diagnostic line numbers for errors and warnings", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    cssvalidation: {
      validity: false,
      errors: [
        { line: -7, message: "Negative" },
        { line: "9", message: "String" },
        { line: 2.5, message: "Fractional" },
        { line: Number.MAX_SAFE_INTEGER + 1, message: "Unsafe" },
        { line: 12, message: "Valid" },
      ],
      warnings: [
        { line: -1, message: "Negative warning" },
        { line: "4", message: "String warning" },
        { line: null, message: "Null warning" },
        { line: 5, message: "Valid warning" },
      ],
    },
  });

  try {
    const diagnostics = await validateCssContent("p { invalid: yes; }");
    assert.deepEqual(diagnostics.map(({ line }) => line), [0, 0, 0, 0, 12, 0, 0, 0, 5]);
    assert.equal(diagnostics.every(({ line }) => Number.isSafeInteger(line) && line >= 0), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("CSS validator marks Jigsaw's known @container parser gap without hiding the upstream diagnostic", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    JSON.stringify({
      cssvalidation: {
        validity: false,
        errors: [
          {
            line: 1,
            type: "at-rule",
            message: "Unrecognized at-rule “@container”",
            context: "",
          },
          {
            line: 2,
            type: "property",
            message: "Property frobnicate doesn't exist",
            context: ".card",
          },
        ],
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

  try {
    const messages = await validateCssContent("@container card (inline-size > 30em) { .card { frobnicate: 1; } }");
    assert.deepEqual(messages, [
      {
        line: 1,
        type: "error",
        message: "Unrecognized at-rule “@container”",
        context: undefined,
        compatibility: "known-validator-limitation",
      },
      {
        line: 2,
        type: "error",
        message: "Property frobnicate doesn't exist",
        context: ".card",
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
