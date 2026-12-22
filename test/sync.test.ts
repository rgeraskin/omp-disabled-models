import assert from "node:assert/strict";
import { test } from "node:test";
import {
	catalogSelectorsFromJson,
	catalogWarnings,
	enabledModelsFor,
	isExactSelector,
	ompInvocation,
	sameSelectors,
	validateCurrentEnabledModels,
	validateDisabledModels,
} from "../src/sync.ts";

const catalog = [
	"zai/glm-5.3",
	"zai/glm-5.3-flash",
	"cursor/gpt-5.5",
	"cursor/claude-opus-5-6",
];

test("validateDisabledModels accepts exact provider/model selectors", () => {
	assert.deepEqual(validateDisabledModels(["zai/glm-5.3", "cursor/gpt-5.5"]), [
		"zai/glm-5.3",
		"cursor/gpt-5.5",
	]);
});

test("validateDisabledModels rejects empty, non-list, wildcard and malformed selectors", () => {
	assert.throws(() => validateDisabledModels([]), /non-empty list/);
	assert.throws(() => validateDisabledModels("zai/glm-5.3"), /non-empty list/);
	assert.throws(() => validateDisabledModels(["provider"]), /exact provider\/model/);
	assert.throws(() => validateDisabledModels(["cursor/gpt-*"]), /exact provider\/model/);
	assert.throws(() => validateDisabledModels(["cursor/gpt-5.5\n"]), /exact provider\/model/);
	assert.throws(() => validateDisabledModels(["/model"]), /exact provider\/model/);
	assert.throws(() => validateDisabledModels(["provider/"]), /exact provider\/model/);
	assert.equal(isExactSelector("provider/model"), true);
	assert.equal(isExactSelector("openrouter/openai/gpt-5.5"), true);
});

test("validateCurrentEnabledModels rejects path-scoped entries", () => {
	assert.equal(validateCurrentEnabledModels(undefined), undefined);
	assert.equal(validateCurrentEnabledModels(null), undefined);
	const list = ["a/one", "b/two"];
	assert.equal(validateCurrentEnabledModels(list), list);
	assert.throws(
		() => validateCurrentEnabledModels([{ path: "/work", models: ["a/one"] }]),
		/path-scoped or non-string/,
	);
	assert.throws(() => validateCurrentEnabledModels("a/one"), /path-scoped or non-string/);
});

test("catalogWarnings ignores unrelated stderr and reports catalog failures", () => {
	assert.equal(
		catalogWarnings("[peon-ping] peon.sh not found. Install peon-ping first:\n  brew install peon-ping"),
		undefined,
	);
	assert.match(
		catalogWarnings(
			"Warning: models.yml validation failed — custom providers disabled\nFailed to load config file models, bad yaml",
		) ?? "",
		/models\.yml validation failed/,
	);
	assert.match(catalogWarnings("Failed to load extension: x: syntax error") ?? "", /Failed to load extension/);
	assert.match(
		catalogWarnings("\x1b[33mWarning: zai model discovery failed (offline)\x1b[39m") ?? "",
		/zai model discovery failed/,
	);
	assert.equal(catalogWarnings(""), undefined);
});

test("ompInvocation handles compiled binaries and Bun/Node entrypoints", () => {
	assert.deepEqual(ompInvocation("/opt/homebrew/bin/omp", "/$bunfs/root/omp", ["models", "--json"]), {
		command: "/opt/homebrew/bin/omp",
		args: ["models", "--json"],
	});
	assert.deepEqual(ompInvocation("/usr/local/bin/bun", "/pkg/src/cli.ts", ["models", "--json"]), {
		command: "/usr/local/bin/bun",
		args: ["/pkg/src/cli.ts", "models", "--json"],
	});
	assert.deepEqual(ompInvocation("C:\\bun.exe", "C:\\pkg\\src\\cli.ts", ["models"]), {
		command: "C:\\bun.exe",
		args: ["C:\\pkg\\src\\cli.ts", "models"],
	});
	assert.deepEqual(ompInvocation("/usr/local/bin/node", undefined, ["models"]), {
		command: "/usr/local/bin/node",
		args: ["models"],
	});
});

test("catalogSelectorsFromJson reads selectors and rejects malformed JSON", () => {
	const stdout = JSON.stringify({ models: [{ selector: "a/one" }, { selector: "b/two" }] });
	assert.deepEqual(catalogSelectorsFromJson(stdout), ["a/one", "b/two"]);
	assert.throws(() => catalogSelectorsFromJson("{}"), /invalid omp models JSON/);
	assert.throws(() => catalogSelectorsFromJson('{"models":[]}'), /invalid omp models JSON/);
	assert.throws(() => catalogSelectorsFromJson('{"models":[{"selector":""}]}'), /invalid omp models JSON/);
	assert.throws(() => catalogSelectorsFromJson('{"models":[{"id":"a/one"}]}'), /invalid omp models JSON/);
});

test("enabledModelsFor removes exact selectors, keeps similar names, sorts and preserves catalog models", () => {
	assert.deepEqual(enabledModelsFor(["zai/glm-5.3"], catalog), [
		"cursor/claude-opus-5-6",
		"cursor/gpt-5.5",
		"zai/glm-5.3-flash",
	]);
	assert.deepEqual(enabledModelsFor(["cursor/gpt-5.5"], catalog), [
		"cursor/claude-opus-5-6",
		"zai/glm-5.3",
		"zai/glm-5.3-flash",
	]);
});

test("enabledModelsFor rejects unknown disabled selectors and all-disabled catalogs", () => {
	assert.throws(() => enabledModelsFor(["cursor/missing"], catalog), /unknown selectors: cursor\/missing/);
	assert.throws(() => enabledModelsFor(["a/one", "a/two"], ["a/one", "a/two"]), /no enabled models remain/);
	assert.throws(() => enabledModelsFor([], []), /catalog is empty/);
});

test("sameSelectors compares order and values without coercing non-arrays", () => {
	const next = ["a/one", "b/two"];
	assert.equal(sameSelectors(next, next), true);
	assert.equal(sameSelectors(["b/two", "a/one"], next), false);
	assert.equal(sameSelectors(["a/one"], next), false);
	assert.equal(sameSelectors("a/one", next), false);
	assert.equal(sameSelectors(undefined, next), false);
	assert.equal(sameSelectors(undefined, undefined), true);
	assert.equal(sameSelectors(null, undefined), false);
});
