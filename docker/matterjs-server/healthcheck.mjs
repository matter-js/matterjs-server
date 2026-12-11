// Container health check: probes /health on the first LISTEN_ADDRESS entry
// (split and trimmed like the server's parseListenAddressList), or localhost.
// An absolute path is queried as a unix socket. Interface names (e.g. "eth0")
// cannot be resolved here, so the check fails when one is listed first.
import { request } from "node:http";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TIMEOUT_MS = 5_000;

/** @returns {{ socketPath: string, url: string } | { url: string }} */
export function healthTarget(env = process.env) {
    const port = env.PORT || "5580";
    const address =
        (env.LISTEN_ADDRESS ?? "")
            .split(",")
            .map(entry => entry.trim())
            .find(entry => entry !== "") ?? "localhost";

    if (address.startsWith("/")) {
        return { socketPath: address, url: "http://localhost/health" };
    }
    const host = address.includes(":") ? `[${address}]` : address;
    return { url: `http://${host}:${port}/health` };
}

/** @returns {Promise<boolean>} */
export function probe(target, timeoutMs = TIMEOUT_MS) {
    return new Promise(resolve => {
        const req = request(target.url, { socketPath: target.socketPath, timeout: timeoutMs }, res => {
            res.resume();
            const ok = res.statusCode !== undefined && res.statusCode < 400;
            if (!ok) console.error(`${target.socketPath ?? target.url}: HTTP ${res.statusCode}`);
            resolve(ok);
        });
        req.on("timeout", () => req.destroy(new Error(`no response within ${timeoutMs} ms`)));
        req.on("error", error => {
            console.error(`${target.socketPath ?? target.url}: ${error.message || error.code}`);
            resolve(false);
        });
        req.end();
    });
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = (await probe(healthTarget())) ? 0 : 1;
}
