# Getting started: choose and verify your runtime

[Handbook index](README.md) · [Tool selection](tool-selection.md) · [Troubleshooting](troubleshooting.md)

The project is designed to provide bounded technical evidence. Start with one synthetic HTML document. Establish that the tool transport works and that you understand the privacy boundary before granting access to real workspace files or public websites.

## 1. Choose a surface

| Surface | Setup | Best first check | What it does not provide |
| --- | --- | --- | --- |
| Local npm server | Node.js and a stdio-capable MCP client | `seo.metadata` using supplied HTML | Hosted account storage or background monitoring |
| Hosted MCP | Streamable HTTP client at the public HTTPS endpoint | `validate_schema_markup` using supplied HTML | Local file access, screenshots, local history, authenticated crawling |
| VS Code extension | Supported editor and a qualified VSIX or source build | Review Active HTML on a scratch file | A full W3C validator, a crawl, or an MCP server |
| Optional SiteOne adapter | Local CLI, separately installed verified executable | Dry-run plan without `--execute` | Guaranteed sandboxed crawler transport or unattended site monitoring |

The base local package requires Node.js 22.12.0 or newer. The hosted source build declares Node.js 22.18.0 or newer. The optional local Lighthouse feature requires at least Node.js 22.19.0. Use the engine requirements of the exact checkout for development. The editor declares VS Code ^1.100.0. These are source requirements, not claims about marketplace distribution.

## 2. Install a known local version

For a reproducible installation, pin the npm package version in the client. A normal unversioned `npx -y mcp-web-validator` installation follows the published npm package and may use a cached release. For example, the last published release at the handbook's source checkpoint was 1.3.58:

```json
{
  "mcpServers": {
    "mcp-web-validator": {
      "command": "npx",
      "args": ["-y", "mcp-web-validator@1.3.58"]
    }
  }
}
```

This is an example of a common client configuration shape; use the actual format your client expects. The version pin is not a permanent security recommendation. Review the current release and security policy before selecting it. Some clients require an absolute executable path or an executable wrapper on Windows. Do not copy a second configuration into a different profile merely because the first one is not visible: first identify which profile and executable your MCP client actually uses.

To develop against source rather than a released npm artifact:

```sh
git clone https://github.com/AKzar1el/mcp-web-validator.git
cd mcp-web-validator
npm ci
npm run build
npm run check:manifests
```

Configure the client with `command: "node"` and the absolute path to the checkout's `dist/index.js` as its sole argument. On Windows, forward slashes in JSON avoid accidental backslash escapes. Keep the published and source configurations clearly named if you intentionally test both. For daily use, configure one canonical source so a tool result is not ambiguously associated with two versions.

The command `npm start` starts a stdio process that waits for JSON-RPC on standard input. A quiet terminal is expected; it is not a web server waiting to accept HTTP. Do not add application logging to stdout.

## 3. Make the first call fully offline

Open your client's tool interface, or use a client that can display MCP tool schemas. Confirm that `tools/list` contains `seo.metadata`. Pass the following arguments to that tool:

```json
{
  "htmlContent": "<!doctype html><html lang=\"en\"><head><title>Fixture page</title><meta name=\"description\" content=\"A local example.\"></head><body><main><h1>Fixture</h1></main></body></html>"
}
```

This is deliberately synthetic. The tool analyzes supplied HTML without a network request. Inspect the returned structured findings and severity counts, including any advice about missing metadata. Do not insist on a particular score or exact warning count: rules can evolve across versions. A result containing warnings is still a successful transport and tool invocation. A tool-level error or absent required result is not.

For a second offline check, call `schema.markup` with `{"htmlContent":"<script type=\"application/ld+json\">{\"@context\":\"https://schema.org\",\"@type\":\"WebSite\"}</script>"}`. JSON parsing is not a schema-vocabulary or rich-result validation. The separate `schema.supported` tool reviews selected structural profiles.

## 4. Connect to the hosted runtime

Use the endpoint documented in the [README](../../README.md):

```text
https://web-validator-mcp.digestseo.com/mcp
```

Choose the client's Streamable HTTP transport. Do not enter the URL as the command of a stdio subprocess. The hosted interface uses different names. Its corresponding JSON-LD parsing tool accepts the field `html`, not `htmlContent`:

```json
{
  "html": "<script type=\"application/ld+json\">{\"@context\":\"https://schema.org\",\"@type\":\"WebSite\"}</script>"
}
```

Use `validate_schema_markup` for this first call. Its analysis makes no further external validation request. The input nevertheless travels to the hosted service, so never use confidential markup in a hosted connectivity test.

A maintainer with the repository checkout can run the explicit live read-only canary `npm run smoke:hosted`. It performs initialization, catalog discovery and one synthetic JSON-LD check. This contacts the real service but neither crawls a target website nor stores local audit history. If the deployment differs from source, report the mismatch rather than silently using a similarly named tool.

## 5. Restrict local file access before using it

Create a dedicated directory containing only authorized fixture files and disposable output. Set `MCP_WEB_VALIDATOR_WORKSPACE_ROOT` to that directory's absolute path in the environment of the local MCP process. This confines selected file paths and screenshot outputs. It does not redefine the process working directory and is not an operating-system sandbox.

For example, after creating `C:/work/validator-fixtures` and writing a synthetic `page.html` there, the local HTML validation call can select that file by absolute path. Its default checker contacts the remote W3C service. If a local Nu runtime or loopback service has been configured, explicitly choose `checker: "local"` to avoid remote submission of that HTML. Otherwise, stick to offline markup analysis when no outbound validation is authorized. See [data handling](security-and-data-handling.md).

The screenshot capability may install the pinned headless browser at first use. Select an explicit output directory within the authorized workspace, and never reuse a valuable baseline directory as a fresh output destination. Browser launch failures or an incomplete capture are not successful comparisons.

## 6. Record the runtime before comparing results

For any reproducible issue or release review, record the client, transport, executable or endpoint, actual package/server version, source commit if applicable, and sanitized input mode. Keep an exact offline fixture where possible. Record whether external validation, browser execution, file writes, or live requests were authorized. This small record is more useful than a screenshot of a generic "tool failed" message.

Next: [choose the appropriate diagnostic](tool-selection.md) or run a [repeatable audit playbook](audit-playbooks.md).
