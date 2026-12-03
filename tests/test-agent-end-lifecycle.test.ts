import { afterAll, beforeAll, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import * as os from "node:os";
import { basename, join } from "node:path";
import type { SessionSummary } from "../src/compression-agent.js";
import type { PiMemConfig } from "../src/config.js";
import type { FullResult, ObservationStore } from "../src/observation-store.js";
import { normalizeRemoteUrl } from "../src/project.js";

const summary: SessionSummary = {
	request: "Synthetic checkpoint",
	investigated: "",
	learned: "",
	completed: "",
	nextSteps: "",
	filesRead: [],
	filesModified: [],
	concepts: [],
};
const observations: FullResult[] = Array.from({ length: 3 }, (_, i) => ({
	id: `observation-${i}`,
	session_id: "synthetic",
	project: "synthetic",
	type: "observation",
	obs_type: "discovery",
	timestamp: "2026-11-27T00:00:00.000Z",
	tool_name: "read",
	title: `Observation ${i}`,
	subtitle: "",
	facts: [],
	narrative: `Synthetic result ${i}`,
	concepts: [],
	files_read: ["input.ts"],
	files_modified: ["output.ts"],
}));

const loadConfig = mock<() => PiMemConfig>();
const initStore = mock<typeof import("../src/observation-store.js").initStore>();
const getSessionObservations = mock<typeof import("../src/observation-store.js").getSessionObservations>();
const summarize = mock<typeof import("../src/compression-agent.js").summarize>();
const addSummary = mock<typeof import("../src/observation-store.js").addSummary>();
const deleteSessionSummaries = mock<typeof import("../src/observation-store.js").deleteSessionSummaries>();
const compactAndReindex = mock<typeof import("../src/observation-store.js").compactAndReindex>();

function unexpectedCall(): never {
	throw new Error("Unexpected fixture call");
}

mock.module("../src/config.js", () => ({ loadConfig }));
mock.module("../src/project.js", () => ({ normalizeRemoteUrl, getProjectSlug: async (cwd: string) => basename(cwd) }));
mock.module("../src/privacy.js", () => ({ loadIgnorePatterns: () => [], shouldIgnorePath: unexpectedCall }));
mock.module("../src/observer-agent.js", () => ({ extractObservation: unexpectedCall, shouldSkipObservation: unexpectedCall }));
mock.module("../src/compression-agent.js", () => ({ summarize }));
mock.module("../src/context-injection.js", () => ({ buildInjectedContext: unexpectedCall }));
mock.module("../src/tools.js", () => ({ registerTools: () => {} }));
mock.module("../src/memory-browser.js", () => ({ MemoryBrowser: unexpectedCall }));
mock.module("../src/observation-store.js", () => ({
	initStore, getSessionObservations, addSummary, deleteSessionSummaries, compactAndReindex,
	addObservation: unexpectedCall,
	addPrompt: unexpectedCall,
	addManualMemory: unexpectedCall,
	hybridSearch: unexpectedCall,
	timelineSearch: unexpectedCall,
	getObservationsByIds: unexpectedCall,
}));

let register: typeof import("../src/index.js").default;
let home: string;
let debugLog: string;
let restoreHome: (() => void) | undefined;
const savedLanceLog = process.env.LANCE_LOG_FILE;

beforeAll(async () => {
	home = mkdtempSync(join(os.tmpdir(), "pi-mem-lifecycle-"));
	const memDir = join(home, ".pi-mem");
	mkdirSync(memDir);
	debugLog = join(memDir, "debug-summarize.log");
	// Bun caches homedir() at process start, so assigning process.env.HOME does not redirect it.
	const homeSpy = spyOn(os, "homedir").mockReturnValue(home);
	restoreHome = () => homeSpy.mockRestore();
	process.env.LANCE_LOG_FILE = join(memDir, "lance.log");
	register = (await import("../src/index.js")).default;
});

afterAll(() => {
	restoreHome?.();
	if (savedLanceLog === undefined) delete process.env.LANCE_LOG_FILE;
	else process.env.LANCE_LOG_FILE = savedLanceLog;
	if (home) rmSync(home, { recursive: true, force: true });
});

beforeEach(() => {
	for (const stub of [loadConfig, initStore, getSessionObservations, summarize, addSummary, deleteSessionSummaries, compactAndReindex]) {
		stub.mockReset();
	}
	getSessionObservations.mockResolvedValue(observations);
	summarize.mockResolvedValue(summary);
	addSummary.mockResolvedValue("new-summary");
	deleteSessionSummaries.mockResolvedValue(undefined);
	compactAndReindex.mockResolvedValue(undefined);
	rmSync(debugLog, { force: true });
});

function fakePi() {
	type Handler = (event: object, ctx: ReturnType<typeof fakeSession>["ctx"]) => void | Promise<void>;
	const handlers = new Map<string, Handler>();
	const api = {
		on: (event: string, handler: Handler) => handlers.set(event, handler),
		getFlag: () => false,
		getThinkingLevel: () => {
			if (disposed) {
				staleReads.push("pi.getThinkingLevel");
				throw new Error("Stale pi.getThinkingLevel");
			}
			return thinkingLevel;
		},
		registerFlag: () => {},
		registerCommand: () => {},
		registerMessageRenderer: () => {},
	};
	let disposed = false;
	let thinkingLevel = "medium";
	const staleReads: string[] = [];
	register(api as unknown as Parameters<typeof register>[0]);

	return {
		staleReads,
		dispose: () => { disposed = true; },
		setThinkingLevel: (level: string) => { thinkingLevel = level; },
		emit: (type: string, session: ReturnType<typeof fakeSession>, reason?: string) => {
			const handler = handlers.get(type);
			if (!handler) throw new Error(`Handler not registered: ${type}`);
			return handler({ type, reason }, session.ctx);
		},
	};
}

function fakeSession(project: string) {
	const model = { provider: "synthetic", id: project };
	const statuses: string[] = [];
	const staleReads: string[] = [];
	let disposed = false;
	function read<T>(property: string, value: T): T {
		if (disposed) {
			staleReads.push(property);
			throw new Error(`Stale ctx.${property}`);
		}
		return value;
	}
	const ui = {
		theme: { fg: (_color: string, label: string) => label },
		setStatus: (_key: string, label: string) => { statuses.push(label); },
	};
	return {
		ctx: {
			cwd: join(home, project),
			modelRegistry: {},
			get ui() { return read("ui", ui); },
			get model() { return read("model", model); },
		},
		model,
		statuses,
		staleReads,
		dispose: () => { disposed = true; },
	};
}

async function start(pi: ReturnType<typeof fakePi>, project: string, reason = "startup") {
	const session = fakeSession(project);
	const config: PiMemConfig = {
		enabled: true, autoInject: false, maxObservationLength: 4000,
		indexSize: 10, tokenBudget: 2000, summaryModel: `synthetic/${project}`,
	};
	const store: ObservationStore = { available: true, db: null, table: null, embed: null, embeddingDims: 0 };
	loadConfig.mockReturnValueOnce(config);
	initStore.mockResolvedValueOnce(store);
	await pi.emit("session_start", session, reason);
	return { ...session, config, store };
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (reason: unknown) => void;
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
}

// Once a gate is released, allow the mocked I/O continuations (and any unhandled rejection) to run.
const flushCheckpoint = () => new Promise<void>((resolve) => setImmediate(resolve));

test("a checkpoint survives session replacement using only its original session snapshot", async () => {
	const pi = fakePi();
	const old = await start(pi, "old-project");
	const query = deferred<FullResult[]>();
	getSessionObservations.mockReturnValueOnce(query.promise);

	await pi.emit("agent_end", old);
	expect(getSessionObservations).toHaveBeenCalledTimes(1);
	expect(summarize).not.toHaveBeenCalled();
	const [[queryStore, sessionId]] = getSessionObservations.mock.calls;
	expect(queryStore).toBe(old.store);

	await pi.emit("session_shutdown", old, "new");
	old.dispose();
	pi.setThinkingLevel("high");
	const next = await start(pi, "new-project", "new");
	query.resolve(observations);
	await flushCheckpoint();

	expect(old.staleReads).toEqual([]);
	expect(old.statuses).toEqual(["⌬ old-project"]);
	expect(next.statuses).toEqual(["⌬ new-project"]);
	expect(summarize).toHaveBeenCalledWith(expect.any(Array), old.config, {
		model: old.model, thinkingLevel: "medium", filesRead: ["input.ts"], filesModified: ["output.ts"],
	});
	const [[writeStore, checkpoint]] = addSummary.mock.calls;
	expect(writeStore).toBe(old.store);
	expect(checkpoint).toMatchObject({ session_id: sessionId, project: "old-project", title: summary.request });
	expect(checkpoint.narrative).toContain(`**Session:** ${sessionId}`);
	expect(deleteSessionSummaries.mock.calls[0]?.[0]).toBe(old.store);
	expect(deleteSessionSummaries).toHaveBeenCalledWith(old.store, sessionId, "new-summary");
	expect(compactAndReindex.mock.calls[0]?.[0]).toBe(old.store);
});

test("a summarizer rejection after reload is logged and cannot update either runner's status", async () => {
	const pi = fakePi();
	const old = await start(pi, "reload-project");
	const result = deferred<SessionSummary>();
	summarize.mockReturnValueOnce(result.promise);

	await pi.emit("agent_end", old);
	await flushCheckpoint();
	expect(summarize).toHaveBeenCalledTimes(1);
	expect(old.statuses.at(-1)).toBe("⌬ Summarizing...");
	await pi.emit("session_shutdown", old, "reload");
	old.dispose();
	pi.dispose();
	const next = await start(fakePi(), "reload-project", "reload");
	result.reject(new Error("synthetic summarizer failure"));
	await flushCheckpoint();

	expect(old.staleReads).toEqual([]);
	expect(pi.staleReads).toEqual([]);
	expect(old.statuses).toEqual(["⌬ reload-project", "⌬ Summarizing..."]);
	expect(next.statuses).toEqual(["⌬ reload-project"]);
	expect(compactAndReindex.mock.calls[0]?.[0]).toBe(old.store);
	expect(addSummary).not.toHaveBeenCalled();
	expect(readFileSync(debugLog, "utf8")).toContain("agent_end error: synthetic summarizer failure");
});

test("active checkpoints report success and do not prune before the write completes", async () => {
	const pi = fakePi();
	const session = await start(pi, "active");
	const write = deferred<string>();
	addSummary.mockReturnValueOnce(write.promise);

	await pi.emit("agent_end", session);
	await flushCheckpoint();
	expect(addSummary).toHaveBeenCalledTimes(1);
	expect(deleteSessionSummaries).not.toHaveBeenCalled();
	expect(session.statuses).toEqual(["⌬ active", "⌬ Summarizing..."]);

	write.resolve("new-summary");
	await flushCheckpoint();
	expect(deleteSessionSummaries).toHaveBeenCalledWith(session.store, expect.any(String), "new-summary");
	expect(compactAndReindex).toHaveBeenCalledTimes(1);
	expect(session.statuses.at(-1)).toBe("⌬ active ✓");
});

test("active checkpoint failures are reported even if best-effort compaction rejects", async () => {
	const pi = fakePi();
	const session = await start(pi, "active");
	summarize.mockRejectedValueOnce(new Error("active failure"));
	compactAndReindex.mockRejectedValueOnce(new Error("compaction failure"));

	await pi.emit("agent_end", session);
	await flushCheckpoint();
	expect(session.statuses).toEqual(["⌬ active", "⌬ Summarizing...", "⌬ Summary failed"]);
	expect(addSummary).not.toHaveBeenCalled();
	expect(readFileSync(debugLog, "utf8")).toContain("agent_end error: active failure");
});

test("an unprintable rejection and a throwing recovery cannot escape the background job", async () => {
	const pi = fakePi();
	const session = await start(pi, "active");
	summarize.mockRejectedValueOnce(Object.create(null));
	compactAndReindex.mockImplementationOnce(() => { throw new Error("recovery failed"); });

	await pi.emit("agent_end", session);
	await flushCheckpoint();
	expect(compactAndReindex).toHaveBeenCalledWith(session.store);
	expect(session.statuses.at(-1)).toBe("⌬ Summary failed");
});

test("fewer than three observations still triggers compaction without a checkpoint", async () => {
	const pi = fakePi();
	const session = await start(pi, "sparse");
	getSessionObservations.mockResolvedValueOnce(observations.slice(0, 2));

	await pi.emit("agent_end", session);
	await flushCheckpoint();
	expect(compactAndReindex).toHaveBeenCalledWith(session.store);
	expect(summarize).not.toHaveBeenCalled();
	expect(addSummary).not.toHaveBeenCalled();
	expect(session.statuses).toEqual(["⌬ sparse"]);
});

test("direct runner disposal without shutdown cannot fail a checkpoint", async () => {
	const pi = fakePi();
	const session = await start(pi, "disposed");
	const query = deferred<FullResult[]>();
	getSessionObservations.mockReturnValueOnce(query.promise);

	await pi.emit("agent_end", session);
	session.dispose();
	pi.dispose();
	query.resolve(observations);
	await flushCheckpoint();

	expect(session.staleReads).toContain("ui");
	expect(session.staleReads).not.toContain("model");
	expect(pi.staleReads).toEqual([]);
	expect(addSummary).toHaveBeenCalledTimes(1);
	expect(deleteSessionSummaries).toHaveBeenCalledTimes(1);
	expect(session.statuses).toEqual(["⌬ disposed"]);
});
