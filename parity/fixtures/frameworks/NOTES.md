Framework inference fixture. `stubs/next` and `stubs/vite` are empty packages
named `next` and `vite`, referenced with `file:` so the lockfile can be
generated offline (`pnpm install --lockfile-only --offline`); turbo infers a
framework from the declared dependency name. `alias-app` depends on the next
stub under another name, which turbo does not infer.
