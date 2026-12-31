# Security model

Use --readonly to omit write endpoints. In the default session, the trust prompt is a UI guard. Possession of the authenticated session grants write access. No endpoint accepts shell commands, remote URLs, editor paths or arbitrary filesystem paths. No Git configuration is written. Only use a current, patched Git executable and trusted development tools.

The server listens on 127.0.0.1. It checks the exact Host including port, validates Origin when supplied and rejects cross-site requests. No CORS permissions are granted. Each launch generates a random 256-bit bearer credential. The browser takes it from the URL fragment, removes the fragment and keeps the credential in sessionStorage. All API calls including SSE require the authorization header. Cross-origin forms cannot supply this header. Production CSP restricts executable assets to the same origin, blocks framing and disallows plugins.

Treat private links, terminal output and the browser session as sensitive. A local process with access to launch arguments, a browser extension or an account compromise may reveal the credential. Repository content can itself contain secrets. The viewer displays that content without redaction. Stop the process to revoke the session.

Git reads run via argument arrays with paging, lazy fetching, protocols, terminal prompts, optional locks, hooks, fsmonitor and automatic signature verification disabled. Diffs disable external drivers and text conversion. Status and working diffs mask configured clean and process filters. Filtered files such as Git LFS objects may consequently look modified. Untracked previews require a status-listed regular file inside the worktree. Git diagnostics are not forwarded to the browser. React renders untrusted strings as text and Monaco link handling is disabled.

There is no OS sandbox around Git. Treat development mode as trusted local development only. Its Vite server serves source files and allows hot reload.  Backup refs alone cannot preserve uncommitted work.

## Write boundary

POST requests require a matching Origin and JSON body in addition to the bearer token. The server limits requests to 128 KiB, rejects unknown fields and serializes writes per process. It rejects conflicting index entries and common ongoing Git operations. Staging accepts status-listed paths and uses literal pathspecs. Bulk changes and changes to partially staged files require confirmation.

Each operation rechecks a digest of porcelain status, HEAD, index object IDs and size/mtime for worktree changes. This detects common stale UI states. It cannot lock out another process between the check and Git execution, or detect every change with preserved timestamps. Native Git performs its own locking.

Writes intentionally preserve configured hooks, filters and signing. These can execute arbitrary local code. Git terminal prompts are disabled and commands time out after 90 seconds. A timeout or hook error can leave side effects. Inspect Git state before retrying. Terminal-only signing and interactive hooks may need to be run outside gogit.

### Remote access

Push and pull require explicit confirmation and a configured remote name. The API does not accept a URL, refspec or force flag. The preview version includes the effective URL, branch targeting and local status. Remote URLs and raw transport errors stay out of responses. Only one effective destination per operation is supported. A preview is local and cannot detect a change on the remote. Git enforces ordinary push and fast-forward pull rules when connecting.

Only sync trusted repositories. Native Git can run remote helpers, SSH commands, hooks and credential helpers. A failed pull may already have updated remote-tracking refs. A timed-out push may already have reached the server.
