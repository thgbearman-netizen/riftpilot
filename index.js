// \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") {
		for (let key of __getOwnPropNames(from)) if (!__hasOwnProp.call(to, key) && key !== except) {
			desc = __getOwnPropDesc(from, key);
			__defProp(to, key, {
				get: desc && desc.get && !desc.configurable ? desc.get : () => from[key],
				enumerable: !desc || desc.enumerable
			});
		}
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
let node_path = require("node:path");
let electron = require("electron");
let node_fs = require("node:fs");
let node_url = require("node:url");
let node_events = require("node:events");
let node_crypto = require("node:crypto");
let node_http = require("node:http");
let node_child_process = require("node:child_process");
let node_os = require("node:os");
let node_util = require("node:util");
let zod = require("zod");
node_path = __toESM(node_path);
node_fs = __toESM(node_fs);
node_os = __toESM(node_os);
// src/main/config.ts
function packagedConfigUrl() {
	try {
		const file = node_path.default.join(process.resourcesPath, "app-config.json");
		const parsed = JSON.parse(node_fs.default.readFileSync(file, "utf8"));
		return typeof parsed.apiBaseUrl === "string" ? parsed.apiBaseUrl.trim() : null;
	} catch {
		return null;
	}
}
function loadDesktopConfig() {
	const raw = process.env.RIFTPILOT_API_URL?.trim() || packagedConfigUrl() || (electron.app.isPackaged ? "" : "http://127.0.0.1:8787");
	if (!raw) throw new Error("RiftPilot has no backend URL. Set RIFTPILOT_API_URL or include resources/app-config.json.");
	let parsed;
	try {
		parsed = new node_url.URL(raw);
	} catch {
		throw new Error("RIFTPILOT_API_URL is not a valid URL.");
	}
	const loopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "::1";
	if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) throw new Error("The backend URL must use HTTPS unless it is a loopback address.");
	return {
		apiBaseUrl: parsed.origin,
		deviceName: `RiftPilot Desktop (${process.platform})`
	};
}
// src/main/logger.ts
var logFile = null;
function initLogger(userDataPath) {
	const dir = node_path.default.join(userDataPath, "logs");
	node_fs.default.mkdirSync(dir, { recursive: true });
	logFile = node_path.default.join(dir, "main.log");
}
function scrub(message) {
	return message.replace(/X-Riot-Token:\s*\S+/gi, "X-Riot-Token: [REDACTED]").replace(/(password|token|cookie|secret|api[_-]?key)\s*[:=]\s*\S+/gi, "$1=[REDACTED]").replace(/riot:[\w-]+/gi, "riot:[REDACTED]");
}
function log(level, message) {
	const line = `${(/* @__PURE__ */ new Date()).toISOString()} ${level.toUpperCase()} ${scrub(message)}\n`;
	if (level === "error") console.error(line.trimEnd());
	else if (level === "warn") console.warn(line.trimEnd());
	else console.log(line.trimEnd());
	if (!logFile) return;
	try {
		node_fs.default.appendFileSync(logFile, line);
	} catch {}
}
// src/main/server/token-store.ts
var TokenStore = class {
	authFile;
	cursorFile;
	constructor(userDataPath) {
		this.authFile = node_path.default.join(userDataPath, "riftpilot-auth.bin");
		this.cursorFile = node_path.default.join(userDataPath, "riftpilot-realtime.json");
	}
	get encryptionAvailable() {
		return electron.safeStorage.isEncryptionAvailable();
	}
	loadRefreshToken(serverUrl) {
		try {
			if (!node_fs.default.existsSync(this.authFile) || !electron.safeStorage.isEncryptionAvailable()) return null;
			const decrypted = electron.safeStorage.decryptString(node_fs.default.readFileSync(this.authFile));
			const parsed = JSON.parse(decrypted);
			if (!parsed.refreshToken || parsed.serverUrl !== serverUrl) return null;
			return parsed.refreshToken;
		} catch {
			this.clear();
			return null;
		}
	}
	saveRefreshToken(refreshToken, serverUrl) {
		if (!electron.safeStorage.isEncryptionAvailable()) return;
		const encrypted = electron.safeStorage.encryptString(JSON.stringify({
			refreshToken,
			serverUrl
		}));
		const temporary = `${this.authFile}.tmp`;
		node_fs.default.writeFileSync(temporary, encrypted, { mode: 384 });
		node_fs.default.renameSync(temporary, this.authFile);
	}
	clear() {
		try {
			if (node_fs.default.existsSync(this.authFile)) node_fs.default.unlinkSync(this.authFile);
		} catch {}
	}
	loadCursor() {
		try {
			if (!node_fs.default.existsSync(this.cursorFile)) return 0;
			const parsed = JSON.parse(node_fs.default.readFileSync(this.cursorFile, "utf8"));
			return Number.isFinite(parsed.lastEventId) && parsed.lastEventId > 0 ? parsed.lastEventId : 0;
		} catch {
			return 0;
		}
	}
	saveCursor(lastEventId) {
		try {
			node_fs.default.writeFileSync(this.cursorFile, JSON.stringify({ lastEventId }), { mode: 384 });
		} catch {}
	}
};
// src/main/server/cache-store.ts
var SAFE_USER = /^[a-zA-Z0-9-]{1,64}$/;
/**
* Encrypted per-user renderer cache. If the OS keychain is unavailable,
* persistence is disabled rather than writing conversation data in plaintext.
*/
var CacheStore = class {
	userDataPath;
	constructor(userDataPath) {
		this.userDataPath = userDataPath;
	}
	file(userId) {
		if (!SAFE_USER.test(userId)) return null;
		return node_path.default.join(this.userDataPath, `cache-${userId}.bin`);
	}
	isAvailable() {
		return electron.safeStorage.isEncryptionAvailable();
	}
	load(userId) {
		const file = this.file(userId);
		if (!file || !electron.safeStorage.isEncryptionAvailable() || !node_fs.default.existsSync(file)) return null;
		try {
			return electron.safeStorage.decryptString(node_fs.default.readFileSync(file));
		} catch {
			this.clear(userId);
			return null;
		}
	}
	save(userId, payload) {
		const file = this.file(userId);
		if (!file || !electron.safeStorage.isEncryptionAvailable()) return false;
		if (Buffer.byteLength(payload, "utf8") > 4e6) return false;
		try {
			const temporary = `${file}.tmp`;
			node_fs.default.writeFileSync(temporary, electron.safeStorage.encryptString(payload), { mode: 384 });
			node_fs.default.renameSync(temporary, file);
			return true;
		} catch {
			return false;
		}
	}
	clear(userId) {
		const files = userId ? this.file(userId) ? [this.file(userId)] : [] : node_fs.default.readdirSync(this.userDataPath).filter((name) => name.startsWith("cache-") && name.endsWith(".bin")).map((name) => node_path.default.join(this.userDataPath, name));
		for (const file of files) try {
			if (node_fs.default.existsSync(file)) node_fs.default.unlinkSync(file);
		} catch {}
	}
};
// src/main/server/client.ts
var BackendError = class extends Error {
	status;
	code;
	details;
	constructor(status, code, message, details) {
		super(message);
		this.name = "BackendError";
		this.status = status;
		this.code = code;
		this.details = details;
	}
};
var ServerClient = class {
	baseUrl;
	tokens;
	deviceName;
	log;
	events = new node_events.EventEmitter();
	accessToken = null;
	accessExpiresAt = 0;
	refreshToken = null;
	refreshPromise = null;
	refreshTimer = null;
	serverConfig = null;
	constructor(baseUrl, tokens, deviceName, log) {
		this.baseUrl = baseUrl;
		this.tokens = tokens;
		this.deviceName = deviceName;
		this.log = log;
	}
	get hasSession() {
		return Boolean(this.refreshToken);
	}
	hasStoredSession() {
		return Boolean(this.tokens.loadRefreshToken(this.baseUrl));
	}
	get currentServerConfig() {
		return this.serverConfig;
	}
	apply(config) {
		this.serverConfig = config;
	}
	async serverConfigOrFetch(force = false) {
		if (this.serverConfig && !force) return this.serverConfig;
		const config = await this.request("/v1/server-config", {
			auth: false,
			retry: false
		});
		this.serverConfig = config;
		return config;
	}
	clearRefreshTimer() {
		if (this.refreshTimer) clearTimeout(this.refreshTimer);
		this.refreshTimer = null;
	}
	scheduleRefresh(expiresInSeconds) {
		this.clearRefreshTimer();
		const delayMs = Math.max(3e4, (Math.max(60, expiresInSeconds) - 60) * 1e3);
		this.refreshTimer = setTimeout(() => {
			this.refresh().catch((error) => {
				this.log("warn", `Proactive session refresh failed: ${error instanceof Error ? error.message : String(error)}`);
			});
		}, delayMs);
		this.refreshTimer.unref?.();
	}
	applyAuth(result) {
		this.accessToken = result.accessToken;
		this.accessExpiresAt = Date.now() + result.expiresIn * 1e3;
		this.refreshToken = result.refreshToken;
		this.tokens.saveRefreshToken(result.refreshToken, this.baseUrl);
		this.scheduleRefresh(result.expiresIn);
		this.events.emit("refreshed", { expiresIn: result.expiresIn });
	}
	async restore() {
		const stored = this.tokens.loadRefreshToken(this.baseUrl);
		if (!stored) return false;
		this.refreshToken = stored;
		try {
			await this.refresh();
			return true;
		} catch (error) {
			if (error instanceof BackendError && (error.status === 401 || error.status === 403)) {
				this.accessToken = null;
				this.refreshToken = null;
				this.clearRefreshTimer();
				this.tokens.clear();
			}
			return false;
		}
	}
	async refresh() {
		if (this.refreshPromise) return this.refreshPromise;
		const token = this.refreshToken ?? this.tokens.loadRefreshToken(this.baseUrl);
		if (!token) throw new BackendError(401, "no_refresh_token", "No saved session.");
		this.refreshPromise = (async () => {
			try {
				const response = await this.request("/v1/auth/refresh", {
					method: "POST",
					body: {
						refreshToken: token,
						deviceName: this.deviceName
					},
					auth: false,
					retry: false
				});
				this.applyAuth(response);
			} catch (error) {
				if (error instanceof BackendError && (error.status === 401 || error.status === 403)) {
					this.accessToken = null;
					this.refreshToken = null;
					this.clearRefreshTimer();
					this.tokens.clear();
					this.events.emit("auth-expired", error);
				}
				throw error;
			} finally {
				this.refreshPromise = null;
			}
		})();
		return this.refreshPromise;
	}
	async accessTokenForRequest() {
		if (this.accessToken && this.accessExpiresAt - Date.now() > 3e4) return this.accessToken;
		if (this.refreshToken) {
			await this.refresh();
			return this.accessToken;
		}
		return null;
	}
	acceptAuth(result) {
		this.applyAuth(result);
	}
	async exchangeDesktopCode(code) {
		const result = await this.request("/v1/auth/desktop/exchange", {
			method: "POST",
			body: {
				code,
				deviceName: this.deviceName
			},
			auth: false,
			retry: false
		});
		this.applyAuth(result);
		return result;
	}
	async clearSession(notifyServer = false, allDevices = false) {
		if (notifyServer) {
			this.refreshToken ??= this.tokens.loadRefreshToken(this.baseUrl);
			try {
				await this.request("/v1/auth/logout", {
					method: "POST",
					body: { allDevices },
					auth: true,
					retry: true
				});
			} catch {}
		}
		this.accessToken = null;
		this.refreshToken = null;
		this.accessExpiresAt = 0;
		this.clearRefreshTimer();
		this.tokens.clear();
		this.events.emit("signed-out");
	}
	async request(path, options = {}) {
		const method = options.method ?? "GET";
		const auth = options.auth !== false;
		const retry = options.retry !== false;
		if (auth && !this.accessToken && this.refreshToken) await this.refresh();
		const token = auth ? this.accessToken : null;
		if (auth && !token) throw new BackendError(401, "not_authenticated", "Sign in to continue.");
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 2e4);
		try {
			const response = await fetch(new URL(path, this.baseUrl), {
				method,
				headers: {
					accept: "application/json",
					...options.body !== void 0 ? { "content-type": "application/json" } : {},
					...token ? { authorization: `Bearer ${token}` } : {},
					"user-agent": "RiftPilotDesktop/0.2"
				},
				...options.body !== void 0 ? { body: JSON.stringify(options.body) } : {},
				signal: controller.signal
			});
			if (response.status === 401 && auth && retry) {
				await this.refresh();
				return this.request(path, {
					...options,
					retry: false
				});
			}
			const contentType = response.headers.get("content-type") ?? "";
			const payload = response.status === 204 ? null : contentType.includes("application/json") ? await response.json() : await response.text();
			if (!response.ok) {
				const errorPayload = payload;
				throw new BackendError(response.status, errorPayload?.code ?? "backend_error", errorPayload?.error ?? `Backend returned HTTP ${response.status}.`, errorPayload?.details);
			}
			return payload;
		} catch (error) {
			if (error instanceof BackendError) throw error;
			if (error instanceof Error && error.name === "AbortError") throw new BackendError(504, "backend_timeout", "The RiftPilot backend did not respond in time.");
			throw new BackendError(503, "backend_unreachable", "The RiftPilot backend is unreachable. Start the API and try again.");
		} finally {
			clearTimeout(timeout);
		}
	}
	async health() {
		const started = Date.now();
		try {
			const response = await this.request("/health", {
				auth: false,
				retry: false,
				timeoutMs: 4e3
			});
			return {
				ok: response.status === "ok",
				latencyMs: Date.now() - started,
				error: response.status === "ok" ? null : "Degraded"
			};
		} catch (error) {
			return {
				ok: false,
				latencyMs: Date.now() - started,
				error: error instanceof Error ? error.message : "Backend unreachable"
			};
		}
	}
};
// src/main/server/realtime.ts
var RealtimeClient = class {
	server;
	tokens;
	log;
	events = new node_events.EventEmitter();
	running = false;
	abortController = null;
	lastEventId;
	lastEventAt = null;
	reconnects = 0;
	error = null;
	reconnectImmediately = false;
	gateway = null;
	gatewayReady = false;
	gatewaySessionId = null;
	gatewayHeartbeat = null;
	onRefresh = () => {
		if (!this.running) return;
		this.reconnectImmediately = true;
		this.abortController?.abort();
	};
	onSignedOut = () => {
		this.stop();
	};
	constructor(server, tokens, log) {
		this.server = server;
		this.tokens = tokens;
		this.log = log;
		this.lastEventId = tokens.loadCursor();
		this.server.events.on("refreshed", this.onRefresh);
		this.server.events.on("signed-out", this.onSignedOut);
		this.server.events.on("auth-expired", this.onSignedOut);
	}
	status() {
		return {
			connected: this.running && (this.gatewayReady || Boolean(this.abortController)) && this.error === null,
			lastEventId: this.lastEventId,
			lastEventAt: this.lastEventAt,
			reconnects: this.reconnects,
			error: this.error
		};
	}
	subscribeStatus(listener) {
		this.events.on("status", listener);
		return () => this.events.off("status", listener);
	}
	subscribeEvents(listener) {
		this.events.on("event", listener);
		return () => this.events.off("event", listener);
	}
	emitStatus() {
		this.events.emit("status", this.status());
	}
	start() {
		if (this.running) return;
		if (!this.server.hasSession) return;
		this.running = true;
		this.error = null;
		this.emitStatus();
		this.loop();
	}
	stop() {
		this.running = false;
		this.gatewayReady = false;
		this.gatewayHeartbeat && clearInterval(this.gatewayHeartbeat);
		this.gatewayHeartbeat = null;
		this.gateway?.close();
		this.gateway = null;
		this.abortController?.abort();
		this.abortController = null;
		this.error = null;
		this.tokens.saveCursor(this.lastEventId);
		this.emitStatus();
	}
	async reconnect() {
		this.reconnectImmediately = true;
		this.gateway?.close();
		this.abortController?.abort();
		if (!this.running) this.start();
		this.emitStatus();
	}
	async restart() {
		this.reconnectImmediately = true;
		this.gateway?.close();
		this.abortController?.abort();
		if (!this.running && this.server.hasSession) this.start();
	}
	async loop() {
		try {
			await this.gatewayLoop();
		} catch (error) {
			if (!this.running) return;
			this.error = error instanceof Error ? error.message : "Gateway disconnected.";
			this.log("warn", `Gateway unavailable; falling back to SSE: ${this.error}`);
		}
		if (this.running) await this.sseLoop();
	}
	async gatewayLoop() {
		const Ctor = globalThis.WebSocket;
		if (!Ctor) throw new Error("WebSocket is unavailable in this Electron runtime.");
		const token = await this.server.accessTokenForRequest();
		if (!token) throw new Error("No authenticated session for gateway events.");
		const url = new URL("/gateway", this.server.baseUrl);
		url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
		const socket = new Ctor(url.toString());
		this.gateway = socket;
		this.gatewayReady = false;
		let heartbeatMs = 3e4;
		let readyResolve = null;
		let readyReject = null;
		let closeResolve = null;
		const readyPromise = new Promise((resolve, reject) => {
			readyResolve = resolve;
			readyReject = reject;
		});
		const closedPromise = new Promise((resolve) => {
			closeResolve = resolve;
		});
		const clearHeartbeat = () => {
			if (this.gatewayHeartbeat) clearInterval(this.gatewayHeartbeat);
			this.gatewayHeartbeat = null;
		};
		const fail = (error) => {
			readyReject?.(error);
			closeResolve?.();
		};
		socket.addEventListener("message", (message) => {
			let parsed;
			try {
				parsed = JSON.parse(String(message.data));
			} catch {
				return;
			}
			if (parsed.t === "HELLO") {
				heartbeatMs = Number(parsed.d?.heartbeat_interval ?? 3e4);
				return;
			}
			if (parsed.t === "READY") {
				this.gatewaySessionId = typeof parsed.d?.sessionId === "string" ? parsed.d.sessionId : this.gatewaySessionId;
				this.gatewayReady = true;
				this.error = null;
				this.emitStatus();
				readyResolve?.();
				clearHeartbeat();
				this.gatewayHeartbeat = setInterval(() => {
					if (this.gatewayReady) socket.send(JSON.stringify({ op: 1 }));
				}, heartbeatMs);
				this.gatewayHeartbeat.unref?.();
				return;
			}
			if (parsed.t === "INVALID_SESSION") {
				fail(/* @__PURE__ */ new Error("Gateway session expired."));
				return;
			}
			if (parsed.op !== 0 || !parsed.t) return;
			const id = typeof parsed.s === "number" ? parsed.s : null;
			if (id !== null) {
				this.lastEventId = Math.max(this.lastEventId, id);
				this.lastEventAt = (/* @__PURE__ */ new Date()).toISOString();
				this.tokens.saveCursor(this.lastEventId);
			}
			this.events.emit("event", {
				id,
				type: parsed.t,
				payload: parsed.d ?? {},
				createdAt: (/* @__PURE__ */ new Date()).toISOString()
			});
		});
		socket.addEventListener("error", () => fail(/* @__PURE__ */ new Error("Gateway connection failed.")));
		socket.addEventListener("close", () => {
			clearHeartbeat();
			this.gatewayReady = false;
			closeResolve?.();
		});
		await new Promise((resolve, reject) => {
			socket.addEventListener("open", () => resolve(), { once: true });
			socket.addEventListener("error", () => reject(/* @__PURE__ */ new Error("Gateway connection failed.")), { once: true });
		});
		const resume = this.gatewaySessionId && this.lastEventId > 0;
		socket.send(JSON.stringify({
			op: resume ? 3 : 2,
			d: resume ? {
				token,
				session_id: this.gatewaySessionId,
				seq: this.lastEventId
			} : { token }
		}));
		await Promise.race([readyPromise, new Promise((_, reject) => setTimeout(() => reject(/* @__PURE__ */ new Error("Gateway READY timed out.")), 8e3))]);
		this.reconnects = resume ? this.reconnects : this.reconnects;
		await closedPromise;
		if (this.running) throw new Error("Gateway closed.");
	}
	async sseLoop() {
		let backoff = 1e3;
		while (this.running) {
			let response = null;
			try {
				const token = await this.server.accessTokenForRequest();
				if (!token) throw new Error("No authenticated session for realtime events.");
				const controller = new AbortController();
				this.abortController = controller;
				const headers = {
					authorization: `Bearer ${token}`,
					accept: "text/event-stream",
					"cache-control": "no-cache"
				};
				if (this.lastEventId > 0) headers["last-event-id"] = String(this.lastEventId);
				response = await fetch(new URL("/v1/events", this.server.baseUrl), {
					headers,
					signal: controller.signal
				});
				if (response.status === 401) {
					await this.server.refresh();
					continue;
				}
				if (!response.ok || !response.body) throw new Error(`Realtime stream returned HTTP ${response.status}.`);
				this.error = null;
				backoff = 1e3;
				this.reconnectImmediately = false;
				this.emitStatus();
				const reader = response.body.getReader();
				const decoder = new TextDecoder();
				let buffer = "";
				while (this.running) {
					const { done, value } = await reader.read();
					if (done) break;
					buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
					let boundary = buffer.indexOf("\n\n");
					while (boundary >= 0) {
						const block = buffer.slice(0, boundary);
						buffer = buffer.slice(boundary + 2);
						const parsed = this.parseBlock(block);
						if (parsed) {
							if (parsed.id !== null) {
								this.lastEventId = Math.max(this.lastEventId, parsed.id);
								this.lastEventAt = (/* @__PURE__ */ new Date()).toISOString();
								this.tokens.saveCursor(this.lastEventId);
							}
							if (parsed.event !== "ready") this.events.emit("event", parsed.data);
						}
						boundary = buffer.indexOf("\n\n");
					}
				}
			} catch (error) {
				if (!this.running) break;
				if (error instanceof Error && error.name === "AbortError") {
					if (this.reconnectImmediately) {
						this.reconnectImmediately = false;
						continue;
					}
				}
				this.error = error instanceof Error ? error.message : "Realtime stream disconnected.";
				this.reconnects += 1;
				this.log("warn", `Realtime SSE disconnected: ${this.error}`);
				this.emitStatus();
			} finally {
				this.abortController = null;
				response = null;
			}
			if (!this.running) break;
			const jitter = Math.floor(Math.random() * 400);
			await new Promise((resolve) => setTimeout(resolve, (this.reconnectImmediately ? 0 : backoff) + jitter));
			this.reconnectImmediately = false;
			backoff = Math.min(3e4, Math.round(backoff * 1.7));
		}
		this.emitStatus();
	}
	parseBlock(block) {
		const lines = block.split("\n");
		let id = null;
		let event = "message";
		const dataLines = [];
		for (const line of lines) {
			if (!line || line.startsWith(":")) continue;
			const colon = line.indexOf(":");
			const field = colon === -1 ? line : line.slice(0, colon);
			const value = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
			if (field === "id") {
				const parsed = Number(value);
				if (Number.isFinite(parsed) && parsed > 0) id = parsed;
			} else if (field === "event") event = value;
			else if (field === "data") dataLines.push(value);
		}
		if (!dataLines.length) return null;
		try {
			return {
				id,
				event,
				data: JSON.parse(dataLines.join("\n"))
			};
		} catch {
			return null;
		}
	}
	dispose() {
		this.stop();
		this.server.events.off("refreshed", this.onRefresh);
		this.server.events.off("signed-out", this.onSignedOut);
		this.server.events.off("auth-expired", this.onSignedOut);
		this.events.removeAllListeners();
	}
};
// src/main/server/oauth.ts
function successPage() {
	return `<!doctype html><html><head><meta charset="utf-8"><title>RiftPilot signed in</title><style>body{margin:0;background:#070b14;color:#f4f1f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 10px;color:#ff8a8d}p{color:#a7aec1;line-height:1.6;font-size:14px}a{color:#ff8a8d}</style></head><body><main><h1>You're signed in.</h1><p>RiftPilot is opening in the desktop app. This browser tab can be closed.</p><p><a href="riftpilot://auth/success">Open RiftPilot</a></p></main><script>setTimeout(function(){try{window.close()}catch(e){}},350)<\/script></body></html>`;
}
function errorPage(message) {
	return `<!doctype html><html><head><meta charset="utf-8"><title>RiftPilot sign-in</title><style>body{margin:0;background:#070b14;color:#f4f1f7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Arial,sans-serif;display:grid;place-items:center;height:100vh}main{max-width:420px;padding:32px;text-align:center}h1{font-size:22px;margin:0 0 10px;color:#ff8a8d}p{color:#a7aec1;line-height:1.6;font-size:14px}</style></head><body><main><h1>Sign-in could not complete.</h1><p>${message}</p></main></body></html>`;
}
var GoogleOAuthClient = class {
	server;
	log;
	onAuthenticated;
	pending = null;
	constructor(server, log, onAuthenticated) {
		this.server = server;
		this.log = log;
		this.onAuthenticated = onAuthenticated;
	}
	async signIn() {
		if (this.pending) throw new Error("Google sign-in is already in progress.");
		if (!(await this.server.serverConfigOrFetch(true)).googleEnabled) throw new Error("Google sign-in is not configured on the RiftPilot backend. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI, then restart the API.");
		const state = (0, node_crypto.randomBytes)(32).toString("base64url");
		const loopback = (0, node_http.createServer)((request, response) => {
			this.handleLoopback(request, response, state);
		});
		await new Promise((resolve, reject) => {
			loopback.once("error", reject);
			loopback.listen(0, "127.0.0.1", () => resolve());
		});
		loopback.unref();
		const address = loopback.address();
		if (!address || typeof address === "string") {
			loopback.close();
			throw new Error("Could not open the local Google sign-in callback.");
		}
		const returnUri = `http://127.0.0.1:${address.port}/callback`;
		const startUrl = new URL("/v1/auth/google/start", this.server.baseUrl);
		startUrl.searchParams.set("return_uri", returnUri);
		startUrl.searchParams.set("state", state);
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				const pending = this.pending;
				this.pending = null;
				pending?.server.close();
				pending?.reject(/* @__PURE__ */ new Error("Google sign-in timed out. Start it again from RiftPilot."));
			}, 3e5);
			timer.unref?.();
			const pending = {
				state,
				resolve,
				reject,
				timer,
				server: loopback
			};
			this.pending = pending;
			this.log("info", "Opening Google sign-in in the system browser");
			electron.shell.openExternal(startUrl.toString()).catch((error) => {
				if (this.pending !== pending) return;
				this.finish(pending, error instanceof Error ? error : new Error(String(error)));
			});
		});
	}
	/** Handles a code delivered through the OS deep link when that return path is used. */
	async handleCallback(rawUrl) {
		let parsed;
		try {
			parsed = new URL(rawUrl);
		} catch {
			return false;
		}
		if (parsed.protocol !== "riftpilot:" || parsed.hostname !== "auth" || parsed.pathname !== "/callback") return false;
		const pending = this.pending;
		if (!pending) {
			this.log("warn", "Ignored Google callback without a pending desktop sign-in.");
			return true;
		}
		if (parsed.searchParams.get("state") !== pending.state) {
			this.log("warn", "Ignored Google deep-link callback with a mismatched state.");
			return true;
		}
		await this.complete(pending, parsed.searchParams.get("code"), parsed.searchParams.get("error"), parsed.searchParams.get("error_description"));
		return true;
	}
	async handleLoopback(request, response, expectedState) {
		const pending = this.pending;
		const url = new URL(request.url ?? "/", "http://127.0.0.1");
		if (request.method !== "GET" || url.pathname !== "/callback" || !pending || pending.state !== expectedState) {
			response.writeHead(400, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store"
			});
			response.end(errorPage("This sign-in link is no longer valid. Start again from RiftPilot."));
			return;
		}
		if (url.searchParams.get("state") !== expectedState) {
			response.writeHead(400, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store"
			});
			response.end(errorPage("The sign-in state did not match. Start again from RiftPilot."));
			return;
		}
		const error = url.searchParams.get("error");
		if (error) {
			response.writeHead(400, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store"
			});
			response.end(errorPage(url.searchParams.get("error_description") || "Google cancelled the sign-in."));
			await this.complete(pending, null, error, url.searchParams.get("error_description"));
			return;
		}
		const code = url.searchParams.get("code");
		if (!code) {
			response.writeHead(400, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store"
			});
			response.end(errorPage("The backend did not return a sign-in code."));
			await this.complete(pending, null, null, null);
			return;
		}
		response.writeHead(200, {
			"content-type": "text/html; charset=utf-8",
			"cache-control": "no-store"
		});
		response.end(successPage());
		await this.complete(pending, code, null, null);
	}
	async complete(pending, code, oauthError, description) {
		if (oauthError) {
			this.finish(pending, /* @__PURE__ */ new Error(`Google sign-in failed: ${description || oauthError}`));
			return;
		}
		if (!code) {
			this.finish(pending, /* @__PURE__ */ new Error("The backend did not return a desktop handoff code."));
			return;
		}
		try {
			const result = await this.server.exchangeDesktopCode(code);
			this.finish(pending, null, result);
			this.onAuthenticated?.(result);
		} catch (error) {
			this.finish(pending, error instanceof Error ? error : new Error(String(error)));
		}
	}
	finish(pending, error, auth) {
		if (this.pending === pending) this.pending = null;
		clearTimeout(pending.timer);
		pending.server.close();
		if (error) pending.reject(error);
		else if (auth) pending.resolve(auth);
	}
};
// src/main/platform/parsers.ts
function parsePsOutput(stdout) {
	return stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
		const match = line.match(/^(\d+)\s+(\S+)(?:\s+(.*))?$/);
		if (!match) return null;
		return {
			pid: Number(match[1]),
			name: match[2] ?? "",
			commandLine: match[3] ?? ""
		};
	}).filter((record) => Boolean(record));
}
function parsePowerShellOutput(stdout) {
	const trimmed = stdout.trim();
	if (!trimmed) return [];
	let parsed;
	try {
		parsed = JSON.parse(trimmed);
	} catch {
		return [];
	}
	return (Array.isArray(parsed) ? parsed : [parsed]).map((row) => {
		if (!row || typeof row !== "object") return null;
		const value = row;
		const name = typeof value.Name === "string" ? value.Name : "";
		if (!name) return null;
		return {
			pid: typeof value.ProcessId === "number" ? value.ProcessId : null,
			name,
			commandLine: typeof value.CommandLine === "string" ? value.CommandLine : ""
		};
	}).filter((record) => Boolean(record));
}
// src/main/platform/index.ts
var execFileAsync = (0, node_util.promisify)(node_child_process.execFile);
function psCommand() {
	return {
		file: "/bin/ps",
		args: ["-axo", "pid=,comm=,args="]
	};
}
function powershellCommand() {
	return {
		file: "powershell.exe",
		args: [
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			"Get-CimInstance Win32_Process | Select-Object ProcessId,Name,CommandLine | ConvertTo-Json -Compress"
		]
	};
}
function defaultLockfiles(platform, home, env) {
	const manual = env.LCU_LOCKFILE_PATH?.trim();
	const values = manual ? [manual] : [];
	if (platform === "win32") values.push(node_path.default.join("C:\\Riot Games", "League of Legends", "lockfile"), node_path.default.join("C:\\ProgramData", "Riot Games", "Metadata", "League of Legends", "lockfile"), node_path.default.join("C:\\ProgramData", "Riot Games", "Metadata", "Riot Client", "lockfile"), node_path.default.join(env.LOCALAPPDATA ?? node_path.default.join(home, "AppData", "Local"), "Riot Games", "League of Legends", "lockfile"));
	else if (platform === "darwin") values.push("/Applications/League of Legends.app/Contents/LoL/lockfile", "/Users/Shared/Riot Games/Metadata/League of Legends/lockfile", "/Users/Shared/Riot Games/Metadata/Riot Client/lockfile", node_path.default.join(home, "Library", "Application Support", "Riot Games", "League of Legends", "lockfile"));
	else values.push(node_path.default.join(home, "Games", "league-of-legends", "lockfile"), "/opt/league-of-legends/lockfile");
	return Array.from(new Set(values)).filter((value) => value.length > 0);
}
function defaultInstallHints(platform, exists) {
	if (platform === "win32") return [{
		label: "Riot Client",
		path: node_path.default.join("C:\\Riot Games", "Riot Client", "RiotClientServices.exe")
	}, {
		label: "League Client",
		path: node_path.default.join("C:\\Riot Games", "League of Legends", "LeagueClient.exe")
	}].filter((candidate) => exists(candidate.path)).map((candidate) => candidate.label);
	if (platform === "darwin") return [
		{
			label: "League of Legends",
			path: "/Applications/League of Legends.app"
		},
		{
			label: "League of Legends",
			path: "/Users/Shared/Riot Games/Metadata/League of Legends"
		},
		{
			label: "Riot Client",
			path: "/Applications/Riot Client.app"
		},
		{
			label: "Riot Client",
			path: "/Users/Shared/Riot Games/Riot Client.app"
		}
	].filter((candidate) => exists(candidate.path)).map((candidate) => candidate.label);
	return [];
}
function createPlatformAdapter(dependencies = {}) {
	const platform = dependencies.platform ?? process.platform;
	const execute = dependencies.exec ?? ((file, args, options) => execFileAsync(file, args, options));
	const exists = dependencies.exists ?? ((candidate) => node_fs.default.existsSync(candidate));
	const env = dependencies.env ?? process.env;
	const home = dependencies.home ?? node_os.default.homedir();
	if (platform === "win32") {
		const command = powershellCommand();
		return {
			id: platform,
			async listProcesses() {
				try {
					const { stdout } = await execute(command.file, command.args, {
						timeout: 8e3,
						windowsHide: true,
						maxBuffer: 2097152
					});
					return parsePowerShellOutput(stdout);
				} catch (error) {
					console.error("[platform] process discovery failed:", error instanceof Error ? error.message : String(error));
					return [];
				}
			},
			installHints: () => defaultInstallHints(platform, exists),
			lockfileCandidates: () => defaultLockfiles(platform, home, env),
			pathExists: (candidate) => exists(candidate)
		};
	}
	const command = psCommand();
	return {
		id: platform,
		async listProcesses() {
			try {
				const { stdout } = await execute(command.file, command.args, {
					timeout: 6e3,
					windowsHide: true,
					maxBuffer: 1048576
				});
				return parsePsOutput(stdout);
			} catch (error) {
				console.error("[platform] process discovery failed:", error instanceof Error ? error.message : String(error));
				return [];
			}
		},
		installHints: () => defaultInstallHints(platform, exists),
		lockfileCandidates: () => defaultLockfiles(platform, home, env),
		pathExists: (candidate) => exists(candidate)
	};
}
// src/main/bridge/process-detector.ts
var RIOT_PATTERNS = [/riotclientservices/i, /riot\s*client/i];
var LEAGUE_PATTERNS = [
	/leagueclientux/i,
	/leagueclient/i,
	/league of legends/i
];
var ProcessDetector = class {
	platform;
	constructor(platform = createPlatformAdapter()) {
		this.platform = platform;
	}
	async detect() {
		const records = await this.platform.listProcesses();
		const unique = Array.from(new Set(records.map((record) => `${record.name} ${record.commandLine}`.trim()))).slice(0, 40).filter((name) => [...RIOT_PATTERNS, ...LEAGUE_PATTERNS].some((pattern) => pattern.test(name)));
		const lockfiles = this.platform.lockfileCandidates().filter((candidate) => this.platform.pathExists(candidate));
		const leagueLockfile = lockfiles.some((candidate) => /league of legends/i.test(candidate));
		return {
			riotClientDetected: lockfiles.some((candidate) => /riot client/i.test(candidate)) || unique.some((name) => RIOT_PATTERNS.some((pattern) => pattern.test(name))),
			leagueClientDetected: leagueLockfile || unique.some((name) => LEAGUE_PATTERNS.some((pattern) => pattern.test(name))),
			checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
			platform: this.platform.id,
			processes: unique.slice(0, 20),
			installHints: this.platform.installHints()
		};
	}
};
// src/main/bridge/index.ts
var EMPTY_PROCESS = () => ({
	riotClientDetected: false,
	leagueClientDetected: false,
	checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
	platform: process.platform,
	processes: [],
	installHints: []
});
var LocalBridge = class {
	server;
	realtime;
	appVersion;
	log;
	detector;
	events = new node_events.EventEmitter();
	processSnapshot = EMPTY_PROCESS();
	health = {
		ok: false,
		latencyMs: 0,
		error: "Not checked yet"
	};
	lastSyncAt = null;
	lastError = null;
	eventsLog = [];
	timer = null;
	refreshing = false;
	recent = /* @__PURE__ */ new Map();
	constructor(server, realtime, appVersion, log, detector = new ProcessDetector()) {
		this.server = server;
		this.realtime = realtime;
		this.appVersion = appVersion;
		this.log = log;
		this.detector = detector;
	}
	adapters() {
		const sse = this.realtime.status();
		return [
			{
				id: "backend-api",
				name: "RiftPilot API",
				state: this.health.ok ? "healthy" : "error",
				detail: this.health.ok ? `${this.health.latencyMs}ms round trip` : this.health.error ?? "Unreachable",
				requiresApproval: false
			},
			{
				id: "sse-stream",
				name: "Realtime SSE",
				state: this.server.hasSession ? sse.connected ? "healthy" : sse.error ? "error" : "available" : "not_configured",
				detail: this.server.hasSession ? sse.connected ? "Event stream connected" : sse.error ?? "Connecting" : "Sign in to open the event stream",
				requiresApproval: false
			},
			{
				id: "riot-client-process",
				name: "Local Riot process detector",
				state: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? "healthy" : "not_detected",
				detail: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? "A Riot or League process is visible." : "No Riot or League process detected.",
				requiresApproval: false
			},
			{
				id: "official-riot-api",
				name: "Official Riot API",
				state: this.server.currentServerConfig?.riotEnabled ? "available" : "not_configured",
				detail: this.server.currentServerConfig?.riotEnabled ? "Server-side Riot API key configured. Account ownership is unverified without Riot Sign-On." : "No Riot developer key configured on the backend.",
				requiresApproval: true
			},
			{
				id: "data-dragon",
				name: "Data Dragon",
				state: this.health.ok ? "available" : "error",
				detail: this.health.ok ? "Live static data is served by the backend cache." : "Backend unreachable.",
				requiresApproval: false
			},
			{
				id: "league-client-local",
				name: "Local match session",
				state: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? "available" : "not_detected",
				detail: this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected ? "Riot Client is running. No live match session is attached." : "No local session.",
				requiresApproval: false
			}
		];
	}
	state() {
		const sse = this.realtime.status();
		const signedIn = this.server.hasSession;
		return {
			mode: this.health.ok ? "API" : "OFFLINE",
			connected: this.health.ok && signedIn,
			api: {
				reachable: this.health.ok,
				latencyMs: this.health.ok ? this.health.latencyMs : null,
				sseConnected: sse.connected,
				serverUrl: this.server.baseUrl,
				error: this.health.error ?? sse.error
			},
			process: {
				...this.processSnapshot,
				processes: [...this.processSnapshot.processes],
				installHints: [...this.processSnapshot.installHints]
			},
			adapters: this.adapters(),
			lastSyncAt: this.lastSyncAt,
			lastError: this.lastError ?? this.health.error ?? sse.error,
			updatedAt: (/* @__PURE__ */ new Date()).toISOString()
		};
	}
	getEvents(limit = 200) {
		return this.eventsLog.slice(0, Math.max(1, Math.min(300, limit))).map((event) => ({ ...event }));
	}
	subscribe(listener) {
		this.events.on("state", listener);
		return () => this.events.off("state", listener);
	}
	broadcast() {
		this.events.emit("state", this.state());
	}
	addEvent(type, level, message) {
		const key = `${type}:${message}`;
		const now = Date.now();
		if ((this.recent.get(key) ?? 0) > now - 5e3) return;
		this.recent.set(key, now);
		const event = {
			id: (0, node_crypto.randomUUID)(),
			type,
			timestamp: new Date(now).toISOString(),
			level,
			message
		};
		this.eventsLog.unshift(event);
		this.eventsLog = this.eventsLog.slice(0, 300);
		if (level === "error") this.lastError = message;
		this.broadcast();
	}
	async refresh() {
		if (this.refreshing) return this.state();
		this.refreshing = true;
		try {
			const [processSnapshot, health] = await Promise.all([this.detector.detect(), this.server.health()]);
			const processWasVisible = this.processSnapshot.riotClientDetected || this.processSnapshot.leagueClientDetected;
			const processNowVisible = processSnapshot.riotClientDetected || processSnapshot.leagueClientDetected;
			this.processSnapshot = processSnapshot;
			this.health = health;
			if (health.ok) this.lastError = null;
			else this.lastError = health.error;
			if (processNowVisible && !processWasVisible) this.addEvent("CLIENT_PROCESS_DETECTED", "info", "A local Riot process was detected. No session was inferred.");
			else if (!processNowVisible && processWasVisible) this.addEvent("CLIENT_DISCONNECTED", "info", "Local Riot process is no longer detected.");
			if (!health.ok) this.addEvent("SYNC_FAILED", "warning", `Backend health check failed: ${health.error}`);
			this.broadcast();
			return this.state();
		} finally {
			this.refreshing = false;
		}
	}
	noteSync() {
		this.lastSyncAt = (/* @__PURE__ */ new Date()).toISOString();
		this.addEvent("SYNC_OK", "success", "Riot data sync completed.");
		this.broadcast();
	}
	noteError(message) {
		this.addEvent("SYNC_FAILED", "error", message);
	}
	diagnosticsText() {
		const state = this.state();
		const sse = this.realtime.status();
		return [
			"RiftPilot sanitized diagnostics",
			"==============================",
			`Generated: ${(/* @__PURE__ */ new Date()).toISOString()}`,
			`App version: ${this.appVersion}`,
			`Backend: ${state.api.serverUrl}`,
			`Backend reachable: ${state.api.reachable ? "yes" : "no"}`,
			`Backend latency: ${state.api.latencyMs ?? "unavailable"}ms`,
			`SSE connected: ${state.api.sseConnected ? "yes" : "no"}`,
			`SSE last event id: ${sse.lastEventId}`,
			`SSE reconnects: ${sse.reconnects}`,
			`Riot API configured: ${this.server.currentServerConfig?.riotEnabled ? "yes" : "no"}`,
			`Riot process detected: ${state.process.riotClientDetected ? "yes" : "no"}`,
			`League process detected: ${state.process.leagueClientDetected ? "yes" : "no"}`,
			`Process check: ${state.process.checkedAt}`,
			"",
			"Adapters",
			"--------",
			...state.adapters.map((adapter) => `${adapter.name}: ${adapter.state} — ${adapter.detail}`),
			"",
			"Recent events",
			"-------------",
			...this.getEvents(100).map((event) => `${event.timestamp} ${event.level.toUpperCase()} ${event.type} ${event.message}`),
			"",
			"Redaction: no access tokens, refresh tokens, cookies, API keys, or raw client responses are included."
		].join("\n");
	}
	start() {
		if (this.timer) return;
		this.refresh();
		this.timer = setInterval(() => {
			this.refresh().catch((error) => this.log("warn", `Bridge refresh failed: ${error instanceof Error ? error.message : String(error)}`));
		}, 15e3);
		this.timer.unref?.();
	}
	dispose() {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
		this.events.removeAllListeners();
	}
};
// src/main/ipc/schemas.ts
var id = zod.z.string().uuid();
var optionalId = zod.z.string().uuid().optional();
var role = zod.z.enum([
	"TOP",
	"JUNGLE",
	"MID",
	"ADC",
	"SUPPORT"
]);
var logoutSchema = zod.z.object({ allDevices: zod.z.boolean().optional() });
var updateProfileSchema = zod.z.object({
	displayName: zod.z.string().trim().min(1).max(40).optional(),
	bio: zod.z.string().max(280).optional(),
	status: zod.z.enum([
		"online",
		"idle",
		"dnd",
		"offline"
	]).optional(),
	customStatus: zod.z.string().max(80).optional(),
	preferredRoles: zod.z.array(role).max(5).optional(),
	favoriteChampions: zod.z.array(zod.z.string().trim().min(1).max(40)).max(8).optional(),
	privacy: zod.z.object({
		publicProfile: zod.z.boolean().optional(),
		showPresence: zod.z.boolean().optional(),
		showRiotRank: zod.z.boolean().optional(),
		allowFriendRequests: zod.z.boolean().optional()
	}).optional(),
	preferences: zod.z.object({
		density: zod.z.enum(["comfortable", "compact"]).optional(),
		reduceMotion: zod.z.boolean().optional(),
		showRiotActivity: zod.z.boolean().optional(),
		shareMatchHistory: zod.z.boolean().optional(),
		desktopNotifications: zod.z.boolean().optional(),
		notificationSound: zod.z.boolean().optional(),
		mentionsOnly: zod.z.boolean().optional(),
		theme: zod.z.enum(["rift-arcade", "rift-dark"]).optional()
	}).optional()
});
var avatarSchema = zod.z.object({
	data: zod.z.string().min(100).max(6e6),
	contentType: zod.z.enum([
		"image/png",
		"image/jpeg",
		"image/webp"
	])
});
var sessionIdSchema = zod.z.object({ sessionId: id });
zod.z.object({ id });
var riotLinkSchema = zod.z.object({
	gameName: zod.z.string().trim().min(1).max(32),
	tagLine: zod.z.string().trim().min(2).max(8),
	region: zod.z.enum([
		"NA",
		"EUW",
		"EUNE",
		"KR",
		"BR",
		"JP",
		"OCE",
		"TR",
		"RU",
		"LAN",
		"LAS"
	])
});
var accountIdSchema = zod.z.object({ accountId: id });
var matchIdSchema = zod.z.object({ matchId: zod.z.string().min(3).max(80) });
var matchesSchema = zod.z.object({
	accountId: id,
	limit: zod.z.number().int().min(1).max(50).optional(),
	offset: zod.z.number().int().min(0).max(5e3).optional()
});
var eventsLimitSchema = zod.z.object({ limit: zod.z.number().int().min(1).max(300).optional() });
var searchUsersSchema = zod.z.object({ query: zod.z.string().trim().max(40) });
var addFriendSchema = zod.z.object({
	userId: optionalId,
	handle: zod.z.string().trim().min(2).max(24).optional()
}).refine((value) => Boolean(value.userId) !== Boolean(value.handle), { message: "Provide either a user id or a handle." });
var requestIdSchema = zod.z.object({ requestId: id });
var friendIdSchema = zod.z.object({ friendId: id });
var directConversationSchema = zod.z.object({ userId: id });
var conversationIdSchema = zod.z.object({ conversationId: id });
var channelIdSchema = zod.z.object({ channelId: id });
var messagesSchema = zod.z.object({
	conversationId: id,
	before: zod.z.string().datetime().optional(),
	limit: zod.z.number().int().min(1).max(100).optional()
});
var attachmentSchema = zod.z.object({
	id: zod.z.string().max(80),
	url: zod.z.string().url().max(2e3),
	name: zod.z.string().trim().min(1).max(120),
	contentType: zod.z.enum([
		"image/png",
		"image/jpeg",
		"image/webp",
		"image/gif"
	]),
	kind: zod.z.enum([
		"image",
		"gif",
		"sticker"
	]),
	width: zod.z.number().int().positive().optional(),
	height: zod.z.number().int().positive().optional()
});
var sendMessageSchema = zod.z.object({
	conversationId: id,
	body: zod.z.string().max(4e3).default(""),
	clientNonce: zod.z.string().trim().min(8).max(80).regex(/^[a-zA-Z0-9_-]+$/).optional(),
	attachments: zod.z.array(attachmentSchema).max(4).optional(),
	replyToId: id.optional(),
	expiresInSeconds: zod.z.number().int().min(60).max(604800).optional(),
	stickerId: zod.z.string().trim().max(40).optional()
}).refine((value) => value.body.trim().length > 0 || (value.attachments?.length ?? 0) > 0 || Boolean(value.stickerId), "Send a message or an attachment.");
var uploadAttachmentSchema = zod.z.object({
	data: zod.z.string().min(100).max(8e6),
	contentType: zod.z.enum([
		"image/png",
		"image/jpeg",
		"image/webp",
		"image/gif"
	])
});
var editMessageSchema = zod.z.object({
	messageId: id,
	body: zod.z.string().min(1).max(4e3)
});
var deleteMessageSchema = zod.z.object({ messageId: id });
var markReadSchema = zod.z.object({ conversationId: id });
var communityIdSchema = zod.z.object({ communityId: id });
var createCommunitySchema = zod.z.object({
	name: zod.z.string().trim().min(3).max(40),
	tag: zod.z.string().trim().min(2).max(5),
	description: zod.z.string().trim().max(160),
	visibility: zod.z.enum(["public", "private"]).optional()
});
var createChannelSchema = zod.z.object({
	communityId: id,
	name: zod.z.string().trim().min(2).max(40),
	topic: zod.z.string().trim().max(160).optional(),
	kind: zod.z.enum([
		"text",
		"announcement",
		"voice"
	]).optional(),
	private: zod.z.boolean().optional(),
	badge: zod.z.string().trim().max(24).optional(),
	badgeColor: zod.z.enum([
		"violet",
		"teal",
		"rose",
		"gold",
		"blue"
	]).optional()
});
var updateChannelSchema = zod.z.object({
	communityId: id,
	channelId: id,
	name: zod.z.string().trim().min(3).max(40).optional(),
	topic: zod.z.string().trim().max(160).optional(),
	private: zod.z.boolean().optional(),
	badge: zod.z.string().trim().max(24).optional(),
	badgeColor: zod.z.enum([
		"violet",
		"teal",
		"rose",
		"gold",
		"blue"
	]).optional()
});
var channelIconSchema = zod.z.object({
	communityId: id,
	channelId: id,
	data: zod.z.string().min(100).max(4e6),
	contentType: zod.z.enum([
		"image/png",
		"image/jpeg",
		"image/webp"
	])
});
var searchMessagesSchema = zod.z.object({
	conversationId: id,
	query: zod.z.string().trim().min(2).max(100)
});
var reactionSchema = zod.z.object({
	messageId: id,
	emoji: zod.z.string().trim().min(1).max(16)
});
var pinMessageSchema = zod.z.object({
	messageId: id,
	pinned: zod.z.boolean()
});
var typingSchema = zod.z.object({ conversationId: id });
var channelMemberSchema = zod.z.object({
	communityId: id,
	channelId: id
});
var channelMemberTargetSchema = zod.z.object({
	communityId: id,
	channelId: id,
	userId: id
});
var webhookSchema = zod.z.object({
	communityId: id,
	channelId: id
});
var banSchema = zod.z.object({
	communityId: id,
	userId: id,
	reason: zod.z.string().trim().max(500).default(""),
	expiresInHours: zod.z.number().int().min(1).max(2160).optional()
});
var unbanSchema = zod.z.object({
	communityId: id,
	userId: id
});
var createWebhookSchema = zod.z.object({
	communityId: id,
	channelId: id,
	name: zod.z.string().trim().min(1).max(80)
});
var deleteWebhookSchema = zod.z.object({
	communityId: id,
	channelId: id,
	webhookId: id
});
var createInviteSchema = zod.z.object({
	communityId: id,
	channelId: id,
	email: zod.z.string().trim().email().max(200).optional(),
	maxUses: zod.z.number().int().min(1).max(100).optional(),
	expiresInHours: zod.z.number().int().min(1).max(168).optional()
});
var revokeInviteSchema = zod.z.object({
	communityId: id,
	channelId: id,
	inviteId: id
});
var acceptInviteSchema = zod.z.object({ token: zod.z.string().min(16).max(200) });
var deleteChannelSchema = zod.z.object({
	communityId: id,
	channelId: id
});
var analysisReportSchema = zod.z.object({
	accountId: id,
	style: zod.z.enum(["concise", "detailed"]).optional()
});
var analysisAskSchema = zod.z.object({
	accountId: id,
	question: zod.z.string().trim().min(1).max(500)
});
var presetInputSchema = zod.z.object({
	id: optionalId,
	championId: zod.z.string().trim().min(1).max(40),
	role,
	name: zod.z.string().trim().min(2).max(60),
	primaryTree: zod.z.string().trim().min(1).max(40),
	secondaryTree: zod.z.string().trim().min(1).max(40),
	primarySelections: zod.z.array(zod.z.string().max(80)).max(8),
	secondarySelections: zod.z.array(zod.z.string().max(80)).max(8),
	shards: zod.z.array(zod.z.string().max(80)).max(3),
	summonerSpells: zod.z.array(zod.z.string().max(40)).max(2),
	isFavorite: zod.z.boolean().optional()
});
var presetIdSchema = zod.z.object({ presetId: id });
var openExternalSchema = zod.z.object({ url: zod.z.string().url().max(2e3) });
var voiceChannelSchema = zod.z.object({
	communityId: id,
	channelId: id
});
var voiceSignalSchema = zod.z.object({
	communityId: id,
	channelId: id,
	toUserId: id,
	signalType: zod.z.enum([
		"offer",
		"answer",
		"candidate"
	]),
	data: zod.z.unknown()
});
var notificationSchema = zod.z.object({
	title: zod.z.string().trim().min(1).max(120),
	body: zod.z.string().trim().max(500),
	target: zod.z.string().trim().max(500),
	silent: zod.z.boolean().optional()
});
var clipboardSchema = zod.z.object({ text: zod.z.string().max(2e5) });
// src/main/ipc/index.ts
function sessionFromBackend(bootstrap) {
	const current = bootstrap.sessions.find((session) => session.current) ?? bootstrap.sessions[0];
	return {
		user: bootstrap.user,
		riotAccounts: bootstrap.riotAccounts,
		activeRiotAccountId: bootstrap.activeRiotAccountId,
		expiresAt: current?.expiresAt ?? new Date(Date.now() + 864e5).toISOString()
	};
}
function registerIpcHandlers(deps) {
	const { serverClient, oauth, realtime, bridge, cacheStore, getWindow, appVersion, packaged } = deps;
	let gameDataCache = null;
	const send = (channel, payload) => {
		const window = getWindow();
		if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
	};
	const trusted = (event) => {
		const window = getWindow();
		if (!window || event.sender.id !== window.webContents.id) throw new Error("Untrusted IPC sender.");
		const url = event.senderFrame?.url ?? "";
		const devUrl = process.env.ELECTRON_RENDERER_URL ?? "";
		if (!(devUrl && url.startsWith(devUrl)) && !url.startsWith("file://")) throw new Error("Untrusted IPC frame.");
	};
	const authError = (error) => {
		if (error instanceof BackendError) {
			if (error.status === 401 || error.code === "session_revoked" || error.code === "invalid_access_token") {
				serverClient.clearSession(false);
				realtime.stop();
				send("auth:expired", { code: error.code });
			}
			return new Error(error.message);
		}
		return error instanceof Error ? error : /* @__PURE__ */ new Error("Something went wrong.");
	};
	const handle = (channel, handler) => {
		electron.ipcMain.handle(channel, async (event, payload) => {
			trusted(event);
			try {
				return await handler(payload);
			} catch (error) {
				throw authError(error);
			}
		});
	};
	const fetchBootstrap = async () => {
		return serverClient.request("/v1/bootstrap");
	};
	const startSessionServices = async () => {
		realtime.start();
		await bridge.refresh();
	};
	const cacheUserSchema = zod.z.object({ userId: zod.z.string().uuid() });
	const cacheSaveSchema = zod.z.object({
		userId: zod.z.string().uuid(),
		payload: zod.z.string().max(4e6)
	});
	handle("cache:available", async () => cacheStore.isAvailable());
	handle("cache:load", async (payload) => cacheStore.load(cacheUserSchema.parse(payload).userId));
	handle("cache:save", async (payload) => {
		const input = cacheSaveSchema.parse(payload);
		return cacheStore.save(input.userId, input.payload);
	});
	handle("cache:clear", async (payload) => {
		if (payload === void 0 || payload === null) {
			cacheStore.clear();
			return true;
		}
		cacheStore.clear(cacheUserSchema.parse(payload).userId);
		return true;
	});
	handle("app:info", async () => {
		let config = null;
		try {
			config = await serverClient.serverConfigOrFetch();
			serverClient.apply(config);
		} catch {
			config = serverClient.currentServerConfig;
		}
		return {
			version: appVersion,
			platform: process.platform,
			packaged,
			riotApiConfigured: Boolean(config?.riotEnabled),
			aiConfigured: false,
			backendUrl: serverClient.baseUrl,
			googleConfigured: Boolean(config?.googleEnabled)
		};
	});
	handle("app:bootstrap", async () => {
		let config = null;
		try {
			config = await serverClient.serverConfigOrFetch(true);
			serverClient.apply(config);
		} catch {
			config = serverClient.currentServerConfig;
		}
		let backendBootstrap = null;
		try {
			if (!serverClient.hasSession && serverClient.hasStoredSession()) {
				if (!await serverClient.restore()) backendBootstrap = null;
			}
			if (serverClient.hasSession) {
				backendBootstrap = await fetchBootstrap();
				await startSessionServices();
			}
		} catch {
			backendBootstrap = null;
		}
		await bridge.refresh();
		return {
			session: backendBootstrap ? sessionFromBackend(backendBootstrap) : null,
			bridge: bridge.state(),
			stats: {
				friendsOnline: backendBootstrap?.onlineFriends ?? 0,
				unreadMessages: backendBootstrap?.unreadMessages ?? 0,
				lastSyncAt: backendBootstrap?.riotAccounts.find((account) => account.isActive)?.lastSyncedAt ?? null
			},
			server: config
		};
	});
	handle("app:server-config", async () => {
		const config = await serverClient.serverConfigOrFetch(true);
		serverClient.apply(config);
		return config;
	});
	handle("app:server-health", async () => {
		return await serverClient.health();
	});
	handle("app:open-external", async (payload) => {
		const { url } = openExternalSchema.parse(payload);
		const parsed = new URL(url);
		if (parsed.protocol !== "https:") throw new Error("Only secure external links are allowed.");
		if (!(/* @__PURE__ */ new Set([
			"leagueoflegends.com",
			"www.leagueoflegends.com",
			"support-leagueoflegends.riotgames.com",
			"www.riotgames.com",
			"op.gg",
			"www.op.gg",
			"discord.gg",
			"discord.com"
		])).has(parsed.hostname)) throw new Error("That external host is not allowed.");
		await electron.shell.openExternal(parsed.toString());
	});
	handle("auth:google", async () => {
		await oauth.signIn();
		const backendBootstrap = await fetchBootstrap();
		await startSessionServices();
		return sessionFromBackend(backendBootstrap);
	});
	handle("auth:restore", async () => {
		if (!(serverClient.hasSession || await serverClient.restore())) return null;
		const backendBootstrap = await fetchBootstrap();
		await startSessionServices();
		return sessionFromBackend(backendBootstrap);
	});
	handle("auth:logout", async (payload) => {
		const { allDevices } = logoutSchema.parse(payload ?? {});
		await serverClient.clearSession(true, Boolean(allDevices));
		realtime.stop();
		await bridge.refresh();
	});
	handle("auth:update-profile", async (payload) => {
		const input = updateProfileSchema.parse(payload);
		return serverClient.request("/v1/me", {
			method: "PATCH",
			body: input
		});
	});
	handle("auth:upload-avatar", async (payload) => {
		const input = avatarSchema.parse(payload);
		return serverClient.request("/v1/me/avatar", {
			method: "PUT",
			body: input
		});
	});
	handle("auth:delete-account", async () => {
		await serverClient.request("/v1/me", { method: "DELETE" });
		realtime.stop();
		await serverClient.clearSession(false);
		await bridge.refresh();
	});
	handle("auth:sessions", async () => serverClient.request("/v1/auth/sessions"));
	handle("auth:revoke-session", async (payload) => {
		const { sessionId } = sessionIdSchema.parse(payload);
		await serverClient.request(`/v1/auth/sessions/${sessionId}`, { method: "DELETE" });
	});
	handle("auth:backend-bootstrap", async () => fetchBootstrap());
	handle("riot:accounts", async () => serverClient.request("/v1/riot/accounts"));
	handle("riot:link", async (payload) => {
		const input = riotLinkSchema.parse(payload);
		return serverClient.request("/v1/riot/accounts/link", {
			method: "POST",
			body: input
		});
	});
	handle("riot:remove", async (payload) => {
		const { accountId } = accountIdSchema.parse(payload);
		await serverClient.request(`/v1/riot/accounts/${accountId}`, { method: "DELETE" });
	});
	handle("riot:set-active", async (payload) => {
		const { accountId } = accountIdSchema.parse(payload);
		return serverClient.request(`/v1/riot/accounts/${accountId}/activate`, { method: "POST" });
	});
	handle("riot:sync", async (payload) => {
		const { accountId } = accountIdSchema.parse(payload);
		try {
			const result = await serverClient.request(`/v1/riot/accounts/${accountId}/sync`, { method: "POST" });
			bridge.noteSync();
			return result;
		} catch (error) {
			bridge.noteError(error instanceof Error ? error.message : "Riot sync failed.");
			throw error;
		}
	});
	handle("riot:matches", async (payload) => {
		const input = matchesSchema.parse(payload);
		const params = new URLSearchParams();
		if (input.limit) params.set("limit", String(input.limit));
		if (input.offset) params.set("offset", String(input.offset));
		return serverClient.request(`/v1/riot/accounts/${input.accountId}/matches?${params.toString()}`);
	});
	handle("riot:match", async (payload) => {
		const { matchId } = matchIdSchema.parse(payload);
		return serverClient.request(`/v1/riot/matches/${encodeURIComponent(matchId)}`);
	});
	handle("riot:champion-performance", async (payload) => {
		const { accountId } = accountIdSchema.parse(payload);
		return serverClient.request(`/v1/riot/accounts/${accountId}/champion-performance`);
	});
	handle("riot:champion-insights", async (payload) => {
		const input = zod.z.object({
			accountId: zod.z.string().uuid(),
			championId: zod.z.string().min(1).max(40)
		}).parse(payload);
		return serverClient.request(`/v1/riot/accounts/${input.accountId}/champions/${encodeURIComponent(input.championId)}/insights`);
	});
	handle("riot:status", async () => serverClient.request("/v1/riot/status"));
	handle("bridge:state", async () => bridge.state());
	handle("bridge:refresh", async () => bridge.refresh());
	handle("bridge:events", async (payload) => {
		const { limit } = eventsLimitSchema.parse(payload ?? {});
		return bridge.getEvents(limit ?? 200);
	});
	handle("bridge:diagnostics", async () => bridge.diagnosticsText());
	handle("bridge:copy-diagnostics", async () => {
		electron.clipboard.writeText(bridge.diagnosticsText());
	});
	handle("realtime:status", async () => realtime.status());
	handle("realtime:reconnect", async () => {
		await realtime.reconnect();
	});
	handle("social:friends", async () => {
		return (await serverClient.request("/v1/friends")).friends;
	});
	handle("social:requests", async () => {
		return (await serverClient.request("/v1/friends")).incoming;
	});
	handle("social:outgoing-requests", async () => {
		return (await serverClient.request("/v1/friends")).outgoing;
	});
	handle("social:search-users", async (payload) => {
		const { query } = searchUsersSchema.parse(payload);
		return serverClient.request(`/v1/users/search?q=${encodeURIComponent(query)}`);
	});
	handle("social:add-friend", async (payload) => {
		const input = addFriendSchema.parse(payload);
		return serverClient.request("/v1/friends/requests", {
			method: "POST",
			body: input
		});
	});
	handle("social:accept-request", async (payload) => {
		const { requestId } = requestIdSchema.parse(payload);
		return serverClient.request(`/v1/friends/requests/${requestId}/accept`, { method: "POST" });
	});
	handle("social:decline-request", async (payload) => {
		const { requestId } = requestIdSchema.parse(payload);
		await serverClient.request(`/v1/friends/requests/${requestId}/decline`, { method: "POST" });
	});
	handle("social:cancel-request", async (payload) => {
		const { requestId } = requestIdSchema.parse(payload);
		await serverClient.request(`/v1/friends/requests/${requestId}`, { method: "DELETE" });
	});
	handle("social:remove-friend", async (payload) => {
		const { friendId } = friendIdSchema.parse(payload);
		await serverClient.request(`/v1/friends/${friendId}`, { method: "DELETE" });
	});
	handle("social:block-user", async (payload) => {
		const { friendId } = friendIdSchema.parse(payload);
		await serverClient.request(`/v1/blocks/${friendId}`, { method: "POST" });
	});
	handle("social:unblock-user", async (payload) => {
		const { friendId } = friendIdSchema.parse(payload);
		await serverClient.request(`/v1/blocks/${friendId}`, { method: "DELETE" });
	});
	handle("social:conversations", async () => {
		return serverClient.request("/v1/conversations");
	});
	handle("social:dms", async () => serverClient.request("/v1/conversations?kind=direct"));
	handle("social:direct-conversation", async (payload) => {
		const { userId } = directConversationSchema.parse(payload);
		return serverClient.request("/v1/conversations/direct", {
			method: "POST",
			body: { userId }
		});
	});
	handle("social:conversation", async (payload) => {
		const { conversationId } = conversationIdSchema.parse(payload);
		return serverClient.request(`/v1/conversations/${conversationId}`);
	});
	handle("social:channel-conversation", async (payload) => {
		const { channelId } = channelIdSchema.parse(payload);
		return serverClient.request(`/v1/conversations/by-channel/${channelId}`);
	});
	handle("social:messages", async (payload) => {
		const input = messagesSchema.parse(payload);
		const params = new URLSearchParams();
		if (input.before) params.set("before", input.before);
		if (input.limit) params.set("limit", String(input.limit));
		return serverClient.request(`/v1/conversations/${input.conversationId}/messages?${params.toString()}`);
	});
	handle("social:send-message", async (payload) => {
		const input = sendMessageSchema.parse(payload);
		const nonce = input.clientNonce ?? (0, node_crypto.randomUUID)().replaceAll("-", "");
		return serverClient.request(`/v1/conversations/${input.conversationId}/messages`, {
			method: "POST",
			body: {
				body: input.body,
				clientNonce: nonce,
				...input.attachments?.length ? { attachments: input.attachments } : {},
				...input.replyToId ? { replyToId: input.replyToId } : {},
				...input.expiresInSeconds ? { expiresInSeconds: input.expiresInSeconds } : {},
				...input.stickerId ? { stickerId: input.stickerId } : {}
			}
		});
	});
	handle("social:upload-attachment", async (payload) => {
		const input = uploadAttachmentSchema.parse(payload);
		return serverClient.request("/v1/uploads/message", {
			method: "POST",
			body: input
		});
	});
	handle("social:edit-message", async (payload) => {
		const input = editMessageSchema.parse(payload);
		return serverClient.request(`/v1/messages/${input.messageId}`, {
			method: "PATCH",
			body: { body: input.body }
		});
	});
	handle("social:delete-message", async (payload) => {
		const { messageId } = deleteMessageSchema.parse(payload);
		await serverClient.request(`/v1/messages/${messageId}`, { method: "DELETE" });
	});
	handle("social:mark-read", async (payload) => {
		const { conversationId } = markReadSchema.parse(payload);
		await serverClient.request(`/v1/conversations/${conversationId}/read`, { method: "POST" });
	});
	handle("social:communities", async () => serverClient.request("/v1/communities"));
	handle("social:community", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		return serverClient.request(`/v1/communities/${communityId}`);
	});
	handle("social:join-community", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		return serverClient.request(`/v1/communities/${communityId}/join`, { method: "POST" });
	});
	handle("social:leave-community", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		await serverClient.request(`/v1/communities/${communityId}/leave`, { method: "POST" });
	});
	handle("social:create-community", async (payload) => {
		const input = createCommunitySchema.parse(payload);
		return serverClient.request("/v1/communities", {
			method: "POST",
			body: input
		});
	});
	handle("social:create-channel", async (payload) => {
		const input = createChannelSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels`, {
			method: "POST",
			body: {
				name: input.name,
				topic: input.topic,
				kind: input.kind
			}
		});
	});
	handle("social:update-channel", async (payload) => {
		const input = updateChannelSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}`, {
			method: "PATCH",
			body: {
				...input.name !== void 0 ? { name: input.name } : {},
				...input.topic !== void 0 ? { topic: input.topic } : {}
			}
		});
	});
	handle("social:upload-channel-icon", async (payload) => {
		const input = channelIconSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/icon`, {
			method: "PUT",
			body: {
				data: input.data,
				contentType: input.contentType
			}
		});
	});
	handle("social:delete-channel", async (payload) => {
		const input = deleteChannelSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}`, { method: "DELETE" });
	});
	handle("social:community-members", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		return serverClient.request(`/v1/communities/${communityId}/members`);
	});
	handle("social:unread-count", async () => {
		return (await serverClient.request("/v1/conversations/unread-count")).count;
	});
	handle("analysis:report", async (payload) => {
		const input = analysisReportSchema.parse(payload);
		const query = new URLSearchParams({ accountId: input.accountId });
		if (input.style) query.set("style", input.style);
		return serverClient.request(`/v1/analysis/report?${query.toString()}`);
	});
	handle("analysis:ask", async (payload) => {
		const input = analysisAskSchema.parse(payload);
		return serverClient.request("/v1/analysis/ask", {
			method: "POST",
			body: input
		});
	});
	handle("presets:list", async () => serverClient.request("/v1/presets"));
	handle("presets:save", async (payload) => {
		const input = presetInputSchema.parse(payload);
		return serverClient.request("/v1/presets", {
			method: "POST",
			body: input
		});
	});
	handle("presets:remove", async (payload) => {
		const { presetId } = presetIdSchema.parse(payload);
		await serverClient.request(`/v1/presets/${presetId}`, { method: "DELETE" });
	});
	handle("game-data:bootstrap", async () => {
		if (gameDataCache && gameDataCache.expiresAt > Date.now()) return gameDataCache.data;
		const data = await serverClient.request("/v1/game-data", {
			auth: false,
			retry: true
		});
		gameDataCache = {
			data,
			expiresAt: Date.now() + 432e5
		};
		return data;
	});
	handle("voice:participants", async (payload) => {
		const input = voiceChannelSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice`);
	});
	handle("voice:join", async (payload) => {
		const input = voiceChannelSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/join`, { method: "POST" });
	});
	handle("voice:leave", async (payload) => {
		const input = voiceChannelSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/leave`, { method: "POST" });
	});
	handle("voice:heartbeat", async (payload) => {
		const input = voiceChannelSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/voice/heartbeat`, { method: "POST" });
	});
	handle("voice:signal", async (payload) => {
		const input = voiceSignalSchema.parse(payload);
		await serverClient.request("/v1/voice/signal", {
			method: "POST",
			body: input
		});
	});
	handle("social:search-messages", async (payload) => {
		const input = searchMessagesSchema.parse(payload);
		return serverClient.request(`/v1/conversations/${input.conversationId}/search?q=${encodeURIComponent(input.query)}`);
	});
	handle("social:toggle-reaction", async (payload) => {
		const input = reactionSchema.parse(payload);
		return serverClient.request(`/v1/messages/${input.messageId}/reactions`, {
			method: "POST",
			body: { emoji: input.emoji }
		});
	});
	handle("social:pin-message", async (payload) => {
		const input = pinMessageSchema.parse(payload);
		return serverClient.request(`/v1/messages/${input.messageId}/${input.pinned ? "pin" : "unpin"}`, { method: "POST" });
	});
	handle("social:typing", async (payload) => {
		const input = typingSchema.parse(payload);
		await serverClient.request(`/v1/conversations/${input.conversationId}/typing`, { method: "POST" });
	});
	handle("social:channel-members", async (payload) => {
		const input = channelMemberSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members`);
	});
	handle("social:add-channel-member", async (payload) => {
		const input = channelMemberTargetSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members`, {
			method: "POST",
			body: { userId: input.userId }
		});
	});
	handle("social:remove-channel-member", async (payload) => {
		const input = channelMemberTargetSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/members/${input.userId}`, { method: "DELETE" });
	});
	handle("social:webhooks", async (payload) => {
		const input = webhookSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks`);
	});
	handle("social:create-webhook", async (payload) => {
		const input = createWebhookSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks`, {
			method: "POST",
			body: { name: input.name }
		});
	});
	handle("social:delete-webhook", async (payload) => {
		const input = deleteWebhookSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/webhooks/${input.webhookId}`, { method: "DELETE" });
	});
	handle("notifications:show", async (payload) => {
		const input = notificationSchema.parse(payload);
		if (!electron.Notification.isSupported()) return;
		const notification = new electron.Notification({
			title: input.title,
			body: input.body,
			silent: input.silent ?? true
		});
		notification.on("click", () => {
			const window = getWindow();
			window?.show();
			window?.focus();
			window?.webContents.send("notifications:clicked", input.target);
		});
		notification.show();
	});
	handle("social:invites", async (payload) => {
		const input = webhookSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites`);
	});
	handle("social:create-invite", async (payload) => {
		const input = createInviteSchema.parse(payload);
		return serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites`, {
			method: "POST",
			body: {
				...input.email ? { email: input.email } : {},
				...input.maxUses ? { maxUses: input.maxUses } : {},
				...input.expiresInHours ? { expiresInHours: input.expiresInHours } : {}
			}
		});
	});
	handle("social:revoke-invite", async (payload) => {
		const input = revokeInviteSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/channels/${input.channelId}/invites/${input.inviteId}`, { method: "DELETE" });
	});
	handle("social:accept-invite", async (payload) => {
		const input = acceptInviteSchema.parse(payload);
		return serverClient.request(`/v1/invites/${input.token}/accept`, { method: "POST" });
	});
	handle("social:bans", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		return serverClient.request(`/v1/communities/${communityId}/bans`);
	});
	handle("social:ban-member", async (payload) => {
		const input = banSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/bans`, {
			method: "POST",
			body: {
				userId: input.userId,
				reason: input.reason,
				...input.expiresInHours ? { expiresInHours: input.expiresInHours } : {}
			}
		});
	});
	handle("social:unban-member", async (payload) => {
		const input = unbanSchema.parse(payload);
		await serverClient.request(`/v1/communities/${input.communityId}/bans/${input.userId}`, { method: "DELETE" });
	});
	handle("social:audit", async (payload) => {
		const { communityId } = communityIdSchema.parse(payload);
		return serverClient.request(`/v1/communities/${communityId}/audit`);
	});
	handle("clipboard:write", async (payload) => {
		const { text } = clipboardSchema.parse(payload);
		electron.clipboard.writeText(text);
	});
	handle("window:minimize", async () => getWindow()?.minimize());
	handle("window:toggle-maximize", async () => {
		const window = getWindow();
		if (!window) return;
		if (window.isMaximized()) window.unmaximize();
		else window.maximize();
	});
	handle("window:close", async () => getWindow()?.close());
	bridge.subscribe((state) => send("bridge:state", state));
	realtime.subscribeEvents((event) => send("realtime:event", event));
	realtime.subscribeStatus((status) => send("realtime:status", status));
	serverClient.events.on("auth-expired", () => send("auth:expired", { code: "auth_expired" }));
	serverClient.events.on("signed-out", () => send("auth:expired", { code: "signed_out" }));
}
// src/main/index.ts
var mainWindow = null;
var realtime = null;
var bridge = null;
var serverClient = null;
var oauthClient = null;
if (process.env.RIFTPILOT_E2E === "1" && process.env.RIFTPILOT_USER_DATA_DIR) electron.app.setPath("userData", process.env.RIFTPILOT_USER_DATA_DIR);
if (!electron.app.requestSingleInstanceLock()) electron.app.quit();
electron.app.setName("RiftPilot");
if (process.platform === "win32") electron.app.setAppUserModelId("gg.riftpilot.desktop");
function createWindow() {
	const isMac = process.platform === "darwin";
	const window = new electron.BrowserWindow({
		width: 1480,
		height: 920,
		minWidth: 1120,
		minHeight: 700,
		show: false,
		backgroundColor: "#080d1b",
		title: "RiftPilot",
		titleBarStyle: isMac ? "hiddenInset" : "hidden",
		trafficLightPosition: isMac ? {
			x: 18,
			y: 18
		} : void 0,
		...process.platform === "win32" ? { titleBarOverlay: {
			color: "#0b1020",
			symbolColor: "#f6f2ff",
			height: 42
		} } : {},
		webPreferences: {
			preload: node_path.default.join(__dirname, "../preload/index.js"),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
			webviewTag: false,
			webSecurity: true,
			allowRunningInsecureContent: false,
			spellcheck: false,
			devTools: !electron.app.isPackaged
		}
	});
	window.setMenuBarVisibility(false);
	window.once("ready-to-show", () => window.show());
	window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
	window.webContents.on("will-navigate", (event, url) => {
		const devUrl = process.env.ELECTRON_RENDERER_URL;
		if (devUrl && url.startsWith(devUrl)) return;
		if (url.startsWith("file://")) return;
		event.preventDefault();
		log("warn", `Blocked renderer navigation to ${url}`);
	});
	window.webContents.on("render-process-gone", (_event, details) => {
		log("error", `Renderer process ended: ${details.reason}`);
	});
	window.on("closed", () => {
		mainWindow = null;
	});
	const devUrl = process.env.ELECTRON_RENDERER_URL;
	if (devUrl) window.loadURL(devUrl);
	else window.loadFile(node_path.default.join(__dirname, "../renderer/index.html"));
	return window;
}
function inviteTokenFromArgs(argv) {
	const value = argv.find((arg) => arg.startsWith("riftpilot://invite/"));
	if (!value) return null;
	const token = value.slice(19).split(/[/?#]/)[0];
	return token && /^[A-Za-z0-9_-]{16,200}$/.test(token) ? token : null;
}
function deliverInvite(token) {
	if (!token || !mainWindow) return;
	const send = () => mainWindow?.webContents.send("invites:token", token);
	if (mainWindow.webContents.isLoading()) mainWindow.webContents.once("did-finish-load", send);
	else send();
}
function configureContentSecurityPolicy() {
	const config = loadDesktopConfig();
	const dataDragonCdn = "https://" + [
		"ddragon",
		"leagueoflegends",
		"com"
	].join(".");
	const googleAvatarCdn = "https://" + ["*.googleusercontent", "com"].join(".");
	const api = config.apiBaseUrl;
	const connectOrigins = [api];
	const wsOrigins = connectOrigins.map((origin) => origin.replace(/^http/, "ws"));
	const imageOrigins = [
		dataDragonCdn,
		googleAvatarCdn,
		api
	].filter(Boolean);
	electron.session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
		const csp = [
			"default-src 'self'",
			"script-src 'self'",
			"style-src 'self' 'unsafe-inline'",
			`img-src 'self' data: blob: ${imageOrigins.join(" ")}`,
			"font-src 'self' data:",
			`connect-src 'self' ${connectOrigins.join(" ")} ${wsOrigins.join(" ")}`,
			"media-src 'self' blob:",
			"worker-src 'none'",
			"object-src 'none'",
			"frame-src 'none'",
			"base-uri 'self'",
			"form-action 'self'",
			"frame-ancestors 'none'"
		].join("; ");
		callback({ responseHeaders: {
			...details.responseHeaders,
			"Content-Security-Policy": [csp]
		} });
	});
}
function focusMainWindow() {
	if (!mainWindow) return;
	if (mainWindow.isMinimized()) mainWindow.restore();
	mainWindow.show();
	mainWindow.moveTop();
	mainWindow.focus();
	if (process.platform === "darwin") {
		electron.app.dock?.show();
		electron.app.focus({ steal: true });
	}
}
function bootstrap() {
	const userData = electron.app.getPath("userData");
	initLogger(userData);
	const config = loadDesktopConfig();
	const tokenStore = new TokenStore(userData);
	if (!tokenStore.encryptionAvailable) log("warn", "OS secure storage is unavailable; the session will not persist across launches.");
	const cacheStore = new CacheStore(userData);
	serverClient = new ServerClient(config.apiBaseUrl, tokenStore, config.deviceName, log);
	if (!electron.app.isPackaged && process.env.RIFTPILOT_E2E === "1" && process.env.RIFTPILOT_E2E_REFRESH_TOKEN) tokenStore.saveRefreshToken(process.env.RIFTPILOT_E2E_REFRESH_TOKEN, config.apiBaseUrl);
	realtime = new RealtimeClient(serverClient, tokenStore, log);
	bridge = new LocalBridge(serverClient, realtime, electron.app.getVersion(), log);
	oauthClient = new GoogleOAuthClient(serverClient, log, () => {
		focusMainWindow();
		setTimeout(focusMainWindow, 900).unref?.();
	});
	registerIpcHandlers({
		serverClient,
		oauth: oauthClient,
		realtime,
		bridge,
		cacheStore,
		getWindow: () => mainWindow,
		appVersion: electron.app.getVersion(),
		packaged: electron.app.isPackaged
	});
	if (process.defaultApp && process.argv[1]) electron.app.setAsDefaultProtocolClient("riftpilot", process.execPath, [node_path.default.resolve(process.argv[1])]);
	else electron.app.setAsDefaultProtocolClient("riftpilot");
	mainWindow = createWindow();
	bridge.start();
	deliverInvite(inviteTokenFromArgs(process.argv));
}
function handleProtocolUrl(url) {
	focusMainWindow();
	deliverInvite(inviteTokenFromArgs([url]));
	if (oauthClient && url.startsWith("riftpilot://auth/callback")) oauthClient.handleCallback(url).catch((error) => log("warn", `Google deep-link callback failed: ${error instanceof Error ? error.message : String(error)}`));
}
electron.app.on("open-url", (event, url) => {
	event.preventDefault();
	handleProtocolUrl(url);
});
electron.app.on("second-instance", (_event, argv) => {
	focusMainWindow();
	const protocolUrl = argv.find((arg) => arg.startsWith("riftpilot://"));
	if (protocolUrl) handleProtocolUrl(protocolUrl);
	deliverInvite(inviteTokenFromArgs(argv));
});
if (process.env.RIFTPILOT_E2E === "1") {
	electron.app.commandLine.appendSwitch("use-fake-ui-for-media-stream");
	electron.app.commandLine.appendSwitch("use-fake-device-for-media-stream");
}
electron.app.whenReady().then(() => {
	configureContentSecurityPolicy();
	const ownsRequest = (contents) => Boolean(mainWindow && contents === mainWindow.webContents);
	electron.session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => {
		callback(permission === "media" && ownsRequest(contents));
	});
	electron.session.defaultSession.setPermissionCheckHandler((contents, permission) => permission === "media" && ownsRequest(contents));
	bootstrap();
	electron.app.on("activate", () => {
		if (electron.BrowserWindow.getAllWindows().length === 0) mainWindow = createWindow();
	});
}).catch((error) => {
	const message = error instanceof Error ? error.message : String(error);
	log("error", `Startup failed: ${message}`);
	electron.dialog.showErrorBox("RiftPilot could not start", message);
	electron.app.quit();
});
electron.app.on("window-all-closed", () => {
	if (process.platform !== "darwin") electron.app.quit();
});
electron.app.on("before-quit", () => {
	realtime?.dispose();
	bridge?.dispose();
});
process.on("uncaughtException", (error) => log("error", `Uncaught exception: ${error.message}`));
process.on("unhandledRejection", (reason) => log("error", `Unhandled rejection: ${String(reason)}`));
