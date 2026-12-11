/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, Server } from "node:http";
import { AddressInfo, ListenOptions } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseListenAddressList } from "../src/cli.js";

const SCRIPT = resolve(import.meta.dirname, "../../../../../docker/matterjs-server/healthcheck.mjs");

type HealthTarget = { url: string; socketPath?: string };

interface HealthcheckModule {
    healthTarget(env: Record<string, string | undefined>): HealthTarget;
    probe(target: HealthTarget, timeoutMs?: number): Promise<boolean>;
}

function listen(server: Server, options: ListenOptions): Promise<void> {
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(options, () => resolve());
    });
}

function close(server: Server): Promise<void> {
    return new Promise(resolve => server.close(() => resolve()));
}

describe("docker healthcheck.mjs", function () {
    this.timeout(20_000);
    let healthcheck: HealthcheckModule;
    let tempDir: string;
    let statusCode: number;
    let server: Server;
    let port: number;

    before(async () => {
        healthcheck = (await import(pathToFileURL(SCRIPT).href)) as HealthcheckModule;
        tempDir = await mkdtemp(join(tmpdir(), "hc-"));
        server = createServer((req, res) => {
            res.statusCode = req.url === "/health" ? statusCode : 404;
            res.end();
        });
        await listen(server, { port: 0, host: "127.0.0.1" });
        port = (server.address() as AddressInfo).port;
    });

    beforeEach(() => {
        statusCode = 200;
    });

    after(async () => {
        await close(server);
        await rm(tempDir, { recursive: true, force: true });
    });

    function target(listenAddress: string | undefined) {
        return healthcheck.healthTarget({ LISTEN_ADDRESS: listenAddress, PORT: "5580" });
    }

    describe("target", () => {
        it("probes the first address the server binds from LISTEN_ADDRESS", () => {
            const cases = [
                "127.0.0.1",
                " ::1,127.0.0.1",
                ",192.168.1.10",
                "127.0.0.1 ,eth0",
                "127.0.0.1\r\n",
                "\r\n,::1",
            ];
            for (const value of cases) {
                const first = parseListenAddressList(value)[0];
                const host = first.includes(":") ? `[${first}]` : first;
                expect(target(value), JSON.stringify(value)).to.deep.equal({ url: `http://${host}:5580/health` });
            }
        });

        it("queries a unix socket path through the socket, keeping inner spaces", () => {
            for (const value of ["/data/ws.sock", " /data/my ws.sock ,127.0.0.1", "/data/ws.sock\r\n"]) {
                expect(target(value), JSON.stringify(value)).to.deep.equal({
                    socketPath: parseListenAddressList(value)[0],
                    url: "http://localhost/health",
                });
            }
        });

        it("falls back to localhost when LISTEN_ADDRESS holds no address", () => {
            for (const value of [undefined, "", " , ", "\r\n"]) {
                expect(target(value), JSON.stringify(value)).to.deep.equal({ url: "http://localhost:5580/health" });
            }
        });

        it("defaults the port to 5580", () => {
            expect(healthcheck.healthTarget({})).to.deep.equal({ url: "http://localhost:5580/health" });
        });
    });

    describe("probe", () => {
        it("succeeds on a 2xx response and fails on an error status", async () => {
            const url = `http://127.0.0.1:${port}/health`;
            expect(await healthcheck.probe({ url })).to.be.true;
            statusCode = 500;
            expect(await healthcheck.probe({ url })).to.be.false;
        });

        it("fails when nothing listens", async () => {
            const closed = createServer();
            await listen(closed, { port: 0, host: "127.0.0.1" });
            const closedPort = (closed.address() as AddressInfo).port;
            await close(closed);
            expect(await healthcheck.probe({ url: `http://127.0.0.1:${closedPort}/health` })).to.be.false;
        });

        it("fails when the server does not answer in time", async () => {
            const silent = createServer(() => {});
            await listen(silent, { port: 0, host: "127.0.0.1" });
            const silentPort = (silent.address() as AddressInfo).port;
            try {
                expect(await healthcheck.probe({ url: `http://127.0.0.1:${silentPort}/health` }, 200)).to.be.false;
            } finally {
                silent.closeAllConnections();
                await close(silent);
            }
        });

        it("queries a unix socket", async () => {
            const socketPath = join(tempDir, "ws.sock");
            const socketServer = createServer((_req, res) => res.end());
            await listen(socketServer, { path: socketPath });
            try {
                expect(await healthcheck.probe({ socketPath, url: "http://localhost/health" })).to.be.true;
            } finally {
                await close(socketServer);
            }
        });
    });

    describe("script", () => {
        // Async: the test server runs on this process's event loop.
        function run(env: Record<string, string>): Promise<{ status: number | null; stderr: string }> {
            return new Promise((resolve, reject) => {
                const child = spawn(process.execPath, [SCRIPT], { env, stdio: ["ignore", "ignore", "pipe"] });
                let stderr = "";
                child.stderr.on("data", chunk => (stderr += chunk));
                child.on("error", reject);
                child.on("close", status => resolve({ status, stderr }));
            });
        }

        it("exits 0 when the server is healthy", async () => {
            const result = await run({ LISTEN_ADDRESS: "127.0.0.1", PORT: `${port}` });
            expect(result.status, result.stderr).to.equal(0);
        });

        it("exits 1 and names the target when the server is unhealthy", async () => {
            statusCode = 503;
            const result = await run({ LISTEN_ADDRESS: "127.0.0.1", PORT: `${port}` });
            expect(result.status).to.equal(1);
            expect(result.stderr).to.contain(`http://127.0.0.1:${port}/health: HTTP 503`);
        });
    });
});
