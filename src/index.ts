// omp extension: temporary workaround for issue #6191, until omp has a native `disabledModels` setting.
// It regenerates `enabledModels` from the current catalog on session start, in the background.
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import {
	catalogSelectorsFromJson,
	catalogWarnings,
	enabledModelsFor,
	ompInvocation,
	sameSelectors,
	validateCurrentEnabledModels,
	validateDisabledModels,
} from "./sync.ts";

const NAME = "omp-disabled-models";
const OMP_TIMEOUT_MS = 20_000;
const MAX_OMP_OUTPUT_BYTES = 16 * 1024 * 1024;

interface OmpOutput {
	stdout: string;
	stderr: string;
}

function runOmp(args: readonly string[], agentDir: string | undefined): Promise<OmpOutput> {
	const env: NodeJS.ProcessEnv = { ...process.env };
	delete env.PI_CONFIG_FILES;
	if (agentDir) env.PI_CODING_AGENT_DIR = agentDir;
	const invocation = ompInvocation(process.execPath, process.argv[1], args);
	const { promise, resolve, reject } = Promise.withResolvers<OmpOutput>();
	execFile(
		invocation.command,
		invocation.args,
		{ cwd: tmpdir(), env, timeout: OMP_TIMEOUT_MS, maxBuffer: MAX_OMP_OUTPUT_BYTES, encoding: "utf8" },
		(error, stdout, stderr) => {
			if (error) {
				const label = args[0] === "models" ? "omp models --json" : "omp config set enabledModels";
				const detail = String(stderr).trim() || error.message;
				reject(new Error(`${label} failed: ${detail}`));
				return;
			}
			resolve({ stdout: String(stdout), stderr: String(stderr) });
		},
	);
	return promise;
}

async function sync(
	pi: ExtensionAPI,
	initialDisabled: unknown,
	initialCurrent: unknown,
	agentDir: string,
): Promise<void> {
	let disabled = validateDisabledModels(initialDisabled);
	let current = validateCurrentEnabledModels(initialCurrent);
	const models = await runOmp(["models", "--json"], agentDir);
	const warning = catalogWarnings(models.stderr);
	if (warning) {
		throw new Error(`omp models --json reported catalog warnings; leaving enabledModels unchanged: ${warning}`);
	}
	const catalog = catalogSelectorsFromJson(models.stdout);

	for (let attempt = 0; attempt < 2; attempt++) {
		const enabled = enabledModelsFor(disabled, catalog);

		// omp config set writes under its own lock. Reload right before and after to catch
		// edits made while the catalog was fetched or while the child process started.
		await pi.pi.settings.reloadFromDisk();
		const fresh = pi.pi.settings.getGlobalSettings();
		if (!Object.hasOwn(fresh, "disabledModels")) throw new Error("disabledModels was removed during sync");
		const freshDisabled = validateDisabledModels(fresh.disabledModels);
		const freshCurrent = validateCurrentEnabledModels(
			Object.hasOwn(fresh, "enabledModels") ? fresh.enabledModels : undefined,
		);
		if (!sameSelectors(freshDisabled, disabled) || !sameSelectors(freshCurrent, current)) {
			disabled = freshDisabled;
			current = freshCurrent;
			continue;
		}
		if (sameSelectors(current, enabled)) return;

		await runOmp(["config", "set", "enabledModels", JSON.stringify(enabled)], agentDir);
		await pi.pi.settings.reloadFromDisk();
		const after = pi.pi.settings.getGlobalSettings();
		if (!Object.hasOwn(after, "disabledModels")) {
			throw new Error("disabledModels was removed while writing enabledModels");
		}
		const afterDisabled = validateDisabledModels(after.disabledModels);
		if (sameSelectors(afterDisabled, disabled)) return;
		disabled = afterDisabled;
		current = validateCurrentEnabledModels(Object.hasOwn(after, "enabledModels") ? after.enabledModels : undefined);
	}
	throw new Error("disabledModels changed repeatedly during sync; leaving the next session to retry");
}

function warn(ctx: ExtensionContext, message: string): void {
	const text = `${NAME}: ${message}`;
	try {
		if (ctx.hasUI) ctx.ui.notify(text, "warning");
		else console.error(text);
	} catch {
		// A notification must not break session start.
	}
}

export default function disabledModelsExtension(pi: ExtensionAPI): void {
	let running = false;
	let inFlight: Promise<void> | undefined;
	pi.on("session_start", (_event, ctx) => {
		if (ctx.agent.kind === "sub" || running) return;
		const global = pi.pi.settings.getGlobalSettings();
		if (!Object.hasOwn(global, "disabledModels")) return;
		const current = Object.hasOwn(global, "enabledModels") ? global.enabledModels : undefined;
		running = true;
		inFlight = sync(pi, global.disabledModels, current, pi.pi.settings.getAgentDir())
			.catch(error => {
				warn(ctx, error instanceof Error ? error.message : String(error));
			})
			.finally(() => {
				running = false;
				inFlight = undefined;
			});
	});
	pi.on("session_shutdown", async () => {
		if (!inFlight) return;
		const { promise: deadline, resolve } = Promise.withResolvers<void>();
		setTimeout(resolve, 1500).unref();
		await Promise.race([inFlight, deadline]);
	});
}
