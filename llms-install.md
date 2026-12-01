# Web Validator by DigestSEO: installation instructions

Use this file with the repository README to install the local stdio MCP server.

## Requirements

- Node.js 22.12.0 or newer
- npm
- No Web Validator API keys or environment variables are required for ordinary local operation. Optional live CrUX queries require an existing local key; optional local Nu checking, workspace confinement and browser/cache configuration have separate settings.

## Install and build

From the repository root, run:

```bash
npm ci
npm run build
```

The compiled server entry point is `dist/index.js`.

## Cline MCP configuration

Add a stdio server entry using the absolute path to the cloned repository:

```json
{
  "mcpServers": {
    "mcp-web-validator": {
      "command": "node",
      "args": ["<repository-root>/dist/index.js"]
    }
  }
}
```

Replace `<repository-root>` with the actual checkout path. On Windows, use the
absolute path with escaped backslashes or forward slashes in JSON.

## Cursor Marketplace plugin

This repository includes the Cursor plugin manifest at
`.cursor-plugin/plugin.json` and its MCP configuration at `mcp.json`. After
marketplace approval, install the plugin from Cursor's Marketplace. For local
plugin testing, place a checkout at:

```text
%USERPROFILE%\.cursor\plugins\local\mcp-web-validator
```

Then restart Cursor or reload its window. The plugin starts the published
package with `npx -y mcp-web-validator`; no API keys or environment variables
are required.

## OpenAI Codex

Codex CLI can add the published local stdio package directly:

```bash
codex mcp add mcp-web-validator -- npx -y mcp-web-validator
```

For the separate hosted Streamable HTTP surface, use:

```bash
codex mcp add mcp-web-validator-hosted --url https://web-validator-mcp.digestseo.com/mcp
```

Verify configured servers with:

```bash
codex mcp list
```

Use the local package when Codex needs workspace-file validation or responsive
screenshot capture. Use the hosted surface when a remote-only MCP connection is
preferred; it cannot access local files or create screenshots. Neither setup
requires a Web Validator API key.

## Gemini CLI

Gemini CLI can add the published stdio package directly:

```bash
gemini mcp add mcp-web-validator npx -y mcp-web-validator
```

This uses the same `npx -y mcp-web-validator` command as the other local
clients and requires no Web Validator API keys or environment variables.

## GitHub Copilot CLI

GitHub Copilot CLI can add the published stdio package directly:

```bash
copilot mcp add mcp-web-validator -- npx -y mcp-web-validator
```

For repository-local use, Copilot CLI also discovers `.mcp.json` while
walking up to the repository root. This repository already ships a compatible
root `.mcp.json` that runs `npx -y mcp-web-validator`.

## Verify

Run the repository checks before enabling the server:

```bash
npm run check
```

The local server exposes, among others, these tools over stdio:

- `html.local` and `html.url` for HTML validation, with explicit local Nu checking available when configured
- `css.local` for W3C CSS validation or optional offline Stylelint checking
- `seo.metadata` for local SEO and accessibility-signal checks
- `links.broken` for bounded public-link checks
- `schema.markup` for JSON-LD syntax checks
- `report.validation` for a combined local report
- `screenshot.capture` for responsive screenshots

The local tools may read selected files, contact W3C validators or eligible
public URLs, and write screenshot PNGs when explicitly called. Use only inputs
the user is authorized to inspect. The repository also documents a separate
hosted HTTP app; that hosted app is not required for these local stdio setups.

For the complete source catalog, runtime differences, a safe first offline call
and troubleshooting, consult the [handbook](docs/handbook/README.md).
