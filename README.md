# gogit — local Git GUI for commit history, diffs and staging

**Git in your terminal. Clarity in your browser.**

Run `gogit` in a Git worktree to explore the commit graph, trace a file across renames, review a patch and commit staged changes. A single Go executable serves the browser UI on loopback and calls your installed Git. Local browsing works offline. Push and pull use your existing Git remotes and authentication.

![gogit demo showing the Git commit graph, file history, staging a Go source file and creating a fixup commit by hash](docs/gogit.gif)

[Quick start](#quick-start) · [File history](#find-a-change) · [Commit modes](#stage-and-commit) · [Push and pull](#push-and-pull) · [Development](#development) · [Agent guide](#coding-agents)

## Quick start

Build from this checkout with Go 1.24+, Node.js 22.12+, pnpm 12, Make and a recent Git supporting `--no-lazy-fetch`. The build pulls locked dependencies on first use.

```sh
make build
export PATH="$PWD/bin:$PATH"
cd /path/to/your/worktree
gogit
```

The default browser opens automatically. Leave the process running and press Ctrl+C to end the session. For a persistent installation, use `make install` with your Go binary directory on PATH.

| Command | Use |
| --- | --- |
| `gogit ~/projects/app` | Open a different worktree |
| `gogit --readonly` | Serve the viewer with write endpoints disabled |
| `gogit --port 8080 --no-open` | Print a private session link on a fixed loopback port |
| `gogit doctor` | Check Git and worktree discovery |
| `gogit version` | Print the installed version |

**Keep the session URL private.** Anyone with local access and the session credential can read repository data and, in a writable session, submit Git operations. Use `--readonly` for unfamiliar repositories. See [Security](docs/SECURITY.md).

## Find a change

- **Commit graph** shows native topological history, local and remote branches, tags and HEAD. Search branches in the header to filter ancestry. Selecting a branch leaves your checkout unchanged.
- **Click a hash** to copy the full object ID. Click elsewhere in a row to inspect the commit. The inspector shows first-parent changes for merges.
- **Compare revisions** by selecting a base commit and Cmd/Ctrl-clicking a second commit. The inspector lists net file changes from first to last selection. Right-click a row for **Compare with HEAD**.
- **File history** searches tracked paths. You can also open it from a diff. Toggle between Git’s rename detection and exact-path history across refs. Git infers renames by similarity. Copies, merges, shallow clones and rewritten history can affect results.
- **Blame** shows each line of a committed file with its author and source commit. Hover over the short hash for the original subject.

Search results and file histories omit graph edges because intermediate parents may be absent. Drag a panel divider or focus it and use the arrow keys to resize. Double-click the divider or press Enter to restore its default size. In narrow windows, use the sidebar button to open navigation.

## Stage and commit

1. Open **Working tree**. A file with staged and unstaged edits appears in both groups. Select each entry to review its own patch.
2. Choose **Enable Git writes** only if you trust the repository’s hooks, filters and signing tools.
3. Use **+** to stage a file or **−** to unstage it. Bulk actions ask for confirmation. Review everything in **Staged**, including changes added by other tools.
4. Choose a mode and submit.

| Mode | Result |
| --- | --- |
| Simple | Commit the index with a subject and optional body. |
| Amend | Edit the latest message, optionally include staged changes and confirm replacing HEAD. A backup ref retains the old commit. |
| Fixup | Paste a full or unambiguous abbreviated hash from the current history. Git creates a separate `fixup!` commit. Folding it into the target requires a later autosquash rebase. |

Amending published history affects collaborators. Backup refs under `refs/gogit/backups/` preserve committed snapshots only. Staging can replace edits held exclusively in the index. Avoid concurrent Git writes during operations.

## Push and pull

Choose **Push** or **Pull** in the header. Check the remote and branch direction before confirming. Both operations use the checked-out branch, even if you filtered the graph to another branch.

- **Push** publishes one branch without forcing. A first push sets the upstream when none is configured.
- **Pull** fetches the selected branch and only advances the local branch by fast-forward. If the histories diverge, reconcile them in Git before retrying.

Use a trusted repository with a configured remote. Terminal prompts are disabled. Set up your SSH agent or credential helper before syncing. If a command times out, check local and remote state before retrying.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Cmd/Ctrl + K | Command palette |
| Cmd/Ctrl + F | Search commit messages |
| Cmd/Ctrl + R | Refresh repository |
| ↑ / ↓ | Select the previous or next row |
| Shift-click | Select a range |
| Escape | Clear focused search or close a dialog |

## TODO

- [ ] Add a JARVIS-inspired theme.
- [ ] Add tools to review and resolve Git conflicts.

## Development

```sh
make dev REPO=/path/to/worktree
make build test lint
go test -bench=. -benchmem ./internal/graph ./internal/repository
cd web
BROWSER_CHANNEL=chrome pnpm exec playwright test
```

Development uses Vite on 127.0.0.1:5173. Production embeds React, Monaco, [Inter](web/public/licenses/Inter.txt) and [JetBrains Mono](web/public/licenses/JetBrainsMono.txt). Only Git and the executable are needed after building. Set `GOGIT_DEMO` to an existing output directory when running Playwright to capture the demo frames.

## Coding agents

Read [AGENTS.md](AGENTS.md) before editing. Use [ROADMAP.md](ROADMAP.md) to distinguish shipped features from planned work.

| Task | Start here |
| --- | --- |
| CLI, flags and startup | [internal/cli](internal/cli), [cmd/gogit](cmd/gogit) |
| Git reads, staging and commits | [Git engine](docs/GIT_ENGINE.md), [internal/git](internal/git) |
| HTTP routes and authentication | [Architecture](docs/ARCHITECTURE.md), [internal/server](internal/server) |
| Graph lanes and rendering | [internal/graph](internal/graph), [Graph.tsx](web/src/Graph.tsx) |
| Browser workflows | [web/src](web/src), [Playwright test](web/history.spec.mjs) |

Build frontend assets with `make web` before running Go tooling on a fresh checkout. Keep integration writes inside disposable repositories. Never log session links, credentials or raw hook output.
