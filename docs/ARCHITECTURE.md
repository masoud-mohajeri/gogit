# Architecture

One process serves one worktree. Cobra selects the directory and browser behavior. The repository package discovers the root, per-worktree Git directory and shared Git directory. The Git package only knows about native Git and typed data. The graph package consumes Git commits in topological order.

The server binds an ephemeral IPv4 loopback port by default. The production web package embeds Vite output. A separate dev build tag replaces the static handler with a Vite proxy for hot reload. SIGINT and SIGTERM cancel the server context and pending Git reads.

## Read API

Read routes are authenticated GET requests under /api/v1. JSON uses the field names in web/src/api.ts. Handler errors carry an error string.

| Route | Result |
| --- | --- |
| repository | Worktree name, current branch and HEAD object ID |
| refs | Local branches, remote tracking refs and tags |
| graph | Rows and next cursor. Optional tip, q, path, follow, or cursor |
| commits/{hash} | Full message and ordered changed files |
| diff?hash=…&file=0 | Unified patch for a zero-based file index |
| status | Porcelain v2 change groups, HEAD, branch and version |
| files | Tracked paths in the index |
| work-diff | Staged or working patch for a status path, side and version |
| blame | Annotated lines for a commit hash and file path |
| events | SSE notifications with keepalives |

React uses TanStack Query for caching and cancellation. An authenticated fetch stream carries SSE so credentials stay out of query strings. fsnotify watches HEAD, loose refs, packed refs and shallow boundaries. Notifications are debounced and invalidate repository, graph and ref queries. Manual refresh remains available if notifications are missed. The working tree query polls every four seconds after opening the workspace. Reftable changes can require manual refresh.

TanStack Virtual positions an SVG and commit metadata together in each 34-pixel row. Zustand persists panel sizes per browser origin. A different port creates a new origin. Monaco and its worker are bundled locally and loaded on demand. A small Monarch tokenizer colors unified patch syntax and common source tokens. Full language services are outside this milestone.

The workspace uses container queries so table columns and inspector panes adapt to the available panel width. Below 761 pixels of viewport width the sidebar opens over the workspace. Splitters support pointer dragging, keyboard resizing and individual resets.

History requests the next cursor on scroll within 12 rows of the end. Rendering a short list or refreshing existing rows does not trigger pagination. Only the initial load and next-page requests show the history loading indicator.

## Write API

The repository response includes Readonly. Optional base on commit details and diff requests compares two full commit IDs. Write-enabled sessions register POST stage, unstage, stage-all, unstage-all and commit under /api/v1. All require Version from status. Single-file operations take Path. Commit takes Mode (simple, amend or fixup), Message or Target. Confirm is required for amend, bulk and partial-index replacements. A 409 response requires review before retrying. See SECURITY.md for the trust boundary.

### Remote synchronization

In writable sessions, GET /api/v1/sync accepts action (push or pull) and an optional configured remote name. It resolves a local preview without contacting the remote. POST /api/v1/push and POST /api/v1/pull take Remote, Confirm and the preview Version. The server rebuilds the preview under the shared mutation lock. The browser refreshes repository data on completion or failure.
