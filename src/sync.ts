// Pure model-list logic for the temporary `disabledModels` workaround. No omp imports, so `node --test` covers it.

export function isExactSelector(value: string): boolean {
	if (/\s/.test(value) || value.includes("*")) return false;
	const slash = value.indexOf("/");
	return slash > 0 && slash < value.length - 1;
}

export function validateCurrentEnabledModels(value: unknown): readonly string[] | undefined {
	if (value === undefined || value === null) return undefined;
	if (!Array.isArray(value) || !value.every(entry => typeof entry === "string")) {
		throw new Error("enabledModels contains path-scoped or non-string entries; refusing to rewrite it");
	}
	return value;
}

export function catalogWarnings(stderr: string): string | undefined {
	const lines = stderr
		.replace(/\x1b\[[0-9;]*m/g, "")
		.split(/\r?\n/)
		.map(line => line.trim())
		.filter(line => /^(?:Warning:|Failed to load (?:config file|extension):)/.test(line));
	return lines.length > 0 ? lines.join("\n") : undefined;
}

export function ompInvocation(
	execPath: string,
	entry: string | undefined,
	args: readonly string[],
): { command: string; args: string[] } {
	const file = execPath.slice(Math.max(execPath.lastIndexOf("/"), execPath.lastIndexOf("\\")) + 1);
	if (/^(?:bun|bun-debug|node|nodejs)(?:\.exe)?$/i.test(file) && entry && !entry.startsWith("/$bunfs/")) {
		return { command: execPath, args: [entry, ...args] };
	}
	return { command: execPath, args: [...args] };
}

export function validateDisabledModels(value: unknown): string[] {
	if (!Array.isArray(value) || value.length === 0) {
		throw new Error("disabledModels must be a non-empty list");
	}
	const disabled: string[] = [];
	for (const entry of value) {
		if (typeof entry !== "string" || !isExactSelector(entry)) {
			throw new Error("disabledModels entries must be exact provider/model selectors");
		}
		disabled.push(entry);
	}
	return disabled;
}

export function catalogSelectorsFromJson(stdout: string): string[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stdout);
	} catch {
		throw new Error("invalid omp models JSON");
	}
	if (parsed === null || typeof parsed !== "object" || !("models" in parsed) || !Array.isArray(parsed.models)) {
		throw new Error("invalid omp models JSON");
	}
	const selectors: string[] = [];
	for (const item of parsed.models) {
		if (item === null || typeof item !== "object" || !("selector" in item) || typeof item.selector !== "string") {
			throw new Error("invalid omp models JSON");
		}
		if (item.selector.length === 0) throw new Error("invalid omp models JSON");
		selectors.push(item.selector);
	}
	if (selectors.length === 0) throw new Error("invalid omp models JSON");
	return selectors;
}

export function enabledModelsFor(disabledModels: readonly string[], catalogSelectors: readonly string[]): string[] {
	if (catalogSelectors.length === 0) throw new Error("catalog is empty");
	const catalog = [...new Set(catalogSelectors)];
	const known = new Set(catalog);
	const unknown = [...new Set(disabledModels.filter(selector => !known.has(selector)))];
	if (unknown.length > 0) {
		throw new Error(`disabledModels contains unknown selectors: ${unknown.join(", ")}`);
	}
	const disabled = new Set(disabledModels);
	const enabled = catalog.filter(selector => !disabled.has(selector)).sort();
	if (enabled.length === 0) {
		throw new Error("no enabled models remain after applying disabledModels");
	}
	return enabled;
}

export function sameSelectors(current: unknown, next: readonly string[] | undefined): boolean {
	if (current === undefined || next === undefined) return current === next;
	return (
		Array.isArray(current) &&
		current.length === next.length &&
		current.every((value, index) => value === next[index])
	);
}
