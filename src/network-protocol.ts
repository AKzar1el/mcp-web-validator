// Copyright (c) 2026 AKzar1el and Web Validator contributors
// SPDX-License-Identifier: MIT

export const INSECURE_HTTP_DISABLED = "Insecure HTTP transport is disabled by default. Configure MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP=1 only for intentional HTTP diagnostics.";

/** HTTPS is the default for external network traffic. Only an explicit operator setting enables HTTP. */
export function allowsPublicNetworkTransport(url: URL): boolean {
  return url.protocol === "https:" ||
    (url.protocol === "http:" && process.env.MCP_WEB_VALIDATOR_ALLOW_INSECURE_HTTP === "1");
}
