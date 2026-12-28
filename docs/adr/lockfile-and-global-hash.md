# Lockfile and global hash (T8)

Status: accepted, 2026-12-28. Behaviour checked against turbo 2.11.17 with
`--dry=json` probes on the `basic` parity fixture.

## What goes into the global hash

Like Turborepo's `globalCacheInputs`:

- the files matched by `globalDependencies`: `!` patterns exclude, a pattern
  naming a directory covers its files, git-ignored and hidden files count,
  `node_modules` never does (systo also skips its own `.systo`);
- the root `package.json` `engines` (other fields such as `description` or
  `scripts` don't change the global hash);
- the root package's external dependency closure, and the files of the
  workspace packages the root depends on transitively via all dependency
  kinds (including peers), each prefixed with its package name. This is
  stricter than Turborepo 2.11.17, which folds these files by relative path
  and can miss shadowed edits (`docs/COMPATIBILITY.md`, parity `root-shadow`);
- yarn/bun: the hash of the whole lockfile; no lockfile: the root
  `package.json`, as Turborepo does.

The root `turbo.json` file is not hashed: each task hashes its resolved
definition, so an edit that leaves the definitions alone misses nothing.
`globalEnv` and the other env settings belong to the env work (T7).

## Per-package closure

- pnpm `lockfileVersion` 9, including pnpm 11+ files with two documents (the
  last one with `lockfileVersion` is the lockfile). Importer `dependencies`,
  `devDependencies`, `optionalDependencies`, then snapshot `dependencies` and
  `optionalDependencies`. Snapshot keys keep peer suffixes; alias versions are
  keys already; `link:` is a workspace package and not followed; `file:` and
  tarball dependencies are followed as their snapshots.
- npm `lockfileVersion` 2 and 3: Node's lookup (`<dir>/node_modules/<name>`
  upwards) over the `packages` map; `link: true` entries are not followed.
- yarn (v1, berry), bun, pnpm before `lockfileVersion` 9 and npm
  `lockfileVersion` 1: whole-file hash in the global hash. Any byte change,
  whitespace too, misses every task. Known difference from Turborepo. (Reading
  an old pnpm file with the v9 rules would drop transitive dependencies: a
  wrong hit.)

## Deliberate differences from Turborepo

- **Resolution is hashed.** systo hashes each package's id plus its resolution
  (integrity, tarball, ...). Turborepo hashes only key and version, so a
  changed integrity with the same version is a hit there and a miss here.
  Stricter, never a wrong hit.
- **An unparseable pnpm or npm lockfile is an error** naming the file and
  position. Turborepo silently falls back to hashing the lockfile and root
  `package.json` as global files.

## Open

- Per-package closures for pnpm v5/v6 lockfiles (`/name/version` keys) and
  for yarn and bun.
- The content of local `file:`/`link:` dependencies outside the workspace is
  hashed into the package hash (stricter than Turborepo; cap 128 MB).
