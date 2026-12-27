/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { parseBigIntAwareJson, toBigIntAwareJson } from "./json-utils.js";
import { type ClientLogger, consoleLogger } from "./logger.js";
import { redactIncomingMessage, redactSensitiveCommandFields } from "./logging-redaction.js";
import type { CommandMessage, ServerInfoMessage } from "./models/model.js";

/**
 * WebSocket interface that works with both browser WebSocket and Node.js ws library.
 */
export interface WebSocketLike {
    readyState: number;
    onopen: ((event: unknown) => void) | null;
    onclose: ((event: unknown) => void) | null;
    onerror: ((event: unknown) => void) | null;
    onmessage: ((event: { data: unknown }) => void) | null;
    send(data: string): void;
    close(): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface ConnectionOptions {
    /** Creates the WebSocket; defaults to the global `WebSocket` constructor. Required for Node.js. */
    wsFactory?: WebSocketFactory;
    /** Where log lines go; defaults to {@link consoleLogger}. */
    logger?: ClientLogger;
}

export class Connection {
    public serverInfo?: ServerInfoMessage = undefined;

    readonly logger: ClientLogger;

    private socket?: WebSocketLike;
    private wsFactory: WebSocketFactory;

    /**
     * Create a new connection.
     * @param ws_server_url WebSocket server URL
     * @param options The {@link ConnectionOptions}, or only a {@link WebSocketFactory}.
     */
    constructor(
        public ws_server_url: string,
        options?: WebSocketFactory | ConnectionOptions,
    ) {
        const { wsFactory, logger = consoleLogger } =
            typeof options === "function" ? { wsFactory: options } : (options ?? {});
        this.ws_server_url = ws_server_url;
        this.wsFactory = wsFactory ?? (url => new WebSocket(url) as unknown as WebSocketLike);
        this.logger = logger;
    }

    get connected() {
        return this.socket?.readyState === 1; // WebSocket.OPEN = 1
    }

    async connect(onMessage: (msg: unknown) => void, onConnectionLost: () => void) {
        if (this.socket) {
            throw new Error("Already connected");
        }

        this.logger.debug("Trying to connect");

        return new Promise<void>((resolve, reject) => {
            this.socket = this.wsFactory(this.ws_server_url);

            this.socket.onopen = () => {
                this.logger.info("WebSocket Connected");
            };

            this.socket.onclose = () => {
                this.logger.info("WebSocket Closed");
                // Clean up so reconnect can work
                this.socket = undefined;
                this.serverInfo = undefined;
                reject(new Error("WebSocket closed before the server info arrived"));
                onConnectionLost();
            };

            this.socket.onerror = error => {
                this.logger.error("WebSocket Error:", () => error);
                reject(new Error("WebSocket Error"));
            };

            this.socket.onmessage = (event: { data: unknown }) => {
                const dataStr = typeof event.data === "string" ? event.data : String(event.data);
                const data = parseBigIntAwareJson(dataStr);
                this.logger.debug("WebSocket OnMessage", () => redactIncomingMessage(data));
                if (!this.serverInfo) {
                    this.serverInfo = data as ServerInfoMessage;
                    resolve();
                    return;
                }
                onMessage(data);
            };
        });
    }

    disconnect() {
        if (this.socket) {
            this.socket.close();
            this.socket = undefined;
        }
        // Reset serverInfo so reconnect will properly handle the initial server info message
        this.serverInfo = undefined;
    }

    sendMessage(message: CommandMessage): void {
        if (!this.socket) {
            throw new Error("Not connected");
        }
        this.logger.debug("WebSocket send message", () => redactSensitiveCommandFields(message));
        this.socket.send(toBigIntAwareJson(message));
    }
}

export default Connection;
