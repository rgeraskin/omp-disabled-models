# 0001. Temporary workaround syncs `enabledModels` from a `disabledModels` denylist

## Context

omp has an `enabledModels` setting, but no native model-level denylist. Issue #6191 tracks `disabledModels`. The earlier local setup used a hand-written Bun script plus an `eventHooks.sync-enabled-models` entry through `omp-event-hooks`, and changed `enabledModels` by reading and rewriting raw YAML. That worked, but the script had its own config lock, YAML block scanner and atomic write path, and lived outside a plugin repository.

The requested outcome is a reusable plugin with one configuration location in `~/.omp/agent/config.yml`, a README that marks the workaround as temporary until the issue is fixed, and an implementation that fits the existing personal omp plugin layout.

## Decision

- Ship a standalone omp extension under `omp-disabled-models`; no dependency on `omp-event-hooks` at runtime.
- Read `disabledModels` from the raw global settings layer on `session_start` and run the sync in the background.
- Fetch the full catalog with `omp models --json` from a neutral temporary cwd, subtract exact `provider/model` selectors, reject invalid or unknown entries, and require at least one remaining model.
- Delegate writing to `omp config set enabledModels <json>` so omp's config lock and YAML reconciler handle locking, comments preservation outside the changed list and atomic persistence.
- Accept exact selectors only. No wildcards or provider-wide rules.

## Alternatives

- **Keep the `omp-event-hooks` shell/Bun command**: no plugin repository, but requires a separate global hook file and the local custom lock and raw YAML rewrite code.
- **Standalone extension with its own raw YAML writer and `flock`**: no dependency on `omp config set`, but duplicates locking and serialization that omp already owns.
- **Wait for upstream support without a local workaround**: correct long term, but leaves the user with a manual `enabledModels` list until #6191 is fixed.
- **Glob-based allowlists**: a `cursor/*` allowlist would re-admit excluded models and would hide newly discovered families, which conflicts with the denylist goal.
- **Separate plugin config file**: easy to isolate, but violates the single `config.yml` source of truth and adds another file to manage.

## Consequences

- The workaround runs after omp picks the initial model on `session_start`, so a blacklist edit does not affect the already-started model.
- `omp models --json` and `omp config set` each launch a short-lived omp process in the background.
- `omp config set` replaces the whole `enabledModels` list, so comments inside that block are lost; comments elsewhere are preserved by the YAML reconciler.
- Selecting exact models means unknown selectors fail loudly instead of silently disabling a prefix or wildcard.
- The extension should be removed once omp implements issue #6191 natively.
