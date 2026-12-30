/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { type HttpServer, Logger, type WebServerHandler } from "@matter-server/ws-controller";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { IncomingMessage } from "node:http";
import { format } from "node:util";
import { createMcpServer, type McpCommandRunner, type McpServerOptions } from "./tools.js";

const logger = Logger.get("McpHandler");

export const MCP_PATH = "/mcp";

/** How long the shutdown waits for running tool calls to answer. */
const SHUTDOWN_DRAIN_TIMEOUT_MS = 5_000;

/** A browser sends `Origin` with a cross-site request; an MCP client that is not a browser sends none. */
function isCrossOrigin(req: IncomingMessage): boolean {
    const { origin, host } = req.headers;
    if (origin === undefined) {
        return false;
    }
    try {
        return new URL(origin).host !== host;
    } catch {
        return true;
    }
}

/**
 * Serves the tools of the Matter server to MCP clients, over Streamable HTTP on POST /mcp.
 *
 * The endpoint is stateless: a fresh MCP server answers every request.
 */
export class McpHandler implements WebServerHandler {
    readonly #handler: ReturnType<typeof createMcpHandler>;
    readonly #nodeHandler: ReturnType<typeof toNodeHandler>;
    #shuttingDown = false;
    readonly #inFlight = new Set<Promise<void>>();

    constructor(commands: McpCommandRunner, serverVersion: string, options?: McpServerOptions) {
        this.#handler = createMcpHandler(() => createMcpServer(commands, serverVersion, options), {
            onerror: error => logger.warn("MCP error:", error.message),
            logger: {
                debug: (...args) => logger.debug(format(...args)),
                warn: (...args) => logger.warn(format(...args)),
            },
        });
        this.#nodeHandler = toNodeHandler(this.#handler, {
            onerror: error => logger.error("MCP request failed:", error),
        });
    }

    async register(server: HttpServer): Promise<void> {
        server.on("request", (req, res) => {
            const path = req.url?.split("?")[0];
            if (path !== MCP_PATH && !path?.startsWith(`${MCP_PATH}/`)) {
                return;
            }
            if (path !== MCP_PATH) {
                // The dashboard leaves everything below the path to this handler
                req.resume();
                res.writeHead(404);
                res.end();
                return;
            }
            if (this.#shuttingDown) {
                req.resume();
                res.writeHead(503, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Server is shutting down" }));
                return;
            }
            if (isCrossOrigin(req)) {
                req.resume();
                res.writeHead(403, { "Content-Type": "application/json" });
                res.end(JSON.stringify({ error: "Cross-origin requests are not allowed" }));
                return;
            }
            // The adapter answers and reports its own errors; this only catches a failed response write.
            const request = this.#nodeHandler(req, res).catch(error => {
                logger.error("Writing the MCP response failed:", error);
                if (!res.headersSent) {
                    res.writeHead(500);
                }
                res.end();
            });
            this.#inFlight.add(request);
            void request.finally(() => this.#inFlight.delete(request));
        });
    }

    initiateShutdown(): void {
        this.#shuttingDown = true;
    }

    async unregister(): Promise<void> {
        this.#shuttingDown = true;
        // The web server closes all connections next, which would cut off a tool call that is still running
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
            Promise.allSettled(this.#inFlight),
            new Promise(resolve => {
                timer = setTimeout(resolve, SHUTDOWN_DRAIN_TIMEOUT_MS);
            }),
        ]);
        clearTimeout(timer);
        await this.#handler.close();
    }
}
