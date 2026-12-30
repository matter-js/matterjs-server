/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */
// Must be first: applies storage-driver process.env defaults before any matter.js
// import (which loads NodeJsEnvironment and locks in baseline variables).
import "./pre-init.js";
// Register the custom clusters; must stay above the matter.js consuming imports below because extensions of standard
// clusters fail once a cluster model is finalized
import "@matter-server/custom-clusters";
// Standard imports
import { BleProxyHandler, ProxyBle } from "@matter-server/ble-proxy";
import {
    ConfigStorage,
    Environment,
    type LegacyServerData,
    LogDestination,
    LogFormat,
    LogLevel,
    Logger,
    MatterController,
    StorageService,
    type WebServerHandler,
    WebSocketControllerHandler,
} from "@matter-server/ws-controller";
import { Seconds, Time } from "@matter/main";
import { Ble } from "@matter/main/protocol";
import { importCertificates } from "./certificates.js";
import { getCliOptions, getOriginalArgv, type LogLevel as CliLogLevel } from "./cli.js";
import { controllerOptionsFrom } from "./controller-options.js";
import { LegacyDataWriter, loadLegacyData, type LegacyData } from "./converter/index.js";
import { createFileLogger } from "./file-logger.js";
import { initializeOta } from "./ota.js";
import { loadRevocationSets } from "./revocation-sets.js";
import { HealthHandler } from "./server/HealthHandler.js";
import { OtaUploadHandler } from "./server/OtaUploadHandler.js";
import { StaticFileHandler } from "./server/StaticFileHandler.js";
import { WebServer } from "./server/WebServer.js";
import { MATTER_SERVER_VERSION } from "./version.js";

// Parse CLI options early for logging setup
const cliOptions = getCliOptions();

/**
 * Map CLI log level strings to Matter.js LogLevel values.
 */
function mapLogLevel(level: CliLogLevel): LogLevel {
    switch (level) {
        case "fatal":
        case "critical": // old Python server loglevel
            return LogLevel.FATAL;
        case "error":
            return LogLevel.ERROR;
        case "warn":
        case "warning": // old Python server loglevel
            return LogLevel.WARN;
        case "notice":
            return LogLevel.NOTICE;
        case "info":
            return LogLevel.INFO;
        case "debug":
        case "verbose":
            return LogLevel.DEBUG;
        default:
            return LogLevel.INFO;
    }
}

// Configure logging before anything else
Logger.level = mapLogLevel(cliOptions.logLevel);

const logger = Logger.get("MatterServer");

// Log command line arguments at startup for debugging
logger.info(`Command line: ${getOriginalArgv().join(" ") || "(no arguments)"}`);

const env = Environment.default;

// matter-server is sole SIGINT/SIGTERM owner; matter.js's handler would race controller teardown.
env.vars.set("runtime.signals", false);

// Apply CLI options to environment variables
env.vars.set("storage.path", cliOptions.storagePath);
if (cliOptions.bleProxy) {
    if (cliOptions.bluetoothAdapter !== null) {
        logger.warn("--ble-proxy and --bluetooth-adapter are mutually exclusive. Using --ble-proxy.");
    }
    env.vars.set("ble.enable", true);
    logger.info("BLE proxy mode enabled");
} else if (cliOptions.bluetoothAdapter !== null) {
    env.vars.set("ble.enable", true);
    env.vars.set("ble.hci.id", cliOptions.bluetoothAdapter);
    logger.info(`Bluetooth enabled (hci-id=${cliOptions.bluetoothAdapter})`);
}
if (cliOptions.primaryInterface) {
    env.vars.set("mdns.networkInterface", cliOptions.primaryInterface);
}

const storageService = env.get(StorageService);
logger.info(
    `Using storage drivers: kv=${storageService.configuredDriver}, blob=${storageService.configuredBlobDriver}`,
);

let controller: MatterController;
let server: WebServer;
let config: ConfigStorage;
let legacyData: LegacyData;
let legacyDataWriter: LegacyDataWriter | undefined;
let fileLoggerClose: (() => Promise<void>) | undefined;
let stopping = false;
const SHUTDOWN_AFTER_START_FAILURE_TIMEOUT = Seconds(30);
let startCompleted: Promise<void> = Promise.resolve();

async function start() {
    // Set up file logging additionally to the console if configured
    if (cliOptions.logFile) {
        try {
            const fileLogger = await createFileLogger(cliOptions.logFile);
            fileLoggerClose = fileLogger.close;
            Logger.destinations.file = LogDestination({
                write: fileLogger.write,
                level: mapLogLevel(cliOptions.logLevel),
                format: LogFormat("plain"),
            });
            logger.info(`File logging enabled: ${cliOptions.logFile}`);
        } catch (error) {
            logger.error(`Failed to set up file logging: ${error}`);
        }
    }

    const legacyServerData: LegacyServerData = {
        vendorId: cliOptions.vendorId,
        fabricId: cliOptions.fabricId,
    };

    // Check for and load legacy Python Matter Server data
    legacyData = await loadLegacyData(env, cliOptions.storagePath, {
        vendorId: cliOptions.vendorId,
        fabricId: cliOptions.fabricId,
    });
    if (legacyData.error) {
        logger.warn(`Legacy data error: ${legacyData.error}`);
    }
    if (legacyData.hasData) {
        const parts: string[] = [];
        if (legacyData.fabricConfig) {
            parts.push("1 fabric");
            legacyServerData.fabric = legacyData.fabricConfig;
        }
        if (legacyData.serverFile) {
            const nodeCount = Object.keys(legacyData.serverFile.nodes).length;
            legacyServerData.nodeData = legacyData.serverFile;
            parts.push(`${nodeCount} node(s)`);
        }
        if (legacyData.certificateAuthorityConfig) {
            parts.push("CA credentials");
            legacyServerData.credentials = legacyData.certificateAuthorityConfig;
        }
        logger.info(`Found legacy data: ${parts.join(", ")}`);
    }

    config = await ConfigStorage.create(env);

    // If we found a most common fabric label in legacy data, use it as the default
    // (only applies on first migration when no fabricLabel is stored yet)
    if (
        legacyData.mostCommonFabricLabel?.length &&
        legacyData.mostCommonFabricLabel !== "HomeAssistant" &&
        config.fabricLabel === "HomeAssistant"
    ) {
        await config.set({ fabricLabel: legacyData.mostCommonFabricLabel });
        logger.info(`Setting fabric label from legacy data: "${config.fabricLabel}"`);
    }

    // A CLI-pinned fabric label overrides any persisted/legacy value and blocks later WS changes,
    // preventing two Home Assistant instances from playing fabric-label ping-pong.
    const pinnedFabricLabel = cliOptions.defaultFabricLabel?.trim();
    if (pinnedFabricLabel) {
        await config.lockFabricLabel(pinnedFabricLabel);
        logger.info(`Pinning fabric label to "${config.fabricLabel}" via --default-fabric-label`);
    }

    // Registered before the controller is built: the controller node records BLE availability as behavior
    // state at construction, and that state is what decides whether a BLE scanner is installed.
    let bleProxyHandler: BleProxyHandler | undefined;
    if (cliOptions.bleProxy) {
        bleProxyHandler = new BleProxyHandler();
        env.set(Ble, new ProxyBle(bleProxyHandler, env));
    }

    controller = await MatterController.create(
        env,
        config,
        controllerOptionsFrom(cliOptions, legacyData.serverId, MATTER_SERVER_VERSION),
        legacyServerData,
    );

    // Before the web server starts: no commissioning can be requested until the sets are in force.
    if (cliOptions.revocationSetsDir) {
        await loadRevocationSets(controller, cliOptions.revocationSetsDir);
    }

    // Not awaited: the import waits for the first DCL update, which must not delay the start
    if (cliOptions.certificatesDir) {
        const directory = cliOptions.certificatesDir;
        controller
            .certificateService()
            .then(service => importCertificates(service, directory))
            .catch(error => logger.error("Failed to import certificates:", error));
    }

    if (!cliOptions.disableOta) {
        await controller.otaUploads.cleanupOrphans();
        controller.commandHandler.events.started.once(async () => await initializeOta(controller, cliOptions));
    }

    // Subscribe to node events for legacy data file updates
    if (legacyData.serverFile && legacyData.fabricConfig && controller.legacyDataMigrated) {
        legacyDataWriter = new LegacyDataWriter(env, cliOptions.storagePath, legacyData.fabricConfig);

        controller.commandHandler.events.nodeAdded.on(nodeId => {
            const dateCommissioned = new Date().toISOString();
            legacyDataWriter!.queueAddition(nodeId, dateCommissioned);
        });

        controller.commandHandler.events.nodeDecommissioned.on(nodeId => {
            legacyDataWriter!.queueRemoval(nodeId);
        });
    }

    const wsHandler = new WebSocketControllerHandler(controller, config, MATTER_SERVER_VERSION);
    const handlers: WebServerHandler[] = [new HealthHandler(wsHandler), wsHandler];
    const reservedPaths = new Array<string>();
    if (!cliOptions.disableOta) {
        handlers.push(new OtaUploadHandler(controller.otaUploads));
        reservedPaths.push("/ota-upload");
    }
    if (bleProxyHandler) {
        handlers.push(bleProxyHandler);
    }
    if (cliOptions.enableMcp) {
        // Loaded here so the MCP SDK costs nothing when the endpoint is off
        const { McpHandler, MCP_PATH } = await import("./mcp/McpHandler.js");
        handlers.push(new McpHandler(wsHandler, MATTER_SERVER_VERSION));
        reservedPaths.push(MCP_PATH);
        logger.info(`MCP endpoint enabled on ${MCP_PATH}`);
    }
    if (!cliOptions.disableDashboard) {
        handlers.push(new StaticFileHandler(cliOptions.productionMode, reservedPaths));
    } else {
        logger.info("Dashboard disabled via CLI flag");
    }
    server = new WebServer({ listenAddresses: cliOptions.listenAddress, port: cliOptions.port }, handlers);

    if (!cliOptions.listenAddress) {
        logger.warn(
            `WebSocket server is listening on all network interfaces. Use --listen-address to restrict access. Ensure your environment (firewall, network) prevents unauthorized access.`,
        );
    }

    await server.start();
}

async function stop() {
    if (stopping) {
        return;
    }
    stopping = true;

    // Must run before any await.
    server?.initiateShutdown();

    // Wait for start() to finish (or fail) before tearing down, so we don't
    // race against in-flight initialization that could re-create resources.
    await startCompleted;

    await shutdown();
}

/** Open handles (controller, mDNS, runtime workers) keep the process alive until this has run. */
async function shutdown() {
    try {
        await server?.stop();
    } catch (err) {
        console.warn("Failed to stop server:", err);
    }
    try {
        await controller?.stop();
    } catch (err) {
        console.warn("Failed to stop controller:", err);
    }
    // Flush any pending legacy data writes before closing
    try {
        if (legacyDataWriter?.hasPendingWork()) {
            logger.info("Flushing pending legacy data writes...");
            await legacyDataWriter.flush();
        }
    } catch (err) {
        console.warn("Failed to flush legacy data:", err);
    }
    try {
        await config?.close();
    } catch (err) {
        console.warn("Failed to close config storage:", err);
    }
    // Wait for the Environment runtime to fully shut down (flushes all storage,
    // completes async worker cleanup). Without this, controller storage like
    // "server-1-fff1" may not be flushed before the process exits.
    try {
        await env.runtime.close();
    } catch (err) {
        console.warn("Failed to close runtime:", err);
    }
    try {
        await fileLoggerClose?.();
    } catch (err) {
        console.warn("Failed to flush log file on shutdown:", err);
    }
}

startCompleted = start().catch(async err => {
    if (stopping) {
        // stop() owns the teardown when it ran first; it continues once this settles.
        return;
    }
    // Makes a later SIGINT/SIGTERM return early instead of starting a second teardown.
    stopping = true;
    logger.fatal("Server failed to start", err);
    // The process must not outlive a failed start, even if the teardown hangs.
    Time.getTimer("Shutdown after start failure", SHUTDOWN_AFTER_START_FAILURE_TIMEOUT, () => process.exit(1)).start();
    await shutdown();
    process.exit(1);
});

process.on("SIGINT", () => void stop().catch(err => console.error(err)));
process.on("SIGTERM", () => void stop().catch(err => console.error(err)));
process.on("SIGUSR2", () => env.diagnose());
