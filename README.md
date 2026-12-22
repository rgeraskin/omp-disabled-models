# omp-disabled-models

> [!WARNING]
> This is a temporary workaround until [oh-my-pi issue #6191](https://github.com/can1357/oh-my-pi/issues/6191) is fixed upstream. Remove the extension once omp supports `disabledModels` natively.

This extension provides a model-level denylist for omp. omp currently offers `enabledModels` as an allowlist, not a native `disabledModels` setting. List exact model selectors in `disabledModels`, and on every session start the extension regenerates `enabledModels` from the current catalog with those models removed.

## Requirements

- omp 19.8.9 and 19.8.10 (tested).

## Install

From npm:

```
omp install omp-disabled-models
```

`omp plugin upgrade omp-disabled-models` moves it to the latest published version.

Or from GitHub, pinned to a release tag:

```
omp install 'github:rgeraskin/omp-disabled-models#v0.1.0'
```

An install pinned to a tag stays on that tag, and `omp plugin upgrade omp-disabled-models` only fetches the same tag again. For a newer release, run `omp install` again with its tag. Both ways install the same code, because each version on npm is published from the commit its tag points to. An install from GitHub depends on the tag only, not on the GitHub release made for it.

To run a clone instead, link it with `omp install /path/to/omp-disabled-models`.

Then add `disabledModels` to `~/.omp/agent/config.yml` by hand, because omp does not know the key:

```yaml
disabledModels:
  - cursor/deepseek-v41-flash-1017
  - zai/glm-5.3
```

Selectors must be exact `provider/model` values. Wildcards and provider-wide rules are not supported.

## What it does

On `session_start`, in the background, the extension reads the raw `disabledModels` value from `~/.omp/agent/config.yml`, runs `omp models --json` from a neutral temporary directory, subtracts the exact disabled selectors from the global catalog, sorts the rest, and writes them as `enabledModels` through `omp config set enabledModels <json>`. It only calls the config writer when the generated list differs from the saved one.

- Missing `disabledModels`: no-op, no catalog call.
- Empty or malformed `disabledModels`, a wildcard selector, an unknown selector, or a catalog where every model is disabled: warning and no config change.
- Path-scoped `enabledModels` entries (`{ path, models }`) in the global config: warning and no config change, because this workaround rewrites the whole list.
- `omp models --json` failure or catalog warnings (validation, extension loading, provider discovery), or `omp config set` failure: warning and no config change from that run. Unrelated stderr output is ignored.
- New models discovered in the catalog remain enabled automatically, which is the point of a denylist.

`omp config set` uses omp's own config lock and YAML reconciler, so unrelated keys and comments keep their place. The generated `enabledModels` list replaces the whole block, so old comments inside it are not preserved. Before writing, the extension reloads settings and aborts if `disabledModels` or `enabledModels` changed while the catalog was being fetched; it retries once if the change landed during the write.

## Limitations

- This is a workaround until issue #6191 is fixed upstream. Remove the extension with `omp plugin uninstall omp-disabled-models` after the native setting lands.
- `session_start` runs after omp selected the initial model. A change to `disabledModels` applies to later pickers, cycling or new sessions, not to the model already started in the current session.
- `modelRoles` and `fallbackChains` are not rewritten. If they name a disabled model, point them at an allowed model yourself.
- Only the global `~/.omp/agent/config.yml` is handled. Project-local settings are not.
- `disabledModels` is not in omp's settings schema, so edit it by hand.
- If a stale `enabledModels` list leaves no model available and omp cannot start, run `omp config reset enabledModels` (or delete the block from `config.yml`) and start a new session; the next sync rebuilds it.

## Development

```
mise run test
```

The pure logic lives in `src/sync.ts`; `src/index.ts` wires it to omp's `session_start` event.

A release is a tag `v<version>` on `master`. CI publishes it to npm through npm trusted publishing, without a token, and then creates the GitHub release with the version's section of the CHANGELOG as its notes. A version already on npm and a release that already exists are skipped. The first version, 0.1.0, is published once by hand with `npm login` and `mise run publish`, because the trusted publisher is set up in the settings of a package already on npmjs.com. There it names the user `rgeraskin`, the repository `omp-disabled-models` and the workflow `release.yml`. See [ADR 0002](docs/adr/0002-publish-on-npm-and-github-from-a-version-tag.md).

- [Architecture decisions](docs/adr/README.md)

## License

MIT
