#!/usr/bin/env bash
# Creates the GitHub release for the tag v<version> of package.json, with the section of that version in CHANGELOG.md
# as its notes. A release that already exists for the tag is left alone, so the job can run again. Only gh's "release
# not found" means "no release yet": any other failure stops. `--dry-run` prints the notes and the command and does
# not call GitHub. Nothing here is specific to one package.
set -euo pipefail

dry_run=false
[ "${1:-}" = "--dry-run" ] && dry_run=true
version=$(node -p "require('./package.json').version")
tag="v$version"
notes=$(mktemp)
errors=$(mktemp)
trap 'rm -f "$notes" "$errors"' EXIT

# The lines after "## [<version>]" up to the next version heading or the link definitions at the end, without the
# blank lines around them.
awk -v heading="## [$version]" '
	index($0, heading) == 1 { found = 1; next }
	/^## \[/ || /^\[[^]]+\]: / { found = 0 }
	found
' CHANGELOG.md | sed -e '/./,$!d' | sed -e ':a' -e '/^\n*$/{$d;N;ba' -e '}' >"$notes"
if ! grep -q '[^[:space:]]' "$notes"; then
	echo "CHANGELOG.md has no notes under ## [$version], not creating the release." >&2
	exit 1
fi

command=(gh release create "$tag" --title "$tag" --notes-file "$notes" --verify-tag)
if $dry_run; then
	echo "Notes for $tag:"
	cat "$notes"
	echo "Would run, unless a release for $tag exists: ${command[*]}"
	exit 0
fi

if gh release view "$tag" >/dev/null 2>"$errors"; then
	echo "The GitHub release $tag already exists, leaving it alone."
	exit 0
fi
if ! grep -q "release not found" "$errors"; then
	cat "$errors" >&2
	echo "gh release view $tag failed with something other than a missing release, not creating it." >&2
	exit 1
fi
echo "Creating the GitHub release $tag."
"${command[@]}"
