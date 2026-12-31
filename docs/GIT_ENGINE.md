# Git engine

Discovery uses rev-parse with absolute paths. symbolic-ref and rev-parse distinguish unborn and detached heads. for-each-ref provides branch and tag decorations including peeled annotated tags. Native Git resolves packed objects, shallow boundaries and linked worktrees.

History uses one topologically ordered git log per 200-row page with an extra row for continuation. Fields are NUL-delimited. Full SHA-1 and SHA-256 object IDs identify commits. Abbreviations are display-only.

Each occupied lane names a pending parent. A matching commit consumes its lane. First parents continue on the same lane where possible. Additional parents reuse pending lanes or reserve free ones. Converging paths retain the leftmost line. Empty columns are reusable. Continuation cursors retain lane state and offset, capped at 128 saved cursors. Refresh to restart if a cursor expires. Pages are separate Git reads and do not provide snapshot isolation across concurrent repository changes.

Changed files use git show with rename detection, first-parent merge handling and NUL-delimited name status. The API resolves a file index against that list and passes literal Git paths after the option terminator. Binary changes use Git's binary summary. Submodule pointers are displayed as changes to the gitlink. Open the submodule separately to browse its history.

## Bounds and measurements

Git reads have a 30-second deadline. Output limits are 8 MiB for refs, 4 MiB for a history page and 2 MiB for each detail or patch command. The viewer also limits patches to 10,000 lines and 12,000 characters per line. Graph requests reject extreme lane and parent counts above a combined 1,024.

On an Apple M5 Pro, the synthetic linear 100,000-row Go layout benchmark took about 3 ms and allocated 9.6 MB per pass. Discovery plus history of a one-commit fixture took about 15 ms. On a disposable 100,000-commit linear repository created with git fast-import, the first ten 200-row HTTP pages took 204–229 ms each. Measurements exclude browser rendering. Deep offsets repeat Git traversal, and the browser retains fetched pages while the query is active. Full-history scrolling, wide merges and memory usage still need profiling.

## File history and working tree

History passes a single literal path to native git log with --follow or --full-history. The tracked file picker uses ls-files. Comparison uses git diff between two validated commit IDs. Blame reads line-porcelain at a specified commit with text conversion disabled. The tracked path list is capped at 16 MiB and annotation output at 4 MiB.

Status parses NUL-delimited porcelain v2 records including original rename paths and separate index/worktree states. Status output is capped at 8 MiB. Dirty content inside nested submodules is excluded. Open the submodule directly to inspect its worktree. Non-UTF-8 paths and literal backslash paths have limited support. File changes are staged through add and unstaged through restore --staged, using rm --cached before the initial commit.

Commit messages travel via stdin. Amend saves HEAD using update-ref before commit --amend. The normal history view excludes private backup refs. Fixup resolves a hexadecimal target to a commit and checks ancestry before invoking commit --fixup. Git writes the target subject in the fixup title. Review the autosquash plan separately, particularly when multiple commits share a subject.

## Push and pull

The sync preview reads the checked-out branch from status and the upstream and push mappings from for-each-ref. The selector offers configured remotes. In the absence of a mapping it defaults to origin or the sole configured remote, using a same-name branch. Push sends an explicit branch refspec, disables automatic tag following and sets upstream on first publication. Pull requests fast-forward only, disabling rebase and autostash. Neither operation recursively syncs submodules.
