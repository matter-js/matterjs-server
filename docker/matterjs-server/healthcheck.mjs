// Container health check: probes /health on the first LISTEN_ADDRESS entry
// (split and trimmed like the server's parseListenAddressList), or localhost.
// An absolute path is queried as a unix socket. Interface names (e.g. "eth0")
// cannot be resolved here, so the check fails when one is listed first.
import { request } from "node:http";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TIMEOUT_MS = 5_000;

/** @returns {{ socketPath: string } | { host: string, port: number }} */
export function healthTarget(env = process.env) {
    const port = Number(env.PORT || "5580");
    const address =
        (env.LISTEN_ADDRESS ?? "")
            .split(",")
            .map(entry => entry.trim())
            .find(entry => entry !== "") ?? "localhost";

    return address.startsWith("/") ? { socketPath: address } : { host: address, port };
}

function describeTarget(target) {
    if (target.socketPath !== undefined) return target.socketPath;
    const host = target.host.includes(":") ? `[${target.host}]` : target.host;
    return `http://${host}:${target.port}/health`;
}

/** @returns {Promise<boolean>} */
export function probe(target, timeoutMs = TIMEOUT_MS) {
    const fail = reason => {
        console.error(`${describeTarget(target)}: ${reason}`);
        return false;
    };
    return new Promise(resolve => {
        // Options instead of a URL: a URL cannot carry a scoped IPv6 literal such as fe80::1%eth0
        const options =
            target.socketPath !== undefined
                ? { socketPath: target.socketPath }
                : { hostname: target.host, port: target.port };
        let req;
        try {
            req = request({ ...options, path: "/health", timeout: timeoutMs }, res => {
                res.once("error", error => resolve(fail(error.message || error.code)));
                res.once("end", () => {
                    const ok = res.statusCode !== undefined && res.statusCode < 400;
                    resolve(ok || fail(`HTTP ${res.statusCode}`));
                });
                res.resume();
            });
        } catch (error) {
            resolve(fail(error.message || error.code));
            return;
        }
        req.on("timeout", () => req.destroy(new Error(`no response within ${timeoutMs} ms`)));
        req.on("error", error => resolve(fail(error.message || error.code)));
        req.end();
    });
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = (await probe(healthTarget())) ? 0 : 1;
}
