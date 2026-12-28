# Sparse checkouts, non-git directories and submodules (T12)

Status: accepted, 2026-12-28. Behaviour checked against turbo 2.11.17 with
`--dry=json` and cache runs on a generated probe repository.

## Sparse checkouts: hash from the index, do not drop

A sparse checkout leaves tracked files out of the working tree. The git index
still lists them (with the `skip-worktree` bit) and holds their mode and object
id. systo lists them as inputs and hashes their index mode and object id, with a
separate hash domain marker so a sparse entry can never collide with the hash
of a working-tree file. An index-only content change (a pull updating an
excluded file) therefore changes the task hash: a miss, never a wrong hit.

Turborepo 2.11.17 does the opposite: its input listing drops files not on disk,
and its cache hash does not see an index-only update. Probe (generated repo,
`pkg/docs/d.md` excluded by `git sparse-checkout set --no-cone '/*' '!/pkg/docs/'`):

- turbo `--dry=json` listed only `package.json` and `src/a.ts`, not `docs/d.md`;
- after `git update-index --cacheinfo ... pkg/docs/d.md` changed that excluded
  file's blob, turbo reported `cache hit ... FULL TURBO`.

systo deliberately differs: `docs/d.md` is in the inputs, and the same probe
misses after the index update. A restored file is hashed from disk again,
which is a different value from the index hash and costs at most one miss.

Indexes systo cannot read safely are refused with an error and a fix, rather
than guessed: sparse indexes and split indexes must be disabled with
`git sparse-checkout reapply --no-sparse-index` or
`git update-index --no-split-index`. A repository format the git index reader
does not support is refused the same way.

## Non-git directories: walk only, with a warning

Outside a git repository there is no index to consult, so systo lists the files
on disk with its gitignore-aware walk. `.gitignore` files from the workspace
root down to the package apply (and the global excludes file); none above the
root do. The walk still fails on unreadable files and never silently skips
them. `systo run` prints one warning to stderr that the directory is not a git
repository and inputs are the files on disk not matched by `.gitignore`.
Turborepo 2.11.17 also runs in such a directory (probe: `--dry=json` works and
lists the package files), so refusing would break working setups.

## Submodules

For every initialised submodule under a package (its `.git` exists on disk),
systo reads the submodule's own index and adds its files as package-relative
paths (`vendor/...`), including files force-added despite the submodule's
ignore rules and sparse entries of the submodule (hashed from that index).
The submodule's own working tree stays the source for files on disk. An
uninitialised submodule has no `.git` and its directory is empty; it adds no
files. The gitlink entry itself is a directory on disk and is not hashed as a
file.

## Global ignore file

Like git and turbo 2.11.17, systo honours `core.excludesFile` from
`GIT_CONFIG_GLOBAL` when set, otherwise from `$XDG_CONFIG_HOME/git/config`
and `~/.gitconfig` (the later wins), falling back to
`$XDG_CONFIG_HOME/git/ignore` (or `~/.config/git/ignore`). Turbo probe: an
untracked `pkg/ignored.txt` matched by the configured global excludes file
was absent from turbo's inputs through both `~/.gitconfig` and
`GIT_CONFIG_GLOBAL`; systo matches. If the config contains `include` or a
form this reader cannot be sure of, systo falls back to no global ignore,
which only ever adds inputs (a miss, never a wrong hit).

## Deliberate differences from Turborepo

- **Sparse entries are hashed, not dropped.** Stricter, as shown above.
- **Unreadable index formats are an error** naming the workaround, not a
  fallback to the file listing that could drop sparse inputs.
- **Non-git runs warn on stderr**; turbo runs silently.
