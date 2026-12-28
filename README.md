# clot

**A Turborepo-compatible monorepo task runner, written in [Blood](https://github.com/anomalyco/blood).**

> [!WARNING]
> Work in progress. Nothing here is usable yet.

clot runs `build`, `test`, `lint` and your other package scripts across a
JavaScript/TypeScript monorepo in dependency order, in parallel, and replays
results from a cache when nothing relevant changed. It reads your existing
`turbo.json`, so trying it means swapping one command:

```sh
clot build            # same as: clot run build
clot run lint test --filter=web...
```

A clot stops the bleeding: clot stops your monorepo from bleeding minutes on
work it already did.

## Install

Not released yet. Once it is: `npm install -D clot-run` (command: `clot`) or
`install.sh`; see [docs/installing.md](docs/installing.md). Maintainers:
[docs/releasing.md](docs/releasing.md).

## Status

Design: [docs/superpowers/specs/2026-12-28-clot-design.md](docs/superpowers/specs/2026-12-28-clot-design.md)

## License

MIT
