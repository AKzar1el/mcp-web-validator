// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { detectBrowserPlatform } from "@puppeteer/browsers";
import { PUPPETEER_REVISIONS } from "puppeteer-core/internal/revisions.js";

import {
  captureScreenshots,
  resolveScreenshotBrowserExecutable,
  SCREENSHOT_BROWSER_BUILD_ID,
} from "../dist/screenshot.js";

async function assertProxyListenerClosed(proxyUrl) {
  assert.match(proxyUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
  await assert.rejects(fetch(proxyUrl), (error) => {
    assert.equal(error?.cause?.code, "ECONNREFUSED");
    return true;
  });
}

test("published runtime avoids Puppeteer's install-time browser downloader", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const puppeteerCoreVersion = packageJson.dependencies?.["puppeteer-core"];
  const browsersVersion = packageJson.dependencies?.["@puppeteer/browsers"];

  assert.equal(packageJson.dependencies?.puppeteer, undefined);
  assert.match(puppeteerCoreVersion, /^\d+\.\d+\.\d+$/);
  assert.match(browsersVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(packageJson.devDependencies?.puppeteer, puppeteerCoreVersion);
});

test("screenshot browser pin matches puppeteer-core's supported headless shell", () => {
  assert.equal(SCREENSHOT_BROWSER_BUILD_ID, PUPPETEER_REVISIONS["chrome-headless-shell"]);
});

test("opt-in workspace root confines local screenshot targets, including symlink escapes", async (t) => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-screenshot-file-root-"));
  t.after(() => fs.rm(scratch, { recursive: true, force: true }));
  const workspace = path.join(scratch, "workspace");
  await fs.mkdir(workspace);
  const allowed = path.join(workspace, "allowed.html");
  const outside = path.join(scratch, "outside.html");
  await fs.writeFile(allowed, "<title>Allowed</title>");
  await fs.writeFile(outside, "<title>Outside</title>");
  const output = path.join(workspace, "screenshots");
  const viewports = [{ name: "test", width: 375, height: 812 }];
  let launches = 0;
  const runtime = {
    async launch() {
      launches += 1;
      throw new Error("Reached browser launch");
    },
  };
  const previousRoot = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
  process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = workspace;
  try {
    await assert.rejects(captureScreenshots(outside, output, viewports, runtime),
      /outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT/);
    assert.equal(launches, 0);
    const escapedLink = path.join(workspace, "escaped.html");
    try {
      await fs.symlink(outside, escapedLink, "file");
      await assert.rejects(captureScreenshots(escapedLink, output, viewports, runtime),
        /outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT/);
      assert.equal(launches, 0);
    } catch (error) {
      if (!["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) throw error;
    }
    await assert.rejects(captureScreenshots(allowed, output, viewports, runtime),
      /Reached browser launch/);
    assert.equal(launches, 1);
  } finally {
    if (previousRoot === undefined) delete process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
    else process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = previousRoot;
  }
});

test("opt-in workspace root confines screenshot output directories before creating them", async (t) => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-screenshot-output-root-"));
  t.after(() => fs.rm(scratch, { recursive: true, force: true }));
  const workspace = path.join(scratch, "workspace");
  const outsideDir = path.join(scratch, "outside");
  await fs.mkdir(workspace);
  await fs.mkdir(outsideDir);
  const htmlFile = path.join(workspace, "page.html");
  await fs.writeFile(htmlFile, "<title>Safe</title>");
  const viewports = [{ name: "test", width: 375, height: 812 }];
  let launches = 0;
  const runtime = {
    async launch() {
      launches += 1;
      throw new Error("Reached browser launch");
    },
  };
  const previousRoot = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
  process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = workspace;
  try {
    const escapedOutput = path.join(scratch, "uncreated-outside");
    await assert.rejects(captureScreenshots(htmlFile, escapedOutput, viewports, runtime),
      /outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT/);
    await assert.rejects(fs.stat(escapedOutput), { code: "ENOENT" });
    assert.equal(launches, 0);

    const escapedLink = path.join(workspace, "escaped-output");
    try {
      await fs.symlink(outsideDir, escapedLink, process.platform === "win32" ? "junction" : "dir");
      await assert.rejects(captureScreenshots(htmlFile, escapedLink, viewports, runtime),
        /outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT/);
      assert.equal(launches, 0);
      const escapedNested = path.join(escapedLink, "new-child");
      await assert.rejects(captureScreenshots(htmlFile, escapedNested, viewports, runtime),
        /outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT/);
      await assert.rejects(fs.stat(path.join(outsideDir, "new-child")), { code: "ENOENT" });
      assert.equal(launches, 0);
    } catch (error) {
      if (!["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) throw error;
    }

    const nestedOutput = path.join(workspace, "new", "screenshots");
    await assert.rejects(captureScreenshots(htmlFile, nestedOutput, viewports, runtime),
      /Reached browser launch/);
    assert.ok((await fs.stat(nestedOutput)).isDirectory());
    assert.equal(launches, 1);

    delete process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
    await assert.rejects(captureScreenshots(htmlFile, escapedOutput, viewports, runtime),
      /Reached browser launch/);
    assert.ok((await fs.stat(escapedOutput)).isDirectory());
    assert.equal(launches, 2);
  } finally {
    if (previousRoot === undefined) delete process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
    else process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = previousRoot;
  }
});

test("opt-in workspace root replaces screenshot output links without overwriting their external targets", async (t) => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-screenshot-output-link-"));
  t.after(() => fs.rm(scratch, { recursive: true, force: true }));
  const workspace = path.join(scratch, "workspace");
  const outputDir = path.join(workspace, "screenshots");
  await fs.mkdir(outputDir, { recursive: true });
  const htmlFile = path.join(workspace, "page.html");
  await fs.writeFile(htmlFile, "<title>Safe</title>");
  const outsideFile = path.join(scratch, "outside.png");
  await fs.writeFile(outsideFile, "external sentinel");
  const outputFile = path.join(outputDir, "test_375x812.png");
  await fs.link(outsideFile, outputFile);

  const runtime = {
    async launch() {
      return {
        async newPage() {
          return {
            setDefaultNavigationTimeout() {},
            async setRequestInterception() {},
            on() {},
            async setViewport() {},
            async goto() { return { status: () => 200 }; },
            async screenshot(options) {
              assert.equal(options.path, undefined, "scoped screenshots must not pass a writable path to the browser");
              assert.equal(options.type, "png");
              return Buffer.from("new screenshot");
            },
          };
        },
        async close() {},
      };
    },
  };
  const previousRoot = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
  process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = workspace;
  try {
    const captures = await captureScreenshots(htmlFile, outputDir, [{ name: "test", width: 375, height: 812 }], runtime);
    // Windows may return the long path when the temp root used an 8.3 alias.
    assert.equal(await fs.realpath(captures[0].outputPath), await fs.realpath(outputFile));
    assert.equal(await fs.readFile(outsideFile, "utf8"), "external sentinel");
    const hardLinkReplacement = await fs.open(outputFile, "r");
    try {
      assert.equal((await hardLinkReplacement.stat()).nlink, 1);
      assert.equal(await hardLinkReplacement.readFile("utf8"), "new screenshot");
    } finally { await hardLinkReplacement.close(); }

    // Use a distinct fixture for the symlink scenario; do not check and reopen
    // a pathname that has deliberately been replaced by another file.
    const symlinkOutputDir = path.join(workspace, "symlink-screenshots");
    const symlinkOutputFile = path.join(symlinkOutputDir, "test_375x812.png");
    await fs.mkdir(symlinkOutputDir);
    try {
      await fs.symlink(outsideFile, symlinkOutputFile, "file");
      await captureScreenshots(htmlFile, symlinkOutputDir, [{ name: "test", width: 375, height: 812 }], runtime);
      assert.equal(await fs.readFile(outsideFile, "utf8"), "external sentinel");
      const symlinkReplacement = await fs.open(symlinkOutputFile, "r");
      try {
        assert.equal(await symlinkReplacement.readFile("utf8"), "new screenshot");
      } finally { await symlinkReplacement.close(); }
      assert.equal((await fs.lstat(symlinkOutputFile)).isSymbolicLink(), false);
      assert.deepEqual((await fs.readdir(symlinkOutputDir)).filter((name) => name.endsWith(".tmp")), []);
    } catch (error) {
      if (!["EPERM", "EACCES", "ENOSYS"].includes(error?.code)) throw error;
      t.diagnostic("File symlinks unavailable; hard-link overwrite regression still exercised");
    }
    assert.deepEqual((await fs.readdir(outputDir)).filter((name) => name.endsWith(".tmp")), []);
  } finally {
    if (previousRoot === undefined) delete process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
    else process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = previousRoot;
  }
});

test("scoped screenshot failures leave the existing PNG and no temporary output", async (t) => {
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-screenshot-failed-output-"));
  t.after(() => fs.rm(scratch, { recursive: true, force: true }));
  const workspace = path.join(scratch, "workspace");
  const outputDir = path.join(workspace, "screenshots");
  await fs.mkdir(outputDir, { recursive: true });
  const htmlFile = path.join(workspace, "page.html");
  await fs.writeFile(htmlFile, "<title>Fixture</title>");
  const outputFile = path.join(outputDir, "test_375x812.png");
  const previousRoot = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
  process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = workspace;
  try {
    for (const screenshot of [
      async () => { throw new Error("fixture screenshot failed"); },
      async () => Buffer.alloc(0),
    ]) {
      await fs.writeFile(outputFile, "prior screenshot");
      await assert.rejects(captureScreenshots(htmlFile, outputDir, [
        { name: "test", width: 375, height: 812 },
      ], {
        async launch() {
          return {
            async newPage() {
              return {
                setDefaultNavigationTimeout() {},
                async setRequestInterception() {},
                on() {},
                async setViewport() {},
                async goto() { return { status: () => 200 }; },
                screenshot,
              };
            },
            async close() {},
          };
        },
      }), /fixture screenshot failed|non-empty unique regular file/);
      assert.equal(await fs.readFile(outputFile, "utf8"), "prior screenshot");
      assert.deepEqual((await fs.readdir(outputDir)).filter((file) => file.endsWith(".tmp")), []);
    }
  } finally {
    if (previousRoot === undefined) delete process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
    else process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT = previousRoot;
  }
});

test("explicitly empty screenshot viewports fail instead of silently taking default captures", async () => {
  let browserLaunched = false;
  await assert.rejects(
    captureScreenshots("missing-screenshot-viewport-fixture.html", ".mcp-validator/screenshots", [], {
      async launch() {
        browserLaunched = true;
        throw new Error("Browser should not launch for invalid viewport selection");
      },
    }),
    /Between 1 and 10 viewports are required/,
  );
  assert.equal(browserLaunched, false);
});

test("screenshot capture rejects excessive aggregate viewport pixels before file or browser work", async () => {
  let browserLaunched = false;
  const runtime = {
    async launch() {
      browserLaunched = true;
      throw new Error("Browser must not launch during viewport validation");
    },
  };
  const oversized = Array.from({ length: 8 }, (_, index) => ({
    name: `huge-${index}`,
    width: 7680,
    height: 7680,
  }));
  await assert.rejects(
    captureScreenshots("missing-aggregate-viewport-fixture.html", ".mcp-validator/screenshots", oversized, runtime),
    /aggregate viewport pixel budget.*64,000,000/i,
  );
  assert.equal(browserLaunched, false);

  const atLimit = Array.from({ length: 8 }, (_, index) => ({
    name: `within-${index}`,
    width: 4000,
    height: 2000,
  }));
  await assert.rejects(
    captureScreenshots("missing-aggregate-viewport-fixture.html", ".mcp-validator/screenshots", atLimit, runtime),
    /ENOENT/,
  );
  assert.equal(browserLaunched, false);
});

test("first screenshot browser resolution can install the pinned headless shell lazily", async (t) => {
  const platform = detectBrowserPlatform();
  if (!platform) {
    t.skip("Current platform is unsupported by Puppeteer's browser manager");
    return;
  }

  const cacheDir = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-browser-cache-"));
  t.after(() => fs.rm(cacheDir, { recursive: true, force: true }));
  const fakeExecutable = path.join(cacheDir, "fake-headless-shell");
  let installCalls = 0;
  const resolved = await resolveScreenshotBrowserExecutable({
    cacheDir,
    platform,
    installer: async (options) => {
      installCalls += 1;
      assert.equal(options.buildId, SCREENSHOT_BROWSER_BUILD_ID);
      await fs.writeFile(fakeExecutable, "fixture");
      return { executablePath: fakeExecutable };
    },
  });

  assert.equal(resolved, fakeExecutable);
  assert.equal(installCalls, 1);
});

test("Linux screenshot sandbox errors give safe actionable diagnostics", async () => {
  const { explainScreenshotBrowserLaunchFailure } = await import("../dist/screenshot.js");
  const original = new Error("Failed to launch browser process! No usable sandbox!");
  const diagnostic = explainScreenshotBrowserLaunchFailure(original, "linux");
  assert.match(diagnostic.message, /AppArmor|user namespace/i);
  assert.match(diagnostic.message, /sandbox/i);
  assert.match(diagnostic.message, /do not disable|keep.*enabled/i);
  assert.equal(diagnostic.cause, original);
  const unrelated = new Error("Browser executable was not found");
  assert.equal(explainScreenshotBrowserLaunchFailure(unrelated, "linux"), unrelated);
  assert.equal(explainScreenshotBrowserLaunchFailure(original, "win32"), original);
});

test("screenshot cleanup preserves capture error and closes proxy when browser.close rejects", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-close-error-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const captureError = new Error("Fixture page initialization failed");
  let proxyUrl;

  await assert.rejects(
    captureScreenshots(targetPath, directory, [{ name: "test", width: 375, height: 812 }], {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() { throw captureError; },
          async close() { throw new Error("Fixture browser shutdown failed"); },
        };
      },
    }),
    (error) => error === captureError,
  );

  await assertProxyListenerClosed(proxyUrl);
});

test("screenshot cleanup reports browser close failure but still closes proxy after capture", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-close-success-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const closeError = new Error("Fixture browser shutdown failed");
  let proxyUrl;

  await assert.rejects(
    captureScreenshots(targetPath, directory, [{ name: "test", width: 375, height: 812 }], {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() {
            return {
              setDefaultNavigationTimeout() {},
              async setRequestInterception() {},
              on() {},
              async setViewport() {},
              async goto() {},
              async screenshot() {},
            };
          },
          async close() { throw closeError; },
        };
      },
    }),
    (error) => error === closeError,
  );

  await assertProxyListenerClosed(proxyUrl);
});

test("screenshot rejects incomplete and failed main-document HTTP statuses without creating captures", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-http-error-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");

  for (const status of [204, 205, 206, 404, 503]) {
    let proxyUrl;
    let screenshotCalls = 0;
    let closeCalls = 0;
    const runtime = {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() {
            return {
              setDefaultNavigationTimeout() {},
              async setRequestInterception() {},
              on() {},
              async setViewport() {},
              async goto() { return { status: () => status }; },
              async screenshot() { screenshotCalls += 1; },
            };
          },
          async close() { closeCalls += 1; },
        };
      },
    };

    await assert.rejects(
      captureScreenshots(targetPath, directory, [{ name: "test", width: 375, height: 812 }], runtime),
      new RegExp(`Screenshot navigation failed: HTTP ${status}`),
    );
    assert.equal(screenshotCalls, 0);
    assert.equal(closeCalls, 1);
    await assertProxyListenerClosed(proxyUrl);
  }
});

test("screenshot permits successful and non-HTTP document navigations", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-http-ok-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");

  for (const status of [200, null]) {
    let proxyUrl;
    let screenshotCalls = 0;
    const runtime = {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() {
            return {
              setDefaultNavigationTimeout() {},
              async setRequestInterception() {},
              on() {},
              async setViewport() {},
              async goto() { return status === null ? null : { status: () => status }; },
              async screenshot() { screenshotCalls += 1; },
            };
          },
          async close() {},
        };
      },
    };
    const captures = await captureScreenshots(targetPath, directory, [{ name: "test", width: 375, height: 812 }], runtime);
    assert.equal(captures.length, 1);
    assert.equal(screenshotCalls, 1);
    await assertProxyListenerClosed(proxyUrl);
  }
});

test("screenshot failure after a successful viewport preserves completed output paths", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-partial-screenshots-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  let navigationCount = 0;
  let proxyUrl;
  const viewports = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 375, height: 812 },
  ];
  await assert.rejects(
    captureScreenshots(targetPath, directory, viewports, {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() {
            return {
              setDefaultNavigationTimeout() {},
              async setRequestInterception() {},
              on() {},
              async setViewport() {},
              async goto() {
                if (++navigationCount === 2) throw new Error("fixture mobile navigation failed");
                return { status: () => 200 };
              },
              async screenshot({ path: outputPath }) { await fs.writeFile(outputPath, "fixture png"); },
            };
          },
          async close() {},
        };
      },
    }),
    (error) => {
      assert.match(error.message, /fixture mobile navigation failed/);
      assert.deepEqual(error.screenshots?.map(({ viewportName }) => viewportName), ["desktop"]);
      assert.equal(error.screenshots[0].outputPath, path.join(directory, "desktop_1440x900.png"));
      return true;
    },
  );
  assert.equal(await fs.readFile(path.join(directory, "desktop_1440x900.png"), "utf8"), "fixture png");
  await assert.rejects(fs.stat(path.join(directory, "mobile_375x812.png")), { code: "ENOENT" });
  await assertProxyListenerClosed(proxyUrl);
});

test("screenshot navigation diagnostics do not reuse blocked requests from an earlier viewport", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-viewport-diagnostic-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const handlers = new Map();
  let navigationCount = 0;
  let proxyUrl;

  await assert.rejects(
    captureScreenshots(targetPath, directory, [
      { name: "desktop", width: 1440, height: 900 },
      { name: "mobile", width: 375, height: 812 },
    ], {
      async launch(url) {
        proxyUrl = url;
        return {
          async newPage() {
            return {
              setDefaultNavigationTimeout() {},
              async setRequestInterception() {},
              on(name, handler) { handlers.set(name, handler); },
              async setViewport() {},
              async goto() {
                if (++navigationCount === 2) throw new Error("fixture mobile navigation timeout");
                await new Promise((resolve) => {
                  handlers.get("request")({
                    resourceType: () => "fetch",
                    url: () => "ftp://invalid.example/blocked-resource",
                    isInterceptResolutionHandled: () => false,
                    async continue() { throw new Error("Blocked protocol must not be allowed"); },
                    async abort() { resolve(); },
                  });
                });
                return { status: () => 200 };
              },
              async screenshot({ path: outputPath }) { await fs.writeFile(outputPath, "fixture png"); },
            };
          },
          async close() {},
        };
      },
    }),
    (error) => {
      assert.match(error.message, /Screenshot navigation failed: fixture mobile navigation timeout/);
      assert.doesNotMatch(error.message, /blocked.*ftp:/i);
      assert.deepEqual(error.screenshots?.map(({ viewportName }) => viewportName), ["desktop"]);
      return true;
    },
  );
  assert.equal(navigationCount, 2);
  await assertProxyListenerClosed(proxyUrl);
});

test("screenshot reports failed visual assets per viewport without leaking asset URLs", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-asset-coverage-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const handlers = new Map();
  let viewport = 0;
  const captures = await captureScreenshots(targetPath, directory, [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 375, height: 812 },
  ], {
    async launch() {
      return {
        async newPage() {
          return {
            setDefaultNavigationTimeout() {},
            async setRequestInterception() {},
            on(name, handler) { handlers.set(name, handler); },
            async setViewport() { viewport += 1; },
            async goto() {
              if (viewport === 1) {
                const image = { resourceType: () => "image", url: () => "https://example.com/private-image?token=secret" };
                handlers.get("requestfailed")(image);
                handlers.get("response")({ request: () => image, status: () => 404 });
                handlers.get("requestfailed")({ resourceType: () => "fetch", url: () => "https://example.com/optional-analytics" });
                handlers.get("request")({
                  resourceType: () => "font",
                  url: () => "data:font/woff;base64,Zml4dHVyZQ==",
                  isInterceptResolutionHandled: () => false,
                  async continue() {},
                  async abort() {},
                });
              }
              return { status: () => 200 };
            },
            async screenshot({ path: outputPath }) { await fs.writeFile(outputPath, "fixture png"); },
          };
        },
        async close() {},
      };
    },
  });
  assert.equal(captures[0].incompleteAssetCount, 2);
  assert.equal(captures[1].incompleteAssetCount, undefined);
  assert.doesNotMatch(JSON.stringify(captures), /token=secret|private-image/);
});

test("screenshot keeps duplicate in-flight visual assets pending until each request finishes", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-duplicate-assets-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const handlers = new Map();
  let viewportIndex = 0;
  const captures = await captureScreenshots(targetPath, directory, [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 375, height: 812 },
  ], {
    async launch() {
      return {
        async newPage() {
          return {
            setDefaultNavigationTimeout() {},
            async setRequestInterception() {},
            on(name, handler) { handlers.set(name, handler); },
            async setViewport() { viewportIndex += 1; },
            async goto() {
              const url = "data:image/png;base64,Zml4dHVyZQ==";
              const request = () => ({
                resourceType: () => "image",
                url: () => url,
                isInterceptResolutionHandled: () => true,
              });
              const first = request();
              const second = request();
              handlers.get("request")(first);
              handlers.get("request")(second);
              handlers.get("requestfinished")(first);
              if (viewportIndex === 2) handlers.get("requestfinished")(second);
              return { status: () => 200 };
            },
            async screenshot({ path: outputPath }) { await fs.writeFile(outputPath, "fixture png"); },
          };
        },
        async close() {},
      };
    },
  });
  assert.equal(captures[0].incompleteAssetCount, 1);
  assert.equal(captures[1].incompleteAssetCount, undefined);
});

test("late visual request events cannot change a later viewport's asset completeness", async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "mcp-web-validator-late-assets-"));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const targetPath = path.join(directory, "fixture.html");
  await fs.writeFile(targetPath, "<!doctype html><title>Fixture</title>");
  const handlers = new Map();
  const makeRequest = (url) => ({
    resourceType: () => "image",
    url: () => url,
    isInterceptResolutionHandled: () => true,
  });
  const priorFinished = makeRequest("data:image/png;base64,YQ==");
  const priorFailed = makeRequest("data:image/png;base64,Yg==");
  let viewportIndex = 0;

  const captures = await captureScreenshots(targetPath, directory, [
    { name: "desktop", width: 1440, height: 900 },
    { name: "tablet", width: 768, height: 1024 },
    { name: "mobile", width: 375, height: 812 },
  ], {
    async launch() {
      return {
        async newPage() {
          return {
            setDefaultNavigationTimeout() {},
            async setRequestInterception() {},
            on(name, handler) { handlers.set(name, handler); },
            async setViewport() { viewportIndex += 1; },
            async goto() {
              if (viewportIndex === 1) {
                handlers.get("request")(priorFinished);
                handlers.get("request")(priorFailed);
              } else if (viewportIndex === 2) {
                handlers.get("request")(makeRequest(priorFinished.url()));
                handlers.get("requestfinished")(priorFinished);
              } else {
                handlers.get("requestfailed")(priorFailed);
              }
              return { status: () => 200 };
            },
            async screenshot({ path: outputPath }) { await fs.writeFile(outputPath, "fixture png"); },
          };
        },
        async close() {},
      };
    },
  });

  assert.deepEqual(captures.map((capture) => capture.incompleteAssetCount), [2, 1, undefined]);
});
