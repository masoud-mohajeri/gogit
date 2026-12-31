# gogit implementation plan

1. Foundation — scaffold CLI, discover worktrees, serve embedded React over authenticated loopback, open browser, support live development.
2. History — page topological Git history through a Go lane allocator, decorate refs, virtualize rows, inspect commits and patches, refresh on repository changes. Verify against disposable real repositories.
3. Working tree — safe status, staging by file/hunk/line, commit and amend.
4. Mutations — serialized operation manager, stale-state checks, backup refs, confirmations, branches, tags, remotes and stash.
5. Native editors — authenticated IPC, linear interactive rebase with dnd-kit, validation and restart recovery. Merge preservation separately.
6. Conflicts and recovery — three-way editing, reflog, restore and operation history.
7. Distribution — accessibility, large-history profiling, platform CI, GoReleaser and Homebrew. Later add PTY support.

## Current status

Phases 1 and 2 delivered the initial history viewer. Verified embedded production build, API authentication, Git fixtures, graph layout, hot reload connection, Chrome navigation and responsive panels on macOS. Windows and Linux amd64 cross-compile. Native runtime tests there remain open.

The UI pass adds responsive navigation, compact inspector layouts, keyboard resizing and consistent control spacing. Chrome checks covered 390–1440 px widths, keyboard and pointer resizing, navigation, and pagination with 1 and 211 commits. Remaining history work includes unpushed indicators, wider graph navigation, bounded client page retention, deep-history profiling and additional accessibility checks. Phase 3 is in progress. No Git editor integration, release automation or package publishing yet. Choose an open-source license before public distribution.

## Phase 3 progress

Shipped working tree, staged and unstaged patches, untracked previews, file and bulk staging, simple commits, confirmed amend with backup, hash-targeted fixups, branch search, full hash copying, file history, blame and two-revision comparison.

Remaining Git workflows are grouped using the [IntelliJ IDEA Git integration guide](https://www.jetbrains.com/help/idea/using-git-integration.html). Full feature parity remains open.

| Area | Remaining work |
| --- | --- |
| Change review | Hunk and line staging, discard safeguards, side-by-side diff, folder comparison, changelists and shelving |
| Repository management | Clone, initialize, branch and tag writes, multiple roots, linked worktree management |
| Sync | Remote management, standalone fetch, upstream editing, force-with-lease and interactive terminal prompts |
| Integrate | Merge, cherry-pick, revert, reset, stash, interactive rebase, conflict resolution |
| Recovery | Reflog browser, backup restore and operation history |
| Hosted reviews | Optional GitHub pull request and GitLab merge request workflows, keeping the local client independent |

## Phase 4 progress

Toolbar push and fast-forward pull use a local preview, remote selector, confirmation and stale-state checks. Ordinary push supports setting an initial upstream. Force push and automatic divergence resolution are outside this increment.
