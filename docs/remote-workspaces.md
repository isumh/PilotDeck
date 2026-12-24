# Remote Linux workspaces

Create Project uses one source-location menu for **This computer**, saved SSH hosts and **Add remote host**. An SSH project binds a connection profile to one canonical Linux directory. The shared folder picker provides column navigation, breadcrumbs, search, hidden entries, refresh and folder creation. Remote directory identities are normalized absolute paths (the filesystem root is `/`); links to an already displayed directory collapse the column chain to that directory. Remote entries include files; selecting a file shows a read-only text or raster-image preview, while confirmation always chooses a directory. Failed navigation retains the last valid path/listing together and disables confirmation until navigation succeeds. Recent folders and favorites are scoped to the user and remote connection. Existing local projects and transcripts retain their identities; local display names are stored in project metadata without renaming directories.

Folder-picker previews never execute HTML or SVG. Text is limited to 128 KiB and supported raster images to 2 MiB; files larger than 10 MiB and unsupported binary files show metadata only. The picker works before project registration through the authenticated connection's filesystem RPC.

## Requirements and deployment

Remote targets: Linux x64 or ARM64 with SSH access, a writable home directory, `/bin/sh` and standard utilities (`uname`, `cat`, `mkdir`, `chmod`, `mv`, `sha256sum`, `cut`). Git and application-specific tools must already be available when used. The Worker itself needs neither Node.js, Python, tmux nor a package manager on the server.

Authentication uses system OpenSSH, including configured aliases, identities, agents, ports and jump hosts. This version uses batch authentication: establish first-use host trust and unlock encrypted keys through the user's existing SSH/agent workflow before connecting. EastYunDesk does not disable host-key verification or store passwords/private-key contents. The optional identity field accepts absolute paths on the executing desktop platform, including Windows paths. Desktop's dedicated native private-key picker starts in `.ssh`, permits extensionless files and returns only a path; it never creates an upload or reads key contents. Browser clients can enter a path on the host running EastYunDesk.

Windows Desktop puts the installed Windows OpenSSH client ahead of bundled Git's SSH on its runtime PATH, so SSH profiles and the Windows `ssh-agent` service use the same client implementation. Install the Windows OpenSSH Client optional feature when using that service. The bundled Git/Git Bash commands remain available.

Saved hosts expose Edit and Delete in the location menu. Projects reference immutable connection IDs. Renaming a host updates the independent `project @ host` label without changing project names, paths, transcripts or transports; local projects identify the executing computer by its hostname. Transport edits are for repairing access to the same server, not moving a project to a different server/account. The edit endpoint verifies the candidate SSH connection and all registered project directories before replacing the profile. An explicit SSH-account change with referenced projects is rejected. Current owners retain their connection; the Gateway refreshes affected sessions on a subsequent turn after current turns and finite background writers finish. Obsolete transports are retired when their last owner and pending RPC release them; display-name changes reuse the current transport. SSH failures never select local execution.

Deleting a connection with registered projects returns `409 CONNECTION_IN_USE` and the project names/paths. Removing a project releases its local remote registration; deleting an unreferenced connection removes only the profile, never remote files. Connection edits, deletion and project registration serialize per connection in the Web service. There is no tombstone, automatic project migration or reassignment.

Desktop releases include verified static binaries for both Linux architectures. `SshConnection` verifies the local manifest and the uploaded checksum before atomically installing the Worker under `~/.eastyundesk-server`. Installation, runtime state and logs have distinct directories:

```text
~/.eastyundesk-server/
  bin/<sha256>/eastyundesk-worker
  run/<first-20-hash-characters>/worker.sock
  run/<first-20-hash-characters>/worker.lock
  logs/<first-20-hash-characters>/worker.log
```

Short runtime directory names keep Unix socket paths within platform limits. Runtime directories are private to the SSH user and logs are created with mode `0600`. The internal launcher accepts `eastyundesk-worker connect|serve <absolute-server-directory> <sha256>`; it does not search or migrate older layouts. Each binary generation has its own runtime directory. No system service or privileged installation is required. Local configuration, connection profiles and transcripts remain under the desktop's `EASTYUN_HOME`; they are separate from the remote server installation.

The release builder enforces a 25 MiB executable and 10 MiB gzip size ceiling. Run these commands before a manual desktop build:

```sh
pnpm build:remote-worker x64
pnpm build:remote-worker arm64
node scripts/build-remote-worker.mjs --verify
```

Both builds use Docker; use native hosts or configure cross-architecture container execution. `EASTYUNDESK_WORKER_DIR` overrides the asset directory for development. CI's reusable `remote-worker.yml` builds both targets and supplies them to desktop packaging. Generated binaries/manifests remain build artifacts; Cargo source, lockfile and dependency license assembly are maintained in the repository.

## Boundaries and protocol

```mermaid
flowchart LR
    UI[Desktop UI and local Gateway] --> Control[OpenSSH control stream]
    UI --> Data[OpenSSH file stream]
    Control --> Proxy[Worker connect proxies]
    Data --> Proxy
    Proxy --> Socket[Private Unix socket]
    Socket --> Worker[Linux Worker]
    Worker --> Files[Remote files and Git]
    Worker --> PTY[Persistent PTYs and processes]
```

The local Gateway owns model calls, permission decisions, plugin configuration, transcript/history storage and checkpoint backup objects. File tools, shell/task/terminal tools, Git, file browsing/editing/uploads and the desktop terminal panel execute against the remote provider. Office previews explicitly download a bounded file into a temporary local preview cache; they do not interpret a server path as a local file. Chat attachments are uploaded into the remote project's `.tmp/chat-attachments` directory.

Built-in tools declare an execution location (`workspace`, `local`, `service`). Binding a remote project replaces supported workspace implementations. Unsupported filesystem/shell tools and `execute_code` are unavailable. Installed MCP services, browser/computer tools, skills and hooks remain on the desktop or their configured service. Command hooks receive the local metadata directory as cwd; remote project hooks/plugins are not auto-installed. Remote `EASTYUNDESK.md`, `.eastyundesk/EASTYUNDESK.md`, `.eastyundesk/rules/*.md` and `EASTYUNDESK.local.md` supply project instructions.

Each context preparation makes one conditional `fs.instructions` request on the control stream. The Worker checks the fixed paths and up to 100 sorted Markdown rules without scanning the project tree. It fingerprints paths and file metadata. If the session already has that version, including an empty result, the Worker returns only the version. Changed snapshots include up to 128,000 UTF-16 code units of text. The check runs again after reconnects and external edits.

A two-second deadline bounds the remote check. On failure the model keeps desktop instructions and the remote location, receives a warning and gets no unverified cached rules. The next preparation retries. User cancellation still stops preparation. Gateway dispatch timing includes `instructionMs`.

The first connection handles commands, process control and watch requests. File reads, uploads, directory listings, searches and checkpoint snapshots share a second OpenSSH stream. On project selection or session start the Gateway begins opening this stream in the background once the control handshake succeeds. Commands can run immediately. File operations join any pending handshake and check that both streams use the same Worker epoch before dispatch. If preconnection has failed, the first file operation opens a fresh stream. Connection probes and watches alone leave the file stream unopened. Worker sessions disable implicit SSH forwards. Explicit loopback forwards use their own transport. A request deadline retires the stalled stream and the next caller reconnects. A watch timeout during another operation drops only the watch request so the operation can finish. A failed control stream also retires its file stream. The client never automatically resubmits a command, keystroke or edit.

Protocol 1 uses newline-delimited JSON. `hello` returns an epoch, platform and capabilities. Subsequent requests carry an ID and epoch. The server rejects obsolete generations. Mutation IDs are deduplicated; the most recent 4,096 results are retained and up to 262,144 identity hashes prevent replay after result eviction. `operation.status` queries a retained result. Unknown/expired results require reconciliation, never blind command/input replay. Reaching the identity limit fails closed until a new idle generation starts.

If a command loses its start acknowledgement, the Gateway keeps its writer lease and sends `process.reconcileSpawn` with the original operation ID and owner. The Worker serializes this lookup with process starts. The lookup returns the existing process ID or prevents a late start from using the missing ID. A failed lookup leaves the lease pending. An incomplete post-command observation invalidates restore continuity.

Stop interrupts the current turn's wait for a shared handshake, remote reads, checkpoint recovery and command startup. For a missing start receipt, the Gateway sends `process.reconcileSpawn` with `stop: true`. The Worker stops the matching owner and operation in the same request, even when replies are delayed. A failed close is retried after reconnection. The conversation can end before the Worker confirms exit. The writer lease stays in place until reconciliation succeeds. Stopping a wait for an existing background task leaves that task running.

File edits and attachment transfers check cancellation before dispatching each mutation. An already dispatched write may still complete. The Gateway waits for its outcome and the chat shows a pending stop while the turn drains.

File writes require the version hash returned by the prior read, or `null` for create-only publication. Reads/scans use directory capabilities; symlink escapes fail. Text tools require a current read before replacement, including paged reads; every edit checks the complete remote file's version. Reads reuse the local text/document renderer through a temporary cache that is removed after each call. Large text and UTF-16 character pages retain remote continuation paths. Explicitly registered local transcript/recovery files and the current session's local tool results remain readable/searchable; this never enables general local filesystem fallback or local writes. Symbolic-link writes are rejected. This protects against stale snapshots and cooperating concurrent operations; it is not a filesystem transaction against arbitrary external programs racing an overwrite. Git mutations currently require opening the repository root as the project. Git status fingerprints stream file hashes on the Worker without the preview size limit, hash symlink targets without following them, and identify submodules by HEAD and dirty status.

The remote folder picker reads up to 500 directory entries per page. **Load more entries** extends the listing. Filtering applies to the loaded pages. Refresh after external changes to restart pagination. Use the address bar to enter a known path directly. A saved remote location opens without first listing the home directory. Recursive project indexing, searches and archive downloads keep their own limits.

## Lifetimes and limits

The project header waits for a Worker response before showing **Connected**. A reply more than three seconds past the requested watch interval shows **Slow response**. If monitoring exceeds its budget or is unavailable, the server checks the project root with `fs.stat`. A successful check shows **Connected** with **Auto-refresh paused**. While paused, the server checks the root every 15 seconds without starting another scan. Reopen the project to retry monitoring. A new Worker generation also retries. Connection failures and unavailable roots trigger reconnection with bounded backoff. The indicator does not measure server CPU load or the health of a separate Gateway process. The desktop terminal retries interrupted observations with bounded backoff, keeping its process ID and output cursors. Terminal input is never queued or replayed after an ambiguous failure. A missing process or restarted Worker ends that terminal explicitly; the user can open a new one.

Processes belong to a project/session owner. A terminal ID identifies the same process across calls, turns and SSH reconnections. The shell's cwd, environment and subprocesses live on the server. A model observation deadline does not terminate the process. stdout/stderr readers keep buffering without invoking the model; the desktop terminal uses bounded long