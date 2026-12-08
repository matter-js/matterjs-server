/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * CLI argument parser for Matter Server.
 * Compatible with Python Matter Server CLI interface.
 */

import { Command, InvalidArgumentError, Option } from "commander";
import { readFileSync } from "node:fs";
import { homedir, networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Read the version from package.json using an ESM-native approach
const __dirname = dirname(fileURLToPath(import.meta.url));
const packageJsonPath = join(__dirname, "../../package.json");
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf-8")) as {
    version: string;
};
const VERSION = packageJson.version;

// Default values (exported for use in LegacyDataLoader)
export const DEFAULT_VENDOR_ID = 0xfff1;
export const DEFAULT_FABRIC_ID = 1;
const DEFAULT_PORT = 5580;
const DEFAULT_STORAGE_PATH = join(homedir(), ".matter_server");
const DEFAULT_OTA_UPLOAD_MAX_IN_FLIGHT = 5;
/** Placeholder: shipping Matter images run ~1-8 MB, tens of MB for camera-class devices. */
const DEFAULT_OTA_UPLOAD_MAX_SIZE_MB = 64;
// Duplicated from the ws-controller poller default: cli.ts must stay free of matter.js imports (see pre-init.ts).
const DEFAULT_CUSTOM_CLUSTER_POLL_INTERVAL = 60;
const MIN_CUSTOM_CLUSTER_POLL_INTERVAL = 60;
const MAX_CUSTOM_CLUSTER_POLL_INTERVAL = 86_400;
// Duplicated from ws-controller's TimeSyncManager (DEFAULT_RESYNC_INTERVAL, MIN_RESYNC_INTERVAL), likewise to keep
// matter.js out of cli.ts.
const DEFAULT_TIME_SYNC_INTERVAL = 86_400;
const MIN_TIME_SYNC_INTERVAL = 300;
const MAX_TIME_SYNC_INTERVAL = DEFAULT_TIME_SYNC_INTERVAL;

// Log level enums
const LOG_LEVELS = ["fatal", "critical", "error", "warning", "warn", "notice", "info", "debug", "verbose"] as const;
const SDK_LOG_LEVELS = ["none", "error", "progress", "detail", "automation"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface CliOptions {
    // Fabric configuration
    vendorId: number;
    fabricId: number | undefined;

    // Server configuration
    storagePath: string;
    port: number;
    listenAddress: string[] | null;

    // Logging configuration
    logLevel: LogLevel;
    logFile: string | null;

    // Network configuration
    primaryInterface: string | null;

    // Fabric configuration
    defaultFabricLabel: string | null;

    // Certificate configuration
    enableTestNetDcl: boolean;
    disableDclSeed: boolean;
    dclOffline: boolean;
    revocationSetsDir: string | null;
    certificatesDir: string | null;

    // Bluetooth configuration
    bluetoothAdapter: number | null;
    bleProxy: boolean;

    // OTA configuration
    disableOta: boolean;
    otaProviderDir: string | null;
    otaUploadMaxInFlight: number;
    otaUploadMaxSizeMb: number;

    // Time synchronization configuration
    enableTimeSync: boolean;
    timeSyncInterval: number;

    // Dashboard configuration
    disableDashboard: boolean;
    productionMode: boolean;

    // Thread Border Router configuration
    disableThreadDiagnostics: boolean;
    threadRestProbePort: number | null;

    // Custom cluster polling configuration
    customClusterPollInterval: number;

    // Subscription configuration
    disableAutoSubscription: boolean;
}

function parseIntOption(value: string): number {
    const parsed = parseInt(value, 10);
    if (isNaN(parsed)) {
        throw new Error(`Invalid integer: ${value}`);
    }
    return parsed;
}

function parsePositiveIntOption(value: string): number {
    const parsed = parseIntOption(value);
    if (parsed < 1) {
        throw new InvalidArgumentError(`Value must be at least 1, got: ${value}`);
    }
    return parsed;
}

export function parseTimeSyncIntervalOption(value: string): number {
    const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN;
    if (isNaN(parsed) || parsed < MIN_TIME_SYNC_INTERVAL || parsed > MAX_TIME_SYNC_INTERVAL) {
        throw new InvalidArgumentError(
            `Value must be between ${MIN_TIME_SYNC_INTERVAL} and ${MAX_TIME_SYNC_INTERVAL} seconds, got: ${value}`,
        );
    }
    return parsed;
}

export function parseCustomClusterPollIntervalOption(value: string): number {
    const parsed = parseInt(value, 10);
    if (isNaN(parsed) || parsed < MIN_CUSTOM_CLUSTER_POLL_INTERVAL || parsed > MAX_CUSTOM_CLUSTER_POLL_INTERVAL) {
        throw new InvalidArgumentError(
            `Value must be between ${MIN_CUSTOM_CLUSTER_POLL_INTERVAL} and ${MAX_CUSTOM_CLUSTER_POLL_INTERVAL} seconds, got: ${value}`,
        );
    }
    return parsed;
}

export function parseTcpPortOption(value: string): number {
    const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN;
    if (isNaN(parsed) || parsed < 1 || parsed > 65535) {
        throw new InvalidArgumentError(`Value must be a TCP port between 1 and 65535, got: ${value}`);
    }
    return parsed;
}

/** Splits a comma-separated LISTEN_ADDRESS value; docker/matterjs-server/healthcheck.sh probes the first entry the same way. */
export function parseListenAddressList(value: string): string[] {
    return value
        .split(",")
        .map(address => address.trim())
        .filter(address => address !== "");
}

/** Platforms whose noble bindings (WinRT, CoreBluetooth) use the system adapter and ignore the HCI ID. */
const PLATFORMS_WITHOUT_HCI_ID: ReadonlySet<NodeJS.Platform> = new Set(["win32", "darwin"]);

/**
 * Parses a `--bluetooth-adapter` / `BLUETOOTH_ADAPTER` value: an HCI ID, or a boolean so the environment can enable BLE
 * without an ID (`true`) or leave it off (`false` or empty). A number is always an HCI ID, so `1` means hci1.
 */
export function parseBluetoothAdapterOption(value: string): number | boolean {
    const normalized = value.trim().toLowerCase();
    if (/^\d+$/.test(normalized)) {
        return Number(normalized);
    }
    if (["true", "yes", "on"].includes(normalized)) {
        return true;
    }
    if (["", "false", "no", "off"].includes(normalized)) {
        return false;
    }
    throw new InvalidArgumentError(`Expected an HCI ID or true/false, got: "${value}"`);
}

/**
 * Resolves `--bluetooth-adapter` to an HCI ID, or `null` when BLE stays off. `true` means BLE without an ID: given as
 * the bare flag or as `BLUETOOTH_ADAPTER=true`. Only Windows and macOS accept that and use 0, which their noble
 * bindings ignore.
 *
 * @throws InvalidArgumentError when the ID is missing on any other platform
 */
export function bluetoothAdapterFrom(value: number | boolean | undefined, platform: NodeJS.Platform): number | null {
    if (value === undefined || value === false) {
        return null;
    }
    if (value !== true) {
        return value;
    }
    if (!PLATFORMS_WITHOUT_HCI_ID.has(platform)) {
        throw new InvalidArgumentError(
            "--bluetooth-adapter needs the HCI ID of the adapter (e.g. 0 for hci0). Only Windows and macOS accept it without an ID",
        );
    }
    return 0;
}

function collectAddresses(value: string, previous: string[]): string[] {
    return previous.concat(value);
}

function parseBooleanEnv(value: string | boolean | undefined): boolean {
    // Handle boolean values directly (e.g. when a flag is used without a value and Commander passes the preset boolean to the argParser, or when called programmatically)
    if (typeof value === "boolean") return value;

    const lower = (value ?? "").toLowerCase().trim();
    if (lower === "" || ["false", "0", "no", "off"].includes(lower)) return false;
    if (["true", "1", "yes", "on"].includes(lower)) return true;
    throw new InvalidArgumentError(`Invalid boolean value: "${value}". Use true/false, 1/0, yes/no, or on/off.`);
}

/** Deprecated options that are still accepted but no longer used */
const DEPRECATED_OPTIONS: Record<string, string> = {
    logLevelSdk: "--log-level-sdk",
    logNodeIds: "--log-node-ids",
    paaRootCertDir: "--paa-root-cert-dir",
    disableServerInteractions: "--disable-server-interactions",
};

export function parseCliArgs(argv?: string[]): CliOptions {
    const program = new Command();

    program.name("matter-server").description("Matter Controller Server using WebSockets.").version(VERSION);

    program
        .addOption(
            new Option("--vendorid <id>", "Vendor ID for the Fabric")
                .argParser(parseIntOption)
                .default(DEFAULT_VENDOR_ID)
                .env("VENDOR_ID"),
        )
        .addOption(
            new Option("--fabricid <id>", "Fabric ID for the Fabric (random if not specified)")
                .argParser(parseIntOption)
                .default(DEFAULT_FABRIC_ID)
                .env("FABRIC_ID"),
        )
        .addOption(
            new Option("--storage-path <path>", "Storage path to keep persistent data")
                .default(DEFAULT_STORAGE_PATH)
                .env("STORAGE_PATH"),
        )
        .addOption(
            new Option("--port <port>", "TCP Port for WebSocket server (0 binds a free port)")
                .argParser(parseIntOption)
                .default(DEFAULT_PORT)
                .env("PORT"),
        )
        .option(
            "--listen-address <address>",
            "IP address, interface name or absolute unix socket path to bind WebSocket server (repeatable via CLI, comma-separated via env: LISTEN_ADDRESS)",
            collectAddresses,
            [],
        )
        .addOption(
            new Option("--log-level <level>", "Global logging level")
                .choices(LOG_LEVELS)
                .default("info")
                .env("LOG_LEVEL"),
        )
        .addOption(new Option("--log-file <path>", "Log file path (optional)").env("LOG_FILE"))
        .addOption(
            new Option("--primary-interface <interface>", "Primary network interface for link-local addresses").env(
                "PRIMARY_INTERFACE",
            ),
        )
        .addOption(
            new Option(
                "--default-fabric-label <label>",
                "Pin the fabric label to this value, cut to 32 UTF-8 bytes, and ignore set_default_fabric_label WebSocket requests",
            ).env("DEFAULT_FABRIC_LABEL"),
        )
        .addOption(
            new Option(
                "--enable-test-net-dcl [value]",
                "Enable test-net DCL certificates and OTA updates additionally to Production DCL; also commissions devices that do not report the vendor or product id the Certification Declaration is checked against",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("ENABLE_TEST_NET_DCL"),
        )
        .addOption(
            new Option(
                "--disable-dcl-seed [value]",
                "Disable bundled offline DCL seed (PAA roots, CD signers, vendors); rely on network DCL only",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DISABLE_DCL_SEED"),
        )
        .addOption(
            new Option(
                "--dcl-offline [value]",
                "Never contact the DCL for attestation certificates; use only the bundled seed and certificates already stored",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DCL_OFFLINE"),
        )
        .addOption(
            new Option(
                "--revocation-sets-dir <path>",
                "Directory with device attestation revocation sets (*.json) to install at start",
            ).env("REVOCATION_SETS_DIR"),
        )
        .addOption(
            new Option(
                "--certificates-dir <path>",
                "Directory with PAA certificates (*.paa.der, *.paa.pem) to import into the trust store at start",
            ).env("CERTIFICATES_DIR"),
        )
        .addOption(
            new Option(
                "--bluetooth-adapter [id]",
                "Enable local BLE with this Bluetooth adapter HCI ID (e.g., 0 for hci0); the ID is optional on Windows and macOS",
            )
                .argParser(parseBluetoothAdapterOption)
                .env("BLUETOOTH_ADAPTER"),
        )
        .addOption(
            new Option("--ble-proxy [value]", "Enable BLE proxy mode (for remote BLE via WebSocket)")
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("BLE_PROXY"),
        )
        .addOption(
            new Option("--disable-ota [value]", "Disable OTA update functionality")
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DISABLE_OTA"),
        )
        .addOption(new Option("--ota-provider-dir <path>", "Directory for OTA Provider files").env("OTA_PROVIDER_DIR"))
        .addOption(
            new Option(
                "--ota-upload-max-in-flight <count>",
                "Maximum number of OTA firmware uploads that may be reserved or transferring at once",
            )
                .argParser(parsePositiveIntOption)
                .default(DEFAULT_OTA_UPLOAD_MAX_IN_FLIGHT)
                .env("OTA_UPLOAD_MAX_IN_FLIGHT"),
        )
        .addOption(
            new Option("--ota-upload-max-size-mb <size>", "Maximum size in MB of an uploaded OTA firmware image")
                .argParser(parsePositiveIntOption)
                .default(DEFAULT_OTA_UPLOAD_MAX_SIZE_MB)
                .env("OTA_UPLOAD_MAX_SIZE_MB"),
        )
        .addOption(
            new Option(
                "--enable-time-sync [value]",
                "Enable time synchronization for nodes with the TimeSynchronization cluster. Only enable when host NTP is reliable.",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("ENABLE_TIME_SYNC"),
        )
        .addOption(
            new Option(
                "--time-sync-interval <seconds>",
                "Interval in seconds between periodic time synchronizations, with --enable-time-sync. Lower it when a device's clock drifts noticeably within a day; it applies to every time-sync-capable node, so a shorter interval adds periodic traffic to all of them, battery devices included.",
            )
                .argParser(parseTimeSyncIntervalOption)
                .default(DEFAULT_TIME_SYNC_INTERVAL)
                .env("TIME_SYNC_INTERVAL"),
        )
        .addOption(
            new Option("--disable-dashboard [value]", "Disable the web dashboard")
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DISABLE_DASHBOARD"),
        )
        .addOption(
            new Option(
                "--disable-thread-diagnostics [value]",
                "Disable the Thread Network diagnostics feature (Border Router mDNS discovery, REST/CoAP probing and diagnostic queries, plus the periodic refresh of node neighbor/route tables). Matter-over-Thread commissioning is unaffected.",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DISABLE_THREAD_DIAGNOSTICS"),
        )
        .addOption(
            new Option(
                "--thread-rest-probe-port <port>",
                "TCP port of the OTBR REST API probed on discovered Thread Border Routers (default: 8081). Set it when the Border Router exposes its REST API elsewhere, e.g. 8080.",
            )
                .argParser(parseTcpPortOption)
                .env("THREAD_REST_PROBE_PORT"),
        )
        .addOption(
            new Option(
                "--custom-cluster-poll-interval <seconds>",
                "Interval in seconds for polling custom cluster attributes that do not support subscriptions (legacy Eve Energy devices). Raise it to reduce periodic Thread traffic at the cost of less current energy readings.",
            )
                .argParser(parseCustomClusterPollIntervalOption)
                .default(DEFAULT_CUSTOM_CLUSTER_POLL_INTERVAL)
                .env("CUSTOM_CLUSTER_POLL_INTERVAL"),
        )
        .addOption(
            new Option(
                "--disable-auto-subscription [value]",
                "Do not subscribe to nodes automatically, neither after commissioning nor on start, and run no polling, time sync, fabric label push or OTA update check, and no Border Router discovery until a client asks for Thread data. You are responsible for subscribing as needed. Only recommended for very special use cases.",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("DISABLE_AUTO_SUBSCRIPTION"),
        )
        .addOption(
            new Option(
                "--production-mode [value]",
                "Force dashboard production mode (auto-connect to server). Use when running behind a reverse proxy.",
            )
                .argParser(parseBooleanEnv)
                .preset(true)
                .default(false)
                .env("PRODUCTION_MODE"),
        )
        // Deprecated options - still accepted for backwards compatibility
        .addOption(
            new Option("--log-level-sdk <level>", "Matter SDK logging level (deprecated, no longer used)")
                .choices(SDK_LOG_LEVELS)
                .hideHelp(),
        )
        .option("--log-node-ids <ids...>", "Node IDs to filter logs (deprecated, no longer used)")
        .option("--paa-root-cert-dir <path>", "Directory for PAA root certificates (deprecated, no longer used)")
        .option("--disable-server-interactions", "Disable server cluster interactions (deprecated, no longer used)");

    program.parse(argv);
    const opts = program.opts();

    if (opts.dclOffline && opts.disableDclSeed) {
        program.error("error: --dcl-offline needs the DCL seed, so it cannot be combined with --disable-dcl-seed");
    }

    let bluetoothAdapter: number | null = null;
    try {
        bluetoothAdapter = bluetoothAdapterFrom(opts.bluetoothAdapter, process.platform);
    } catch (error) {
        if (!(error instanceof InvalidArgumentError)) throw error;
        program.error(`error: ${error.message}`);
    }

    // Warn about deprecated options if used
    for (const [key, flag] of Object.entries(DEPRECATED_OPTIONS)) {
        if (opts[key] !== undefined && opts[key] !== false) {
            console.warn(`Warning: ${flag} is deprecated and no longer supported. This option will be ignored.`);
        }
    }

    if (!opts.enableTimeSync && program.getOptionValueSource("timeSyncInterval") !== "default") {
        console.warn("Warning: --time-sync-interval has no effect without --enable-time-sync.");
    }

    let listenAddress: string[] | null = null;
    if (Array.isArray(opts.listenAddress) && opts.listenAddress.length > 0) {
        listenAddress = opts.listenAddress;
    } else if (process.env.LISTEN_ADDRESS) {
        const addresses = parseListenAddressList(process.env.LISTEN_ADDRESS);
        listenAddress = addresses.length > 0 ? addresses : null;
    }

    // Substitute {{interface}} patterns with all its IP addresses
    if (listenAddress) {
        const interfaces = networkInterfaces();
        listenAddress = listenAddress.flatMap(address => {
            if (interfaces[address]) {
                const interfaceAddresses = interfaces[address];

                // Add scope to ipv6 link local addresses
                const normalizedInterfaceAddresses = interfaceAddresses.map(a =>
                    a.address.toLowerCase().startsWith("fe80:") && !a.address.includes("%")
                        ? `${a.address}%${address}`
                        : a.address,
                );

                if (normalizedInterfaceAddresses.length === 0) {
                    throw new InvalidArgumentError(`No valid IP address found for interface ${address}`);
                }

                return normalizedInterfaceAddresses;
            }
            return [address];
        });
        // An interface and one of its own IPs would otherwise bind the same address twice (EADDRINUSE).
        listenAddress = [...new Set(listenAddress)];
    }
    return {
        vendorId: opts.vendorid,
        fabricId: opts.fabricid ?? undefined,
        storagePath: opts.storagePath,
        port: opts.port,
        listenAddress,
        logLevel: opts.logLevel,
        logFile: opts.logFile ?? null,
        primaryInterface: opts.primaryInterface ?? null,
        defaultFabricLabel: opts.defaultFabricLabel ?? null,
        enableTestNetDcl: opts.enableTestNetDcl,
        disableDclSeed: opts.disableDclSeed,
        dclOffline: opts.dclOffline,
        revocationSetsDir: opts.revocationSetsDir ?? null,
        certificatesDir: opts.certificatesDir ?? null,
        bluetoothAdapter,
        bleProxy: opts.bleProxy,
        disableOta: opts.disableOta,
        otaProviderDir: opts.otaProviderDir ?? null,
        otaUploadMaxInFlight: opts.otaUploadMaxInFlight,
        otaUploadMaxSizeMb: opts.otaUploadMaxSizeMb,
        enableTimeSync: opts.enableTimeSync,
        timeSyncInterval: opts.timeSyncInterval,
        disableDashboard: opts.disableDashboard,
        productionMode: opts.productionMode,
        disableThreadDiagnostics: opts.disableThreadDiagnostics,
        threadRestProbePort: opts.threadRestProbePort ?? null,
        customClusterPollInterval: opts.customClusterPollInterval,
        disableAutoSubscription: opts.disableAutoSubscription,
    };
}

// Export parsed options as singleton for use across modules
let cliOptions: CliOptions | undefined;
let originalArgv: string[] = [];

export function getCliOptions(): CliOptions {
    if (!cliOptions) {
        originalArgv = process.argv.slice(2);
        cliOptions = parseCliArgs();
    }
    return cliOptions;
}

/**
 * Command-line arguments as passed to the process, captured before
 * {@link pre-init} strips `process.argv` to keep matter.js from re-interpreting
 * our flags as its own environment variables.
 */
export function getOriginalArgv(): string[] {
    return originalArgv;
}
