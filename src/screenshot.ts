// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT
import {
  Browser as ManagedBrowser,
  computeExecutablePath,
  detectBrowserPlatform,
  install as installBrowser,
  type BrowserPlatform,
  type InstallOptions,
} from "@puppeteer/browsers";
import puppeteer, { type Browser as PuppeteerBrowser } from "puppeteer-core";
import * as path from "path";
import * as fs from "fs/promises";
import * as os from "node:os";
import { randomUUID } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertPublicHttpUrl, getErrorMessage, resolveLocalFileWithinWorkspaceRoot } from "./network.js";
import { startScreenshotTransportProxy } from "./screenshot-proxy.js";
import {
  compareScreenshotWithBaseline,
  resolveVisualReferenceDirectory,
  type VisualDiffResult,
} from "./visual-diff.js";

export interface ViewportConfig {
  name: string;
  width: number;
  height: number;
}

export interface ScreenshotResult {
  viewportName: string;
  width: number;
  height: number;
  outputPath: string;
  incompleteAssetCount?: number;
  visualDiff?: VisualDiffResult;
}

/** Carries paths already written when a later viewport cannot be captured. */
export class PartialScreenshotCaptureError extends Error {
  readonly screenshots: ScreenshotResult[];

  constructor(cause: unknown, screenshots: ScreenshotResult[]) {
    super(getErrorMessage(cause), { cause });
    this.name = "PartialScreenshotCaptureError";
    this.screenshots = [...screenshots];
  }
}

const DEFAULT_VIEWPORTS: ViewportConfig[] = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 375, height: 812 }
];

const MAX_VIEWPORTS = 10;
const MIN_VIEWPORT_DIMENSION = 100;
const MAX_VIEWPORT_DIMENSION = 7_680;
const MAX_TOTAL_VIEWPORT_PIXELS = 64_000_000;
const SAFE_VIEWPORT_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;
const NAVIGATION_TIMEOUT_MS = 30_000;

export const SCREENSHOT_HEADLESS_MODE = "shell" as const;
export const SCREENSHOT_BROWSER_BUILD_ID = "157.0.8103.78";

type BrowserInstaller = (options: InstallOptions & { unpack?: true }) => Promise<{ executablePath: string }>;

export interface ScreenshotBrowserRuntime {
  launch(proxyServer: string): Promise<PuppeteerBrowser>;
}

export async function resolveScreenshotBrowserExecutable(options: {
  cacheDir?: string;
  platform?: BrowserPlatform;
  installer?: BrowserInstaller;
} = {}): Promise<string> {
  const platform = options.platform ?? detectBrowserPlatform();
  if (!platform) {
    throw new Error("Screenshot capture is not supported on this operating system");
  }

  const cacheDir = options.cacheDir
    ?? process.env.PUPPETEER_CACHE_DIR
    ?? path.join(os.homedir(), ".cache", "puppeteer");
  const browser = ManagedBrowser.CHROMEHEADLESSSHELL;
  const executablePath = computeExecutablePath({
    browser,
    buildId: SCREENSHOT_BROWSER_BUILD_ID,
    cacheDir,
    platform,
  });

  try {
    await fs.access(executablePath);
    return executablePath;
  } catch {
    // First screenshot use installs only the verified headless shell, not full Chrome.
  }

  try {
    const installed = await (options.installer ?? installBrowser)({
      browser,
      buildId: SCREENSHOT_BROWSER_BUILD_ID,
      cacheDir,
      platform,
    });
    return installed.executablePath;
  } catch (cause: unknown) {
    throw new Error(
      `Screenshot browser setup failed: ${getErrorMessage(cause)}`,
      { cause },
    );
  }
}

export function explainScreenshotBrowserLaunchFailure(
  cause: unknown,
  platform: NodeJS.Platform = process.platform,
): Error {
  const message = getErrorMessage(cause);
  if (platform !== "linux" || !/No usable sandbox!/i.test(message)) {
    return cause instanceof Error ? cause : new Error(message);
  }

  return new Error(
    "Chromium could not start with its sandbox enabled on this Linux host. "
      + "Host user-namespace restrictions (such as Ubuntu AppArmor) may block it. "
      + "Ask your system administrator for an executable-specific, sandbox-preserving policy; "
      + "keep the Chromium sandbox enabled and do not use --no-sandbox. "
      + "See https://pptr.dev/troubleshooting. Original error: " + message,
    { cause },
  );
}

let screenshotBrowserExecutablePromise: Promise<string> | undefined;

// Also reused by bounded local-only browser diagnostics. Callers are required
// to configure an explicit deny-all proxy and intercept all document requests.
export const defaultScreenshotBrowserRuntime: ScreenshotBrowserRuntime = {
  async launch(proxyServer: string): Promise<PuppeteerBrowser> {
    screenshotBrowserExecutablePromise ??= resolveScreenshotBrowserExecutable();
    let executablePath: string;
    try {
      executablePath = await screenshotBrowserExecutablePromise;
    } catch (cause) {
      screenshotBrowserExecutablePromise = undefined;
      throw cause;
    }
    try {
      return await puppeteer.launch({
        executablePath,
        headless: SCREENSHOT_HEADLESS_MODE,
        args: [
          `--proxy-server=${proxyServer}`,
          "--proxy-bypass-list=<-loopback>",
        ],
      });
    } catch (cause: unknown) {
      throw explainScreenshotBrowserLaunchFailure(cause);
    }
  },
};

interface InterceptedRequest {
  url(): string;
  isInterceptResolutionHandled(): boolean;
  continue(): Promise<unknown>;
  abort(errorCode?: string): Promise<unknown>;
}

function validateViewports(viewports: ViewportConfig[]): ViewportConfig[] {
  if (viewports.length === 0 || viewports.length > MAX_VIEWPORTS) {
    throw new Error(`Between 1 and ${MAX_VIEWPORTS} viewports are required`);
  }

  const outputNames = new Set<string>();
  let totalPixels = 0;
  return viewports.map((viewport, index) => {
    if (!viewport || typeof viewport !== "object") {
      throw new Error(`Viewport #${index + 1} must be an object`);
    }
    if (typeof viewport.name !== "string" || !SAFE_VIEWPORT_NAME.test(viewport.name)) {
      throw new Error(
        `Viewport #${index + 1} name must match ${SAFE_VIEWPORT_NAME.source}`,
      );
    }
    for (const [label, value] of [["width", viewport.width], ["height", viewport.height]] as const) {
      if (
        !Number.isSafeInteger(value)
        || value < MIN_VIEWPORT_DIMENSION
        || value > MAX_VIEWPORT_DIMENSION
      ) {
        throw new Error(
          `Viewport #${index + 1} ${label} must be an integer between ${MIN_VIEWPORT_DIMENSION} and ${MAX_VIEWPORT_DIMENSION}`,
        );
      }
    }

    totalPixels += viewport.width * viewport.height;
    if (totalPixels > MAX_TOTAL_VIEWPORT_PIXELS) {
      throw new Error(
        `Screenshot viewports exceed aggregate viewport pixel budget of ${MAX_TOTAL_VIEWPORT_PIXELS.toLocaleString("en-US")} CSS pixels`,
      );
    }

    const outputName = `${viewport.name}_${viewport.width}x${viewport.height}.png`.toLowerCase();
    if (outputNames.has(outputName)) {
      throw new Error(`Duplicate viewport output filename: ${outputName}`);
    }
    outputNames.add(outputName);
    return { name: viewport.name, width: viewport.width, height: viewport.height };
  });
}

function resolveContainedOutputPath(outputDirectory: string, fileName: string): string {
  const outputPath = path.resolve(outputDirectory, fileName);
  const relativePath = path.relative(outputDirectory, outputPath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    throw new Error("Screenshot output path escapes the requested output directory");
  }
  return outputPath;
}

async function writeScreenshotOutput(
  page: Awaited<ReturnType<PuppeteerBrowser["newPage"]>>,
  outputPath: string,
  scopedOutput: boolean,
): Promise<void> {
  if (!scopedOutput) {
    await page.screenshot({ path: outputPath, fullPage: false });
    return;
  }

  // Keep the exclusive file handle open while writing screenshot bytes. Passing
  // its path to the browser would allow a swapped symlink to redirect the write.
  const temporaryPath = path.join(path.dirname(outputPath), `.${path.basename(outputPath)}.${randomUUID()}.tmp`);
  const reservation = await fs.open(temporaryPath, "wx", 0o600);
  try {
    try {
      const png = await page.screenshot({ type: "png", fullPage: false });
      await reservation.writeFile(png);
      const written = await reservation.stat();
      const entry = await fs.lstat(temporaryPath);
      if (!written.isFile() || written.nlink !== 1 || written.size === 0
        || !entry.isFile() || entry.nlink !== 1) {
        throw new Error("Screenshot temporary output is not a non-empty unique regular file");
      }
    } finally {
      await reservation.close();
    }
    await fs.rename(temporaryPath, outputPath);
  } finally {
    await fs.rm(temporaryPath, { force: true });
  }
}

function isPathWithinDirectory(directory: string, filePath: string): boolean {
  const relativePath = path.relative(directory, filePath);
  // Only an actual parent segment escapes the boundary; names such as
  // "..assets" are legal descendants and must not be rejected.
  return relativePath !== ".."
    && !relativePath.startsWith(`..${path.sep}`)
    && !path.isAbsolute(relativePath);
}

async function prepareScreenshotOutputDirectory(outputDirectory: string): Promise<string> {
  const resolvedDirectory = path.resolve(outputDirectory);
  const configuredRoot = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT;
  if (configuredRoot === undefined) {
    await fs.mkdir(resolvedDirectory, { recursive: true });
    return resolvedDirectory;
  }

  if (!path.isAbsolute(configuredRoot)) {
    throw new Error("MCP_WEB_VALIDATOR_WORKSPACE_ROOT must be an absolute directory path");
  }
  const root = await fs.realpath(configuredRoot);
  if (!(await fs.stat(root)).isDirectory()) {
    throw new Error("MCP_WEB_VALIDATOR_WORKSPACE_ROOT must refer to a directory");
  }

  // Resolve the nearest existing ancestor before mkdir, so a symlinked parent
  // cannot redirect newly created screenshot directories outside the scope.
  let ancestor = resolvedDirectory;
  let canonicalAncestor: string;
  for (;;) {
    try {
      canonicalAncestor = await fs.realpath(ancestor);
      break;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw error;
      ancestor = parent;
    }
  }
  const plannedDirectory = path.resolve(canonicalAncestor, path.relative(ancestor, resolvedDirectory));
  if (!isPathWithinDirectory(root, plannedDirectory)) {
    throw new Error("Screenshot output directory is outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT");
  }
  await fs.mkdir(resolvedDirectory, { recursive: true });
  const canonicalDirectory = await fs.realpath(resolvedDirectory);
  if (!isPathWithinDirectory(root, canonicalDirectory)) {
    throw new Error("Screenshot output directory is outside MCP_WEB_VALIDATOR_WORKSPACE_ROOT");
  }
  return canonicalDirectory;
}

async function assertLocalScreenshotRequestAllowed(requestUrl: URL, localDirectory: string): Promise<void> {
  if (requestUrl.hostname) {
    throw new Error("Blocked local file request with a host name");
  }

  let resolvedPath: string;
  try {
    resolvedPath = await fs.realpath(fileURLToPath(requestUrl));
  } catch (error: unknown) {
    throw new Error(`Blocked local file request: ${getErrorMessage(error)}`);
  }

  if (!isPathWithinDirectory(localDirectory, resolvedPath)) {
    throw new Error("Blocked local file request outside the selected file directory");
  }
}

async function assertScreenshotRequestAllowed(requestUrl: string, localDirectory?: string): Promise<void> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(requestUrl);
  } catch {
    throw new Error("Blocked invalid page request URL");
  }

  if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
    await assertPublicHttpUrl(parsedUrl);
    return;
  }

  if (parsedUrl.protocol === "data:" || parsedUrl.protocol === "blob:") {
    return;
  }

  if (parsedUrl.protocol === "file:" && localDirectory) {
    await assertLocalScreenshotRequestAllowed(parsedUrl, localDirectory);
    return;
  }

  throw new Error(`Blocked unsupported page request protocol ${parsedUrl.protocol}`);
}

async function resolveScreenshotRequest(
  request: InterceptedRequest,
  localDirectory: string | undefined,
  onBlocked: (message: string) => void,
): Promise<void> {
  if (request.isInterceptResolutionHandled()) {
    return;
  }

  try {
    await assertScreenshotRequestAllowed(request.url(), localDirectory);
    if (request.isInterceptResolutionHandled()) {
      return;
    }
    await request.continue();
  } catch (error: unknown) {
    onBlocked(getErrorMessage(error));
    if (request.isInterceptResolutionHandled()) {
      return;
    }
    await request.abort("blockedbyclient");
  }
}

/**
 * Captures screenshots of a local HTML file or remote URL at different viewport sizes.
 * @param targetPath Local file path or HTTP(S) URL
 * @param outputDirectory Absolute path to save screenshots
 * @param customViewports Optional custom viewport settings
 */
export async function captureScreenshots(
  targetPath: string,
  outputDirectory: string,
  customViewports?: ViewportConfig[],
  browserRuntime: ScreenshotBrowserRuntime = defaultScreenshotBrowserRuntime,
  baselineDirectory?: string,
): Promise<ScreenshotResult[]> {
  if (typeof targetPath !== "string" || targetPath.trim() === "") {
    throw new Error("targetPath must be a non-empty string");
  }
  if (typeof outputDirectory !== "string" || outputDirectory.trim() === "") {
    throw new Error("outputDirectory must be a non-empty string");
  }

  const viewports = validateViewports(customViewports ?? DEFAULT_VIEWPORTS);
  // Resolve target to file:// URL if it is a local file path
  let targetUrl: string;
  let localDirectory: string | undefined;
  if (/^https?:\/\//i.test(targetPath)) {
    targetUrl = (await assertPublicHttpUrl(targetPath)).href;
  } else {
    const absolutePath = await resolveLocalFileWithinWorkspaceRoot(targetPath);
    const resolvedPath = await fs.realpath(absolutePath);
    const stats = await fs.stat(resolvedPath);
    if (!stats.isFile()) {
      throw new Error(`Screenshot target is not a regular file: ${resolvedPath}`);
    }
    localDirectory = path.dirname(resolvedPath);
    targetUrl = pathToFileURL(resolvedPath).href;
  }

  const scopedOutput = process.env.MCP_WEB_VALIDATOR_WORKSPACE_ROOT !== undefined;
  const resolvedOutputDirectory = await prepareScreenshotOutputDirectory(outputDirectory);
  const baseline = baselineDirectory === undefined
    ? undefined
    : await resolveVisualReferenceDirectory(baselineDirectory, resolvedOutputDirectory);

  const results: ScreenshotResult[] = [];
  let blockedRequestMessage: string | undefined;
  const transportProxy = await startScreenshotTransportProxy((message) => {
    blockedRequestMessage ??= message;
  });
  let browser: PuppeteerBrowser | undefined;
  let captureFailed = false;

  try {
    browser = await browserRuntime.launch(transportProxy.url);
    const page = await browser.newPage();
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);

    const incompleteAssetUrls = new Set<string>();
    const pendingAssetUrls = new Map<string, number>();
    // Request objects survive viewport changes; late completion events must
    // not consume a newer viewport's pending request for the same URL.
    const requestViewportGeneration = new WeakMap<object, number>();
    const pendingVisualRequests = new WeakSet<object>();
    let viewportGeneration = 0;
    const visualAsset = (kind: string): boolean => ["image", "stylesheet", "font", "script"].includes(kind);
    const isVisualRequest = (request: { resourceType?: () => string }): boolean =>
      typeof request.resourceType === "function" && visualAsset(request.resourceType());
    const belongsToCurrentViewport = (request: object): boolean => {
      const generation = requestViewportGeneration.get(request);
      return generation === undefined || generation === viewportGeneration;
    };
    const finishVisualRequest = (request: { url(): string }): void => {
      if (requestViewportGeneration.get(request) !== viewportGeneration
        || !pendingVisualRequests.has(request)) return;
      pendingVisualRequests.delete(request);
      const url = request.url();
      const count = pendingAssetUrls.get(url) ?? 0;
      if (count <= 1) pendingAssetUrls.delete(url);
      else pendingAssetUrls.set(url, count - 1);
    };
    page.on("requestfailed", (request) => {
      if (isVisualRequest(request) && belongsToCurrentViewport(request)) {
        finishVisualRequest(request);
        incompleteAssetUrls.add(request.url());
      }
    });
    page.on("requestfinished", (request) => {
      if (isVisualRequest(request)) finishVisualRequest(request);
    });
    page.on("response", (response) => {
      const request = response.request();
      if (isVisualRequest(request) && belongsToCurrentViewport(request) && response.status() >= 400) {
        incompleteAssetUrls.add(request.url());
      }
    });

    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (isVisualRequest(request)) {
        const url = request.url();
        requestViewportGeneration.set(request, viewportGeneration);
        pendingVisualRequests.add(request);
        pendingAssetUrls.set(url, (pendingAssetUrls.get(url) ?? 0) + 1);
      }
      void resolveScreenshotRequest(request, localDirectory, (message) => {
        blockedRequestMessage ??= message;
      }).catch(() => {
        // Puppeteer will surface navigation failures; avoid an unhandled listener rejection.
      });
    });

    for (const vp of viewports) {
      viewportGeneration += 1;
      blockedRequestMessage = undefined;
      incompleteAssetUrls.clear();
      pendingAssetUrls.clear();
      await page.setViewport({
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1
      });

      // Load URL (wait until network is idle or DOM loaded)
      try {
        const navigationResponse = await page.goto(targetUrl, {
          waitUntil: "domcontentloaded",
          timeout: NAVIGATION_TIMEOUT_MS,
        });
        if (navigationResponse) {
          const status = navigationResponse.status();
          // 204/205 contain no document; 206 may contain only part of one.
          // Neither can produce a trustworthy full-page screenshot.
          if (status === 204 || status === 205 || status === 206 || status >= 400) {
            throw new Error(`HTTP ${status} from main document`);
          }
        }
      } catch (error: unknown) {
        if (blockedRequestMessage) {
          throw new Error(`Screenshot navigation blocked: ${blockedRequestMessage}`);
        }
        throw new Error(`Screenshot navigation failed: ${getErrorMessage(error)}`);
      }

      // Short wait for any animations or layout adjustments to settle
      await new Promise((resolve) => setTimeout(resolve, 500));

      const fileName = `${vp.name}_${vp.width}x${vp.height}.png`;
      const outputPath = resolveContainedOutputPath(resolvedOutputDirectory, fileName);

      await writeScreenshotOutput(page, outputPath, scopedOutput);

      results.push({
        viewportName: vp.name,
        width: vp.width,
        height: vp.height,
        outputPath,
        ...((incompleteAssetUrls.size + pendingAssetUrls.size) > 0
          ? { incompleteAssetCount: new Set([...incompleteAssetUrls, ...pendingAssetUrls.keys()]).size }
          : {}),
      });
    }
  } catch (error) {
    captureFailed = true;
    if (results.length > 0) throw new PartialScreenshotCaptureError(error, results);
    throw error;
  } finally {
    let cleanupFailed = false;
    let cleanupError: unknown;
    try {
      if (browser) await browser.close();
    } catch (error) {
      cleanupFailed = true;
      cleanupError = error;
    }
    try {
      await transportProxy.close();
    } catch (error) {
      if (!cleanupFailed) {
        cleanupFailed = true;
        cleanupError = error;
      }
    }
    // Cleanup must not obscure the original capture failure.
    if (!captureFailed && cleanupFailed) throw cleanupError;
  }

  if (baseline === undefined) return results;
  // Keep the PNG decode budget to one viewport at a time on low-RAM hosts.
  const compared: ScreenshotResult[] = [];
  for (const capture of results) {
    compared.push({
      ...capture,
      visualDiff: await compareScreenshotWithBaseline(capture, baseline),
    });
  }
  return compared;
}
