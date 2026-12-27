/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { type Duration, Logger, Minutes, Seconds, Time, type Timer } from "@matter/main";

const logger = Logger.get("WebSocketConnection");

/** The subset of a `ws` WebSocket this connection drives. */
export interface OutboundSocket {
    readonly bufferedAmount: number;
    readonly readyState: number;
    /** `cb` is invoked when the frame is flushed (`err` is `null` on success). Like `ws`, it must fire asynchronously, not inline. */
    send(data: string, cb?: (err?: Error | null) => void): void;
    close(code?: number, reason?: string): void;
    terminate(): void;
    ping(): void;
    on(event: "pong" | "message", listener: () => void): unknown;
}

export type SendMode = "direct" | "queued";

const OPEN = 1;

export interface WebSocketConnectionOptions {
    connId: string;
    /**
     * Floor for the direct→queued trip point on `ws.bufferedAmount` (bytes). The effective mark rises
     * dynamically to twice the largest frame ever sent (capped at {@link highWaterCeilingBytes}), so a
     * single legitimately large payload up to the ceiling (e.g. the initial node dump) does not trip
     * congestion on its own.
     */
    highWaterBytes?: number;
    /** Absolute ceiling for the dynamic high-water mark (bytes), bounding the memory a stall can hold. */
    highWaterCeilingBytes?: number;
    /** Outbox entry-count cap floor. */
    capBase?: number;
    /** Per-node contribution to the outbox cap: cap = max(capBase, nodeCount * capPerNode). */
    capPerNode?: number;
    /** How long an in-flight send may stall before the connection is treated as dead and closed. */
    watchdog?: Duration;
    /**
     * Interval between WebSocket pings. Proxies on the path (for example remote access relays) close
     * connections that carry no traffic, and browsers never send pings on their own. A peer that leaves
     * {@link MAX_UNANSWERED_PINGS} pings in a row without a pong or a message is terminated. A ping
     * sent in queued mode resets the count, because pongs wait behind the backlog.
     */
    keepalive?: Duration;
    getNodeCount?: () => number;
}

interface OutboxEntry {
    /** Produces the wire frame lazily at send time; returns undefined to skip (e.g. the node is gone). */
    build: () => string | undefined;
    /**
     * `droppable`: an ordered entry dropped oldest-first under the cap. `pinned`: an ordered entry that
     * is never dropped. `coalescable`: one entry per key, never dropped.
     */
    policy: "droppable" | "pinned" | "coalescable";
}

const DEFAULT_HIGH_WATER = 1_048_576;
const DEFAULT_HIGH_WATER_CEILING = 50 * 1_048_576;
const DEFAULT_CAP_BASE = 1000;
const DEFAULT_CAP_PER_NODE = 20;
const DEFAULT_WATCHDOG = Minutes(5);
const DEFAULT_KEEPALIVE = Seconds(30);
/** A ping queues behind everything sent before it, so a slow link needs several intervals to answer. */
const MAX_UNANSWERED_PINGS = 3;

/**
 * Per-connection adaptive send path with backpressure (docs/plans/ws-backpressure.md).
 *
 * In **direct** mode every send hits the socket immediately in emit order — zero overhead for the
 * common case. When a send pushes `ws.bufferedAmount` over the high-water mark the connection flips
 * to **queued** mode: frames drain from a single ordered outbox, kept-in-flight up to `highWater`
 * bytes (a window, not one frame at a time) so the pipe stays full and delivery is not serialized to
 * one round-trip per frame — which over a high-latency relay would stall a burst. Each flush callback
 * frees window space and pulls more. Attribute/node-snapshot sends coalesce latest-wins per key;
 * events are FIFO and, past the cap, dropped oldest-first, except node and endpoint additions and
 * removals, which are never dropped. An in-flight send stalled beyond the watchdog closes the dead
 * connection, and so do more of those undroppable events than the cap. The outbox empties → back to
 * direct mode. A periodic ping keeps idle connections open through proxies and terminates a peer that
 * stopped answering.
 */
export class WebSocketConnection {
    readonly #ws: OutboundSocket;
    readonly #connId: string;
    readonly #highWaterCeiling: number;
    /** Effective trip point; ratchets up to 2x the largest frame sent, capped at #highWaterCeiling. */
    #highWater: number;
    readonly #capBase: number;
    readonly #capPerNode: number;
    readonly #getNodeCount: () => number;
    readonly #watchdogTimer: Timer;
    readonly #keepaliveTimer: Timer;
    #unansweredPings = 0;

    #mode: SendMode = "direct";
    readonly #outbox = new Map<string, OutboxEntry>();
    #pinnedCount = 0;
    /** Frames sent but not yet flushed. The window is bounded by bytes (`ws.bufferedAmount`), not count. */
    #inFlightCount = 0;
    /** Guards the drain loop against re-entry, in case a flush callback ever fires inline. */
    #draining = false;
    #seq = 0;
    #disposed = false;
    #capWarned = false;

    constructor(ws: OutboundSocket, options: WebSocketConnectionOptions) {
        this.#ws = ws;
        this.#connId = options.connId;
        this.#highWaterCeiling = options.highWaterCeilingBytes ?? DEFAULT_HIGH_WATER_CEILING;
        // Clamp the floor to the ceiling so a misconfigured floor > ceiling can't start the mark
        // above its cap (it only ever ratchets up, so it would never come back down).
        this.#highWater = Math.min(options.highWaterBytes ?? DEFAULT_HIGH_WATER, this.#highWaterCeiling);
        this.#capBase = options.capBase ?? DEFAULT_CAP_BASE;
        this.#capPerNode = options.capPerNode ?? DEFAULT_CAP_PER_NODE;
        this.#getNodeCount = options.getNodeCount ?? (() => 0);
        this.#watchdogTimer = Time.getTimer(
            `ws-backpressure-watchdog-${this.#connId}`,
            options.watchdog ?? DEFAULT_WATCHDOG,
            () => this.#onWatchdog(),
        );
        this.#keepaliveTimer = Time.getPeriodicTimer(
            `ws-keepalive-${this.#connId}`,
            options.keepalive ?? DEFAULT_KEEPALIVE,
            () => this.#onKeepalive(),
        );
        this.#keepaliveTimer.utility = true;
        this.#keepaliveTimer.start();
        const markResponded = () => (this.#unansweredPings = 0);
        ws.on("pong", markResponded);
        ws.on("message", markResponded);
    }

    get connId(): string {
        return this.#connId;
    }

    get mode(): SendMode {
        return this.#mode;
    }

    get outboxSize(): number {
        return this.#outbox.size;
    }

    /**
     * Critical frames (command responses, server info, shutdown): always sent immediately, never
     * queued or dropped. HA matches responses by message id, so jumping the queue is harmless.
     */
    sendReliable(frame: string): void {
        if (this.#disposed) return;
        this.#directSend(frame);
    }

    /**
     * Non-coalescable ordered push (node events, structural changes): FIFO, droppable oldest-first under
     * the cap unless `droppable` is false, as for a structural change the client cannot learn otherwise.
     * More undroppable frames waiting than the cap close the connection.
     */
    sendOrdered(frame: string, options: { droppable?: boolean } = {}): void {
        if (this.#disposed) return;
        if (this.#mode === "direct") {
            this.#directSend(frame);
            return;
        }
        const policy = (options.droppable ?? true) ? "droppable" : "pinned";
        this.#enqueue(`seq:${this.#seq++}`, { build: () => frame, policy });
    }

    /**
     * Coalescing push (attribute updates, node snapshots): repeated sends with the same key collapse
     * to one, latest-wins, keeping the first occurrence's position. `build` is invoked once, lazily,
     * at actual send time — so a superseded value is never built and a heavy snapshot is built only
     * for the entry that survives coalescing.
     */
    sendCoalescable(key: string, build: () => string | undefined): void {
        if (this.#disposed) return;
        if (this.#mode === "direct") {
            const frame = build();
            if (frame !== undefined) this.#directSend(frame);
            return;
        }
        this.#enqueue(key, { build, policy: "coalescable" });
    }

    /** Release timers and drop any queued frames; call when the connection closes. */
    dispose(): void {
        this.#disposed = true;
        this.#watchdogTimer.stop();
        this.#keepaliveTimer.stop();
        this.#clearOutbox();
    }

    #clearOutbox(): void {
        this.#outbox.clear();
        this.#pinnedCount = 0;
    }

    #directSend(frame: string): void {
        if (this.#ws.readyState !== OPEN) return;
        this.#raiseHighWater(frame);
        this.#ws.send(frame);
        if (this.#mode === "direct" && this.#ws.bufferedAmount > this.#highWater) {
            this.#mode = "queued";
            logger.warn(
                `[${this.#connId}] outbound congested (bufferedAmount=${this.#ws.bufferedAmount} > ${this.#highWater}) — entering backpressure mode`,
            );
        }
    }

    /** Grow the trip point to twice the largest frame seen, capped at the ceiling, so a frame up to the ceiling never trips it alone. */
    #raiseHighWater(frame: string): void {
        const need = Math.min(this.#highWaterCeiling, 2 * Buffer.byteLength(frame));
        if (need > this.#highWater) this.#highWater = need;
    }

    #enqueue(key: string, entry: OutboxEntry): void {
        this.#outbox.set(key, entry);
        if (entry.policy === "pinned") this.#pinnedCount++;
        this.#enforceCap();
        this.#drain();
    }

    // Only droppable entries are dropped. Coalescable entries are self-bounding: one per distinct key,
    // and keys map to the finite Matter data model (attribute paths / node ids / Thread networks), so
    // their count cannot grow without bound. Pinned entries can, for a client that keeps reading but
    // slower than nodes and endpoints change; the watchdog never fires for it.
    #enforceCap(): void {
        const cap = Math.max(this.#capBase, this.#getNodeCount() * this.#capPerNode);
        if (this.#outbox.size <= cap) return;
        if (this.#pinnedCount > cap) {
            // The client could only learn the missed changes by syncing again, which a reconnect does.
            this.#terminate(`more than ${cap} node and endpoint changes waiting`);
            return;
        }
        let dropped = 0;
        for (const [key, value] of this.#outbox) {
            if (this.#outbox.size <= cap) break;
            if (value.policy === "droppable") {
                this.#outbox.delete(key);
                dropped++;
            }
        }
        if (dropped > 0 && !this.#capWarned) {
            logger.warn(`[${this.#connId}] outbox exceeded cap ${cap}; dropping oldest events (consumer overloaded)`);
            this.#capWarned = true;
        }
    }

    #drain(): void {
        if (this.#mode !== "queued" || this.#draining) return;
        if (this.#ws.readyState !== OPEN) {
            this.#clearOutbox();
            return;
        }
        // Keep the pipe full: send while there is a queued frame and the in-flight bytes are still
        // below the mark. A single frame is always allowed through when nothing is in flight, so a
        // frame larger than the mark can't wedge the drain. The #draining guard keeps an inline flush
        // callback from re-entering the loop; the outer iteration picks up the freed window instead.
        this.#draining = true;
        try {
            while (this.#outbox.size > 0 && (this.#inFlightCount === 0 || this.#ws.bufferedAmount < this.#highWater)) {
                const [key, entry] = this.#outbox.entries().next().value as [string, OutboxEntry];
                this.#outbox.delete(key);
                if (entry.policy === "pinned") this.#pinnedCount--;
                // A throwing builder would escape into the ws flush callback as an uncaught exception.
                // Treat a throw like an undefined frame: log it and skip on.
                let frame: string | undefined;
                try {
                    frame = entry.build();
                } catch (err) {
                    logger.error(`[${this.#connId}] failed to build queued frame; dropping it`, err);
                    continue;
                }
                if (frame === undefined) continue;
                this.#raiseHighWater(frame);
                if (this.#inFlightCount === 0) this.#armWatchdog();
                this.#inFlightCount++;
                this.#ws.send(frame, err => this.#onFlushed(err));
            }
        } finally {
            this.#draining = false;
        }
        if (this.#outbox.size === 0 && this.#inFlightCount === 0) this.#exitQueued();
    }

    #onFlushed(err?: Error | null): void {
        this.#inFlightCount--;
        if (this.#disposed) return;
        if (err != null) {
            // A send error means the socket is dead. Dispose to release the queued closures, then
            // terminate to force the close event the handler needs to drop this connection — a
            // graceful close may never complete on an already-broken socket.
            this.dispose();
            this.#ws.terminate();
            return;
        }
        // A flush is progress: restart the watchdog while frames remain in flight, stop it when the
        // window empties. So it fires only when an in-flight send makes no progress for the interval.
        if (this.#inFlightCount > 0) this.#armWatchdog();
        else this.#watchdogTimer.stop();
        this.#drain();
    }

    #exitQueued(): void {
        if (this.#mode !== "queued") return;
        this.#mode = "direct";
        this.#capWarned = false;
        logger.notice(`[${this.#connId}] outbound drained — leaving backpressure mode`);
    }

    /** (Re)start the watchdog with a fresh interval. Explicit stop+start so a restart resets the deadline regardless of timer implementation. */
    #armWatchdog(): void {
        this.#watchdogTimer.stop();
        this.#watchdogTimer.start();
    }

    #onWatchdog(): void {
        if (this.#disposed || this.#inFlightCount === 0) return;
        this.#terminate("outbound send stalled beyond watchdog");
    }

    #onKeepalive(): void {
        if (this.#ws.readyState !== OPEN) return;
        if (this.#mode === "queued") {
            this.#unansweredPings = 0;
        } else if (this.#unansweredPings >= MAX_UNANSWERED_PINGS) {
            this.#terminate(`no pong or message for ${MAX_UNANSWERED_PINGS} keepalive pings`);
            return;
        } else {
            this.#unansweredPings++;
        }
        this.#ws.ping();
    }

    #terminate(reason: string): void {
        logger.warn(`[${this.#connId}] ${reason} — terminating connection`);
        // Dispose first so no further sends happen, then terminate (not a graceful close): a
        // half-open socket may never complete a graceful close, but terminate forces the "close"
        // event the handler needs to drop this connection from its registry.
        this.dispose();
        this.#ws.terminate();
    }
}
