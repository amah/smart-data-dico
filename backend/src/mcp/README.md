# Smart Data Dictionary MCP server

A [Model Context Protocol](https://modelcontextprotocol.io) server that exposes
the in-app data-dictionary operations (entity CRUD, listing, relationships,
stereotypes) so external clients — Claude Desktop, Cursor, Roo Code, Claude
Code, etc. — can call them directly against your project files.

The server reuses the same backend services as the running web app and the
in-app AI chat. It is a separate **transport** for the same operations, not
a duplicate code path.

## Tools

| Tool | Purpose |
| --- | --- |
| `listPackages` | List all packages in the project. |
| `listEntities` | List entities in a package (or list all packages if `packageName` is omitted). |
| `getEntityDetails` | Read the full schema for an entity — attributes, stereotype, status, UML structure, relationships. |
| `createEntity` | Create a new entity with attributes and optional UML structure (kind, supertypes, interfaces, literals, tagged values). Creates the package directory if missing. |
| `createRelationship` | Create a relationship between two existing entities, with multiplicities, role names and aggregation. Endpoints may live in the same package or in different packages (cross-package is first-class); the relationship is stored under the source's package by convention. |
| `listRoutes` | List every valid URL pattern in the smart-data-dico web app with descriptions and examples. Useful for deep-linking the user to a specific page. |
| `listStereotypes` | List the stereotypes of the project and its UML profiles, and their fields. |
| `listSystemElements` | List actors, use cases, components, artifacts and nodes, and how they are linked. |
| `createSystemElement`, `updateSystemElement`, `deleteSystemElement` | Edit them. They refer to elements by name. UML format only. |
| `listDocumentation`, `searchDocumentation`, `getDocumentation`, `getDocumentationForElement` | Find and read the project's business documentation. |
| `listDocumentationChunks`, `getDocumentationChunk`, `getDocumentationReviewCoverage` | Read long documents in parts, and see what was reviewed. |

The tools work on projects in either format. `createEntity` and `createRelationship` take the keys of the
earlier format (`kind`, `extends`, `cardinality` or `multiplicity`, `aggregation` on the end of the whole);
in a UML project the change is written as UML.

## Launch

The server isn't part of the npm package: run it from a checkout of the repository, after `npm install` in
`backend/`.

The server reads YAML files from the same directory the rest of the backend
uses, controlled by the `DATA_DIR` env var or the `--data-dir` CLI flag.

```bash
# from the backend folder, against a specific project
DATA_DIR=/path/to/your/project npm run mcp

# or via the bin script (resolves --data-dir like the main CLI)
node ../bin/dico-mcp.js --data-dir /path/to/your/project
```

The process speaks JSON-RPC on stdio — it stays attached to its parent and
exits when the client disconnects. All log output is redirected to stderr so
it does not corrupt the JSON-RPC framing on stdout.

## Register with Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json`
(macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows) and add:

```json
{
  "mcpServers": {
    "smart-data-dico": {
      "command": "node",
      "args": [
        "/absolute/path/to/smart-data-dico/bin/dico-mcp.js",
        "--data-dir",
        "/absolute/path/to/your/project"
      ]
    }
  }
}
```

## Register with Cursor

Add to `.cursor/mcp.json` in your project (or the global `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "smart-data-dico": {
      "command": "node",
      "args": [
        "/absolute/path/to/smart-data-dico/bin/dico-mcp.js",
        "--data-dir",
        "/absolute/path/to/your/project"
      ]
    }
  }
}
```

## Register with Roo Code

Add to `.roo/mcp.json`:

```json
{
  "mcpServers": {
    "smart-data-dico": {
      "command": "node",
      "args": [
        "/absolute/path/to/smart-data-dico/bin/dico-mcp.js",
        "--data-dir",
        "/absolute/path/to/your/project"
      ]
    }
  }
}
```

## Notes

- The MCP server does **not** start the HTTP backend; it talks to the same
  YAML files directly via the existing services. You can run the web UI and
  the MCP server side by side against the same project.
- Auto-commit (Git) honours the same `GIT_AUTO_COMMIT` env var as the web
  backend.
