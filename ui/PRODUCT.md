# Product: systo Compare

- **User**: a developer with a Turborepo monorepo who wants to know whether switching task runs to systo is worth it.
- **Job**: pick a repo, choose a task, and see honestly how much faster (or slower) systo plans it than Turborepo, without building or changing anything.
- **Tone**: calm, precise, native. One clear next action per state, plain sentences, no debug output in the main flow.
- **Look**: Blood site language — #0a0a0a ground, hairlines instead of cards, radius ≤ 2, uppercase mono labels and red stamps, IBM Plex Mono body, Anton wordmark, tabular numbers, a 760 pt column in an 880×620 window; motion comes from `motion` and respects Reduce Motion.
- **States**: empty, repo chosen, Turbo missing, running, result (faster / slower / about the same), mismatch, error, and the no-runner flow (notice, missing dependencies, consent, measuring, measured result, failed build, save-config confirm). Raw output and consent for real runs live under Details/the consent panel only.
- **Constraints**: dry run only unless the user confirms a real run; never run a repo’s own turbo without opt-in; no fake drag-and-drop; no persisted test paths; product name comes from `APP_NAME`.
