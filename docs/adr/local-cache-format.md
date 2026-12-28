# Local cache entry format (T5)

Status: accepted, 2026-12-28. Behaviour checked against turbo 2.11.17 with
probes (store, restore, `--force`, `--cache=local:…`, `outputLogs` modes,
negated outputs, empty directories, symlinks).

## Decision

One directory per task hash, not a `tar.zst` file as Turborepo writes:

```
<cacheDir>/<hash>/
  manifest.json   {"version":1,"entries":[{"path","kind","target"}]}   (written last)
  log             the task's output, stdout and stderr lines in order, unprefixed
  f/<n>           the bytes of entry n when it is a file (permission bits kept)
```

- `kind` is `file`, `dir` (restored even when empty) or `symlink` (`target`
  is the link text; dangling links are kept). Paths are relative to the
  package directory and may start with `../` (outputs outside the package).
- An entry is built in `<cacheDir>/.tmp-<hash>-<n>-<ns>` (claimed by creating
  it) and moved into place with one `rename`. Readers see a complete entry or
  none. If another run stored the hash first, its entry is kept; `--force`
  (or an entry without a manifest) moves the old one aside and replaces it.
- A manifest of another `version` is a miss. A damaged entry fails the
  restore: the task runs instead and its result is stored again.

## Why not tar + zstd

- Blood 0.0.25's std has zstd but no tar; a directory needs neither.
- Files are copied with `copy_file` (streams, keeps permission bits, clones
  on APFS) instead of being read into memory to build an archive.
- The format is internal: hashes differ from Turborepo's anyway, so a turbo
  cache directory can't be shared. Plain directories stay the default;
  `--cache-compression=zstd` writes `version: 2` entries whose `f/<n>` files
  are zstd-compressed, with each item's permission bits and original size in
  the manifest. Version 1 entries remain readable.
- `cacheMaxSize` (B/KB/MB/GB/TB, 1024-based, or raw bytes; "0" or absent means
  no limit) prunes the least-recently-used entries after storing until the
  cache is under the limit. Restoring an entry rewrites its manifest to mark
  it recent; pruning holds `.prune.lock` so concurrent runs serialize.

## Behaviour matched (turbo 2.11.17)

- Hit: outputs restored over what is there (other files are left alone),
  negated outputs and the directory a `!dir/**` names are not restored, the log
  replayed on stdout with the task prefix, the script not run.
- Lines: `cache miss, executing <hash>`, `cache bypass, force executing <hash>`
  (`--force`, `cache: false`, no local read), `cache hit, replaying logs
  <hash>`, `cache hit, suppressing logs <hash>` (`hash-only`, `new-only`);
  `errors-only` shows a task's output only when it fails, `none` shows nothing.
- Failed tasks are never stored; `cache: false` never reads or writes;
  `--force` writes; `--cache=local:r` reads only, `local:w` writes only,
  `local:` or no `local` part turns the local cache off. `--dry=json` predicts
  `HIT` only where a run would read the cache and an entry exists.
- Persistent tasks are cached like any other (turbo does).

Not done: Turborepo's `.turbo/turbo-<task>.log` file in the package,
`TURBO_FORCE`/`TURBO_CACHE` environment variables, remote cache.
