# 0002. Publish on npm and GitHub from a version tag

## Context

The package installs with `omp install omp-disabled-models` or from GitHub pinned to a tag. A bare package name is looked up on npm, so leaving the name unclaimed lets a look-alike be published under it. The other personal omp plugins publish from a version tag through npm trusted publishing and create the GitHub release with the matching CHANGELOG section.

## Decision

- Publish `omp-disabled-models` on npm and create a GitHub release for each tag `v<version>` on `master`.
- A tag runs tests, checks that `package.json` has the tag's version, and publishes with npm trusted publishing (OIDC, no token). A separate job creates the GitHub release from the CHANGELOG section.
- Publish the first version, 0.1.0, by hand because npm configures a trusted publisher only for an existing package. The publish script skips a version that already exists on npm.
- Keep the npm package limited to `src` through `files` in `package.json`; the GitHub install receives the whole repository tree.

## Alternatives

- **GitHub releases only**: no npm account or trusted publisher, but the bare npm name stays free for a look-alike.
- **npm with a long-lived token secret**: works from the first version, but adds a publishing secret that can publish the package if the repository is compromised.
- **Publish once by hand and leave it**: holds the name, but users of the npm install would stay on an old version.

## Consequences

- npmjs.com must name the repository `rgeraskin/omp-disabled-models` and workflow `release.yml` as the trusted publisher, and the first publish has to be done locally with `npm login` and `mise run publish`.
- A version already on npm and a GitHub release that already exists are skipped, so rerunning a tag job is safe.
- Installs from npm and from a tagged GitHub reference contain the same code.
