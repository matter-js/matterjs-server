/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { cdSigners, paaRoots, vendors } from "@matter/dcl-data/node";
import {
    Bytes,
    CommissioningClient,
    Crypto,
    DclBehavior,
    Duration,
    EndpointNumber,
    Environment,
    FabricId,
    GlobalFabricId,
    Logger,
    ImplementationError,
    MatterAggregateError,
    Millis,
    NodeId,
    SharedEnvironmentServices,
    SoftwareUpdateManager,
    Time,
    Timestamp,
} from "@matter/main";
import { DclCertificateService, DclVendorInfoService, OperationalDataset, VendorInfo } from "@matter/main/protocol";
import { VendorId } from "@matter/main/types";
import { Endpoint } from "@matter/node";
import {
    BorderRouterRegistry,
    connectMeshcop,
    OtbrRestClient,
    OtbrRestDiagnosticSource,
    ThreadCredentialsRegistry,
} from "@matter/thread-br-client";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { CameraStreamManager } from "../camera/CameraStreamManager.js";
import { MatterCameraDeviceIo } from "../camera/MatterCameraDeviceIo.js";
import { LockSchedules } from "../lock/lockSchedules.js";
import { MatterLockDeviceIo } from "../lock/MatterLockDeviceIo.js";
import { ConfigStorage } from "../server/ConfigStorage.js";
import { ServerError } from "../types/WebSocketMessageTypes.js";
import { CameraControllerEndpoint, ControllerCommandHandler } from "./ControllerCommandHandler.js";
import { ControllerNode, createControllerNode } from "./ControllerNode.js";
import { LegacyDataInjector, LegacyServerData } from "./LegacyDataInjector.js";
import { NetworkTopologyService } from "./NetworkTopologyService.js";
import { OtaImageInfo, OtaUploadOptions, OtaUploadRegistry } from "./OtaUploadRegistry.js";
import { resolveServerId } from "./ServerIdResolver.js";
import { ThreadDiagnosticsService } from "./ThreadDiagnosticsService.js";

const logger = Logger.get("MatterController");

const BACKGROUND_INIT_STOP_TIMEOUT_MS = 2000;

let bleSupportLoaded: Promise<void> | undefined;

// Lazy-load the optional `@matter/nodejs-ble` so a missing install only fails when BLE is enabled.
// In BLE proxy mode the proxy provides its own Ble implementation and the host does not
// need a local BLE adapter or `@matter/nodejs-ble` — skip the import entirely.
async function loadBleSupport(environment: Environment, bleProxyEnabled: boolean): Promise<void> {
    if (!environment.vars.get("ble.enable", false)) return;
    if (bleProxyEnabled) return;
    if (bleSupportLoaded === undefined) {
        bleSupportLoaded = (async () => {
            try {
                await import("@matter/nodejs-ble");
            } catch (error) {
                logger.error(
                    `Failed to load '@matter/nodejs-ble'. Disable BLE or ensure the package is installed.`,
                    error,
                );
                throw error;
            }
        })();
    }
    return bleSupportLoaded;
}

export async function computeCompressedNodeId(
    crypto: Crypto,
    fabricId: number | bigint,
    caKey: Bytes,
): Promise<string> {
    return (await GlobalFabricId.compute(crypto, FabricId(fabricId), caKey)).toString();
}

export interface MatterControllerOptions {
    enableTestNetDcl?: boolean;
    disableOtaProvider?: boolean;
    /** Disable bundled offline DCL seed data (PAA roots, CD signers, vendors). When true, only network DCL is used. */
    disableDclSeed?: boolean;
    /**
     * Never contact the DCL or GitHub for attestation certificates and run no certificate updates or revocation checks;
     * the trust store is the bundled seed plus certificates stored by earlier runs. Vendor information comes from the
     * seed and storage, and OTA update checks do not query the DCL.
     */
    dclOffline?: boolean;
    /** Server ID for storage. Default is "server", but may be "server-<hex(fabricId)>-<hex(vendorId)>" for multi-fabric support */
    serverId?: string;
    /** Server version string (e.g., "0.2.10" or "0.2.10-alpha.0"). Used for BasicInformation cluster. */
    serverVersion?: string;
    /** BLE proxy mode: skip the `@matter/nodejs-ble` import; caller supplies the Ble implementation. */
    bleProxyEnabled?: boolean;
    /** Enable time synchronization for nodes with the TimeSynchronization cluster. Only enable when host NTP is reliable. */
    enableTimeSync?: boolean;
    /**
     * Disable the Thread Border Router subsystem: no mDNS BR discovery, no REST/CoAP
     * probing or diagnostics. Matter-over-Thread commissioning (which reads the stored
     * dataset from config) is unaffected. Defaults to false.
     */
    disableThreadDiagnostics?: boolean;
    /**
     * TCP port of the OTBR REST API probed on discovered Border Routers. Defaults to
     * {@link ThreadDiagnosticsService.DEFAULT_REST_PROBE_PORT}.
     */
    threadRestProbePort?: number;
    /** Staging directory and limits for two-step OTA firmware uploads. */
    otaUpload?: OtaUploadOptions;
    /**
     * Interval between polling cycles for custom cluster attributes that do not support subscriptions
     * (legacy Eve Energy devices). Defaults to, and is floored at, 60 seconds.
     */
    customClusterPollInterval?: Duration;
    /**
     * Do not subscribe to peers on our own, neither after commissioning nor when the server starts, unless switched on
     * per peer. Defaults to false.
     */
    disableAutoSubscription?: boolean;
}

/**
 * Decode a stored Thread operational dataset hex string and register the resulting
 * credentials. Logs the public extPanId + network name; never logs `pskc` or
 * `networkKey`. Empty / undefined input is a no-op. Errors are caught and warned —
 * the registry is best-effort so a malformed hex blob in storage doesn't block boot
 * or block a successful storage write in the WS path.
 *
 * Returns the parsed {@link OperationalDataset} on success so callers that need
 * downstream fields (e.g. extPanId for reconciliation) can avoid a second decode.
 */
export function registerThreadCredentialsFromHex(
    credentials: ThreadCredentialsRegistry,
    hex: string | undefined,
    source: string,
): OperationalDataset | undefined {
    if (hex === undefined || hex === "") return undefined;
    try {
        const ds = OperationalDataset.decode(hex);
        credentials.register(ds);
        logger.info(`Registered Thread credentials from ${source} (${formatDatasetForLog(ds)})`);
        return ds;
    } catch (e) {
        logger.warn(`Could not register Thread credentials from ${source}: ${e}`);
        return undefined;
    }
}

function formatDatasetForLog(ds: OperationalDataset): string {
    const fields = new Array<string>();
    fields.push(`xp=${ds.extPanId === undefined ? "?" : Bytes.toHex(ds.extPanId).toUpperCase()}`);
    fields.push(`network="${ds.networkName ?? ""}"`);
    if (ds.channel !== undefined) fields.push(`ch=${ds.channel}`);
    if (ds.panId !== undefined) fields.push(`panId=0x${ds.panId.toString(16).padStart(4, "0").toUpperCase()}`);
    if (ds.meshLocalPrefix !== undefined) fields.push(`mlPrefix=${Bytes.toHex(ds.meshLocalPrefix).toUpperCase()}`);
    if (ds.activeTimestamp !== undefined) fields.push(`activeTs=${Bytes.toHex(ds.activeTimestamp).toUpperCase()}`);
    if (ds.pendingTimestamp !== undefined) fields.push(`pendingTs=${Bytes.toHex(ds.pendingTimestamp).toUpperCase()}`);
    fields.push(`pskc=${ds.pskc !== undefined ? "set" : "missing"}`);
    fields.push(`networkKey=${ds.networkKey !== undefined ? "set" : "missing"}`);
    if (ds.securityPolicy !== undefined) {
        fields.push(
            `secPolicy=rotation${ds.securityPolicy.rotationTime}h/flags=0x${ds.securityPolicy.flags.toString(16).padStart(4, "0").toUpperCase()}`,
        );
    }
    if (ds.unknownTlvs.length > 0) fields.push(`unknownTlvs=${ds.unknownTlvs.length}`);
    return fields.join(", ");
}

/**
 * The attribute reader {@link NetworkTopologyService} refreshes through.
 *
 * `fabricFiltered` MUST stay `true`: matter.js only integrates a read into the subscribed
 * datasource when the read's filter matches the subscription's (which defaults to filtered),
 * so a `false` read is discarded — no cache write, no `attributeChanged`, and the rebuild that
 * follows sees the same stale values the refresh was issued to replace.
 */
export function topologyAttributeReader(
    handler: Pick<ControllerCommandHandler, "handleReadAttributes">,
): (nodeId: number | bigint, paths: string[]) => Promise<void> {
    return (nodeId, paths) => handler.handleReadAttributes(NodeId(nodeId), paths, true).then(() => undefined);
}

/**
 * Split an `OtbrRestCapability.baseUrl` (e.g. `http://[fd00::1]:8081`) into the
 * host + port the {@link OtbrRestClient} constructor expects. Square-bracketed
 * IPv6 hosts are stripped — the client wraps them again itself. `URL` drops a
 * scheme-default port, so an OTBR probed on 80 must resolve to 80, not to the
 * probe default.
 */
export function parseRestBaseUrl(baseUrl: string): { host: string; port: number } {
    const url = new URL(baseUrl);
    let host = url.hostname;
    if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
    const port = url.port === "" ? (url.protocol === "https:" ? 443 : 80) : Number(url.port);
    return { host, port };
}

export class MatterController {
    #env: Environment;
    #controller?: ControllerNode;
    #commandHandler?: ControllerCommandHandler;
    #config: ConfigStorage;
    #serverId: string;
    #serverVersion: string;
    #legacyCommissionedDates?: Map<string, Timestamp>;
    #enableTestNetDcl = false;
    #disableOtaProvider = true;
    #disableDclSeed = false;
    #dclOffline = false;
    #bleProxyEnabled = false;
    #enableTimeSync = false;
    #threadDiagnosticsDisabled = false;
    #customClusterPollInterval?: Duration;
    #disableAutoSubscription = false;
    #otaUploadOptions: OtaUploadOptions = {};
    #otaUploads?: OtaUploadRegistry;
    readonly #borderRouterRegistry: BorderRouterRegistry;
    #borderRouterDiscoveryStarted = false;
    /** Background init tasks kept off the node-init critical path but given a bounded chance to settle on stop(). */
    readonly #backgroundInit = new Array<Promise<unknown>>();
    #stopped = false;
    #legacyDataMigrated = false;
    readonly #credentials = new ThreadCredentialsRegistry();
    readonly #threadDiagnostics: ThreadDiagnosticsService;
    #networkTopology?: NetworkTopologyService;
    #cameraStreams?: CameraStreamManager;
    #lockSchedules?: LockSchedules;
    #services: SharedEnvironmentServices;

    static async create(
        environment: Environment,
        config: ConfigStorage,
        options: MatterControllerOptions,
        legacyData?: LegacyServerData,
    ) {
        await loadBleSupport(environment, options.bleProxyEnabled ?? false);

        // Resolve the server ID to use
        const serverId = await resolveServerId(
            environment,
            config,
            options,
            legacyData?.vendorId,
            legacyData?.fabricId,
        );

        const instance = new MatterController(environment, config, options, serverId);

        const commissionedDates = new Map<string, Timestamp>();
        if (legacyData !== undefined) {
            const crypto = environment.get(Crypto);
            const baseStorage = await config.service.open(serverId);
            try {
                const { credentials, fabric, nodeData } = legacyData;
                if (credentials !== undefined && fabric !== undefined) {
                    instance.#legacyDataMigrated = await LegacyDataInjector.injectCredentials(
                        baseStorage,
                        crypto,
                        credentials,
                        fabric,
                    );
                } else if (credentials !== undefined || fabric !== undefined || nodeData !== undefined) {
                    logger.warn(
                        "The Python Matter Server data lacks the controller CA or fabric, so it is not migrated.",
                    );
                }
                if (
                    instance.#legacyDataMigrated &&
                    (await LegacyDataInjector.injectNodeData(
                        baseStorage,
                        legacyData.nodeData,
                        legacyData.fabric?.fabricIndex,
                    )) &&
                    legacyData.nodeData !== undefined
                ) {
                    for (const [nodeIdStr, data] of Object.entries(legacyData.nodeData.nodes)) {
                        const { date_commissioned: commissionedAt } = data;
                        commissionedDates.set(nodeIdStr, Timestamp(new Date(commissionedAt).getTime()));
                    }
                }

                // Check if the nextNodeId needs to be updated based on legacy data
                const lastNodeId = legacyData.nodeData?.last_node_id;
                if (typeof lastNodeId === "number" || typeof lastNodeId === "bigint") {
                    // Compare as BigInt to safely handle both number and bigint types
                    if (BigInt(config.nextNodeId) <= BigInt(lastNodeId)) {
                        const newNextNodeId = BigInt(lastNodeId) + 10n;
                        logger.info(
                            `Updating nextNodeId from ${config.nextNodeId} to ${newNextNodeId} (legacy last_node_id: ${lastNodeId})`,
                        );
                        await config.set({ nextNodeId: newNextNodeId });
                    }
                }
            } finally {
                await baseStorage.close();
            }
        }

        await instance.initialize(legacyData?.vendorId, legacyData?.fabricId, commissionedDates);
        return instance;
    }

    constructor(environment: Environment, config: ConfigStorage, options: MatterControllerOptions, serverId: string) {
        this.#env = environment;
        this.#borderRouterRegistry = new BorderRouterRegistry(this.#env);
        this.#config = config;
        this.#serverId = serverId;
        this.#serverVersion = options.serverVersion ?? "0.0.0";
        this.#enableTestNetDcl = options.enableTestNetDcl ?? this.#enableTestNetDcl;
        this.#disableOtaProvider = options.disableOtaProvider ?? this.#disableOtaProvider;
        this.#disableDclSeed = options.disableDclSeed ?? this.#disableDclSeed;
        this.#dclOffline = options.dclOffline ?? this.#dclOffline;
        if (this.#dclOffline && this.#disableDclSeed) {
            throw new ImplementationError(
                "dclOffline needs the DCL seed, so it cannot be combined with disableDclSeed",
            );
        }
        this.#bleProxyEnabled = options.bleProxyEnabled ?? this.#bleProxyEnabled;
        this.#enableTimeSync = options.enableTimeSync ?? this.#enableTimeSync;
        this.#threadDiagnosticsDisabled = options.disableThreadDiagnostics ?? this.#threadDiagnosticsDisabled;
        this.#customClusterPollInterval = options.customClusterPollInterval;
        this.#disableAutoSubscription = options.disableAutoSubscription ?? this.#disableAutoSubscription;
        this.#otaUploadOptions = options.otaUpload ?? this.#otaUploadOptions;
        this.#services = this.#env.asDependent();
        this.#threadDiagnostics = new ThreadDiagnosticsService({
            enabled: !this.#threadDiagnosticsDisabled,
            restProbePort: options.threadRestProbePort,
            borderRouters: this.#borderRouterRegistry,
            credentials: this.#credentials,
            makeRestSource: cap => {
                const { host, port } = parseRestBaseUrl(cap.baseUrl);
                return new OtbrRestDiagnosticSource(new OtbrRestClient({ host, port }), cap);
            },
            makeMeshcopSource: (creds, br) => connectMeshcop({ environment: this.#env, creds, br }),
            bootstrapCredentialsFromRest: async cap => {
                const { host, port } = parseRestBaseUrl(cap.baseUrl);
                const ds = await new OtbrRestClient({ host, port }).getActiveDataset();
                if (ds === undefined) return;
                this.#credentials.register(ds);
                logger.info(`Registered Thread credentials from rest:${cap.baseUrl} (${formatDatasetForLog(ds)})`);
            },
        });
    }

    protected async initialize(
        vendorId?: number,
        fabricId?: number | bigint,
        legacyCommissionedDates?: Map<string, Timestamp>,
    ) {
        this.#legacyCommissionedDates = legacyCommissionedDates?.size ? legacyCommissionedDates : undefined;

        // Mimic Dcl configuration from DCL Behavior override settings
        const dclConfig = this.#env.vars.has("dcl.productionurl")
            ? { url: this.#env.vars.string("dcl.productionurl") }
            : undefined;
        const testDclConfig = this.#env.vars.has("dcl.testurl")
            ? { url: this.#env.vars.string("dcl.testurl") }
            : undefined;
        const fetchTestCertificates = this.#env.vars.get("dcl.fetchtestcertificates", true);
        // The seed contains the GitHub dev certificates; fetching them uses up GitHub's API limit of 60 requests per hour per IP
        const fetchGithubCertificates = this.#env.vars.get("dcl.fetchgithubcertificates", this.#disableDclSeed);

        // Register DCL services on the root environment; DclBehavior picks them up.
        // When seeding is enabled (default), pre-populate from the bundled offline snapshot so
        // commissioning works without internet access.
        //
        // Test PAA roots/CD signers are always loaded (fetchTestCertificates, unless turned off by ENV
        // variables). Trust is gated separately via acceptTestCertificates: a test device is only
        // commissioned when enableTestNetDcl is set; otherwise the attestation validator reports
        // TrustedAsTestCertificate and onAttestationFailure rejects with an actionable hint (when no other check
        // fails) instead of an opaque PaaNotTrusted.
        const trustTestCertificates = this.#enableTestNetDcl;
        if (this.#disableDclSeed) {
            new DclCertificateService(this.#env.root, {
                dclConfig,
                testDclConfig,
                fetchTestCertificates,
                fetchGithubCertificates,
                acceptTestCertificates: trustTestCertificates,
            });
        } else {
            new DclCertificateService(this.#env.root, {
                dclConfig,
                testDclConfig,
                fetchTestCertificates,
                fetchGithubCertificates,
                acceptTestCertificates: trustTestCertificates,
                offline: this.#dclOffline,
                seed: {
                    paaRoots: paaRoots({ includeTest: true }),
                    cdSigners: cdSigners({ includeTest: true }),
                },
            });
            new DclVendorInfoService(this.#env.root, {
                dclConfig,
                offline: this.#dclOffline,
                seed: { vendors: vendors({ includeTest: trustTestCertificates }) },
            });
            this.#services.get(DclVendorInfoService);
        }
        this.#services.get(DclCertificateService);

        this.#controller = await createControllerNode({
            environment: this.#env,
            id: this.#serverId,
            adminVendorId: vendorId !== undefined ? VendorId(vendorId) : undefined,
            adminFabricId: fabricId !== undefined ? FabricId(fabricId) : undefined,
            adminFabricLabel: this.#config.fabricLabel,
            serverVersion: this.#serverVersion,
            enableOtaProvider: !this.#disableOtaProvider,
            peerSettingsRepair: this.#config,
            disableAutoSubscription: this.#disableAutoSubscription,
            dcl: { acceptTestCertificates: this.#enableTestNetDcl, offline: this.#dclOffline },
        });
    }

    get commandHandler() {
        const controller = this.#controller;
        if (controller === undefined) {
            throw ServerError.sdkStackError("Controller is not initialized");
        }
        if (this.#commandHandler === undefined) {
            this.#commandHandler = new ControllerCommandHandler(controller, {
                bleEnabled: this.#env.vars.get("ble.enable", false),
                bleProxyEnabled: this.#bleProxyEnabled,
                otaEnabled: !this.#disableOtaProvider,
                timeSyncEnabled: this.#enableTimeSync,
                threadDiagnosticsEnabled: !this.#threadDiagnosticsDisabled,
                customClusterPollInterval: this.#customClusterPollInterval,
                disableAutoSubscription: this.#disableAutoSubscription,
                testNetDclEnabled: this.#enableTestNetDcl,
            });

            this.#commandHandler.events.started.once(async () => {
                if (this.#stopped) return;

                const initPromises = new Array<Promise<unknown>>();

                if (this.#legacyCommissionedDates !== undefined) {
                    initPromises.push(this.injectCommissionedDates());
                }

                // Fire-and-forget: consumers (getAllVendors) await its construction lazily, so this
                // only pre-warms to spare the first request the DCL fetch latency — node init needn't wait.
                this.#trackBackgroundInit(this.vendorInfoService(), "Vendor info preload failed");
                // initPromises.push(this.certificateService()); // postponed to commissioning needs

                if (this.localOtaImagesEnabled) {
                    initPromises.push(this.#enableTestOtaImages());
                }

                if (!this.#threadDiagnosticsDisabled) {
                    if (!this.#disableAutoSubscription) {
                        this.startBorderRouterDiscovery();
                    }
                    this.#registerStoredThreadCredentials();
                }

                try {
                    await MatterAggregateError.allSettled(initPromises);
                } catch (error) {
                    logger.error("Error initializing controller additional services", error);
                }
            });
        }

        return this.#commandHandler;
    }

    /**
     * Start Border Router discovery, which also probes every Border Router found for a REST API. Started with the
     * controller, except with auto subscription disabled: then the first command that needs Border Routers starts it.
     * Never gates node init or WebSocket availability. Returns true when this call started it.
     */
    startBorderRouterDiscovery(): boolean {
        if (this.#threadDiagnosticsDisabled || this.#stopped || this.#borderRouterDiscoveryStarted) {
            return false;
        }
        this.#borderRouterDiscoveryStarted = true;
        this.#trackBackgroundInit(this.#borderRouterRegistry.start(), "Border router registry start failed");
        return true;
    }

    get borderRouters(): BorderRouterRegistry {
        return this.#borderRouterRegistry;
    }

    /** Whether this start migrated, or kept using, the Python Matter Server data passed to {@link create}. */
    get legacyDataMigrated(): boolean {
        return this.#legacyDataMigrated;
    }

    /** False when the OTA provider (and with it firmware upload) is disabled via `disableOtaProvider`. */
    get otaEnabled(): boolean {
        return !this.#disableOtaProvider;
    }

    /** True when the OTA provider runs with test images allowed, without which it serves no local image. */
    get localOtaImagesEnabled(): boolean {
        return !this.#disableOtaProvider && this.#enableTestNetDcl;
    }

    /** Reservations and staging for the two-step OTA upload (`initiate_ota_upload`, then HTTP POST). */
    get otaUploads(): OtaUploadRegistry {
        return (this.#otaUploads ??= new OtaUploadRegistry(this, this.#otaUploadOptions));
    }

    get credentials(): ThreadCredentialsRegistry {
        return this.#credentials;
    }

    /** False when the Thread BR subsystem is disabled via `disableThreadDiagnostics`. */
    get threadDiagnosticsEnabled(): boolean {
        return !this.#threadDiagnosticsDisabled;
    }

    get threadDiagnostics(): ThreadDiagnosticsService {
        return this.#threadDiagnostics;
    }

    /**
     * Lazily-constructed network topology service. Created on first access (i.e. the first
     * client that queries/subscribes topology), wired to the command handler's node cache +
     * events and the Border Router registry. Reused across connections. Throws once the
     * controller is stopped rather than starting a service nothing will shut down again.
     */
    get networkTopology(): NetworkTopologyService {
        if (this.#networkTopology === undefined) {
            if (this.#stopped) {
                throw new Error("Controller is stopped");
            }
            const handler = this.commandHandler;
            this.#networkTopology = new NetworkTopologyService({
                listNodes: () => handler.getNodeIds().map(nodeId => handler.getNodeDetails(nodeId)),
                readAttributes: topologyAttributeReader(handler),
                borderRouters: this.#borderRouterRegistry,
                controllerEvents: {
                    attributeChanged: handler.events.attributeChanged,
                    nodeAvailabilityChanged: handler.events.nodeAvailabilityChanged,
                    nodeAdded: handler.events.nodeAdded,
                    nodeDecommissioned: handler.events.nodeDecommissioned,
                },
            });
        }
        return this.#networkTopology;
    }

    get lockSchedules(): LockSchedules {
        if (this.#lockSchedules === undefined) {
            if (this.#stopped) {
                throw ServerError.sdkStackError("Controller is stopped");
            }
            this.#lockSchedules = new LockSchedules(new MatterLockDeviceIo(this.commandHandler));
        }
        return this.#lockSchedules;
    }

    get cameraStreams(): CameraStreamManager {
        if (this.#cameraStreams === undefined) {
            if (this.#stopped) {
                throw ServerError.sdkStackError("Controller is stopped");
            }
            const handler = this.commandHandler;
            const manager = new CameraStreamManager(new MatterCameraDeviceIo(handler));
            handler.events.webRtcCallback.on(data => {
                if (data.event_type !== "end") return;
                // Deferred: connection observers of this same emit still resolve the session's owner from
                // the entry, and a throw inside the emit would abort it for them.
                Promise.resolve()
                    .then(() =>
                        manager.endedByPeer(
                            NodeId(data.node_id),
                            EndpointNumber(data.endpoint_id),
                            data.webrtc_session_id,
                            data.data?.reason,
                        ),
                    )
                    .catch(error => logger.warn("Failed to drop the camera session a peer ended:", error));
            });
            // Shared Observables: an uncaught throw here aborts the emit for every other listener.
            handler.events.webRtcProviderSessionsReported.on((nodeId, endpointId, present, restarted) => {
                try {
                    manager.sessionsReported(nodeId, endpointId, present, restarted);
                } catch (error) {
                    logger.warn("Failed to apply a camera's session report:", error);
                }
            });
            manager.events.sessionVanished.on(gone => {
                handler
                    .removeTrackedWebRtcSession(gone.webRtcSessionId, gone.nodeId, gone.endpointId)
                    .catch(error => logger.warn("Failed to drop a vanished camera session:", error));
            });
            handler.events.nodeDecommissioned.on(nodeId => {
                try {
                    manager.nodeRemoved(nodeId);
                } catch (error) {
                    logger.warn("Failed to drop the camera sessions of a removed node:", error);
                }
            });
            this.#cameraStreams = manager;
        }
        return this.#cameraStreams;
    }

    /** For cleanup paths: never constructs the manager and never throws. */
    get cameraStreamsIfCreated(): CameraStreamManager | undefined {
        return this.#cameraStreams;
    }

    #registerStoredThreadCredentials(): void {
        for (const entry of this.#config.listThreadCredentials()) {
            registerThreadCredentialsFromHex(this.#credentials, entry.dataset, `stored:${entry.id}`);
        }
    }

    get webRtcRequestor(): Endpoint<CameraControllerEndpoint> {
        if (this.#controller === undefined) {
            throw new Error("WebRTC requestor endpoint not initialized");
        }
        return this.#controller.webRtcRequestor;
    }

    /**
     * Get the DCL vendor info service instance.
     * Lazily initializes the service if not already present.
     */
    async vendorInfoService() {
        if (this.#controller === undefined) {
            throw ServerError.sdkStackError("Controller is not initialized");
        }
        const service = await this.#controller.node.act(agent => agent.get(DclBehavior).vendorInfoService);
        await service.construction;
        return service;
    }

    /**
     * Get the DCL certificate service instance
     * Lazily initializes the service if not already present.
     */
    async certificateService() {
        if (this.#controller === undefined) {
            throw ServerError.sdkStackError("Controller is not initialized");
        }
        const service = await this.#controller.node.act(agent => agent.get(DclBehavior).certificateService);
        await service.construction;
        return service;
    }

    /**
     * Install revocation information from outside the DCL into the certificate service that judges device
     * attestation. In memory only, so it must run again on every start.
     *
     * @throws {ImplementationError} if an entry states an identifier or serial that is not hex, or an issuer name that
     * is not base64
     */
    installRevocations(entries: DclCertificateService.RevocationSetEntry[]) {
        this.#services.get(DclCertificateService).installRevocations(entries);
    }

    /**
     * Get the DCL OTA update service instance
     * Lazily initializes the service if not already present.
     */
    async otaUpdateService() {
        if (this.#controller === undefined) {
            throw ServerError.sdkStackError("Controller is not initialized");
        }
        const service = await this.#controller.node.act(agent => agent.get(DclBehavior).otaUpdateService);
        await service.construction;
        return service;
    }

    /**
     * Get vendor information by vendor ID.
     * Returns undefined if the vendor is not found.
     */
    async getVendorInfo(vendorId: number): Promise<VendorInfo | undefined> {
        return (await this.vendorInfoService()).infoFor(vendorId);
    }

    /**
     * Get all vendor information from the DCL service.
     */
    async getAllVendors(): Promise<ReadonlyMap<number, VendorInfo>> {
        return (await this.vendorInfoService()).vendors;
    }

    async injectCommissionedDates() {
        const controller = this.#controller;
        if (controller === undefined || this.#legacyCommissionedDates === undefined) {
            return;
        }
        for (const [nodeIdStr, commissionedAt] of this.#legacyCommissionedDates) {
            try {
                const peerAddress = controller.fabric.addressOf(NodeId(BigInt(nodeIdStr)));
                const node = await controller.node.peers.forAddress(peerAddress);
                const commissioningState = node.maybeStateOf(CommissioningClient);
                if (commissioningState !== undefined && commissioningState.commissionedAt === undefined) {
                    await node.setStateOf(CommissioningClient, { commissionedAt });
                }
            } catch (error) {
                logger.warn(`Error injecting commissioned date for node ${nodeIdStr}`, error);
            }
        }
    }

    /** Store a background task catch-wrapped, so an in-flight rejection is logged, not unhandled, and it stays awaitable by stop(). */
    #trackBackgroundInit(promise: Promise<unknown>, failureMessage: string): void {
        this.#backgroundInit.push(promise.catch(err => logger.warn(`${failureMessage}:`, err)));
    }

    /**
     * Give in-flight background init a bounded chance to settle before teardown so it doesn't
     * dangle, without letting slow/unreachable network work (DCL fetch, mDNS) block shutdown.
     */
    async #settleBackgroundInit(): Promise<void> {
        if (this.#backgroundInit.length === 0) return;
        const timeout = Time.sleep("MatterController background-init settle", Millis(BACKGROUND_INIT_STOP_TIMEOUT_MS));
        try {
            await Promise.race([Promise.allSettled(this.#backgroundInit), timeout]);
        } finally {
            timeout.cancel();
        }
    }

    /**
     * Shut down every part of the controller.
     *
     * Each step runs even when an earlier one fails: the controller node holds a storage lock and the
     * shared environment services hold network resources, so skipping either on the way out leaves the
     * process unable to start again. Failures are collected and reported once everything is down.
     */
    async stop() {
        this.#stopped = true;
        await this.#settleBackgroundInit();
        const errors = new Array<Error>();
        const shutDown = async (what: string, work: () => unknown) => {
            try {
                await work();
            } catch (error) {
                errors.push(
                    error instanceof Error
                        ? new Error(`Could not stop ${what}: ${error.message}`, { cause: error })
                        : new Error(`Could not stop ${what}: ${String(error)}`),
                );
            }
        };

        await shutDown("the network topology service", () => this.#networkTopology?.stop());
        if (!this.#threadDiagnosticsDisabled) {
            await shutDown("Thread diagnostics", () => this.#threadDiagnostics.stop());
            await shutDown("the border router registry", () => this.#borderRouterRegistry.stop());
        }
        // Must run before the command handler closes: an open session would pin its streams on the device.
        await this.#cameraStreams
            ?.stopAll()
            .catch(err => logger.warn("Failed to release camera sessions on stop", err));
        await shutDown("the command handler", async () => this.#commandHandler?.close());
        await shutDown("the controller node", async () => this.#controller?.close());
        await shutDown("the environment services", () => this.#services.close());

        if (errors.length > 0) {
            throw new MatterAggregateError(errors, "Controller shutdown incomplete");
        }
    }

    /**
     * Enable test OTA images (test-net DCL).
     * Must be called after the controller is started.
     */
    async #enableTestOtaImages() {
        const otaProvider = this.#controller?.otaProvider;
        if (otaProvider === undefined) {
            throw new Error("OTA provider not initialized");
        }
        await otaProvider.setStateOf(SoftwareUpdateManager, {
            allowTestOtaImages: true,
        });
        logger.info("Enabled test OTA images (test-net DCL)");
    }

    /**
     * Store an OTA image file from a file path.
     * @param filePath - Path to the OTA file
     * @returns true if stored successfully
     */
    async storeOtaImageFromFile(filePath: string): Promise<boolean> {
        await this.storeOtaImage(filePath);
        return true;
    }

    /**
     * Store an OTA image file from a file path and return the header data it was indexed by.
     * @param filePath - Path to the OTA file
     */
    async storeOtaImage(filePath: string): Promise<OtaImageInfo> {
        const otaService = await this.otaUpdateService();
        const fileUrl = pathToFileURL(filePath).href;

        // The header parse and the store each consume a stream, so the file is read twice.
        const updateInfo = await this.#readingOtaImage(filePath, stream =>
            otaService.updateInfoFromStream(stream, fileUrl),
        );

        logger.info(
            `Storing OTA image from ${filePath}: vendorId=0x${updateInfo.vid.toString(16)}, productId=0x${updateInfo.pid.toString(16)}, version=${updateInfo.softwareVersion} (${updateInfo.softwareVersionString})`,
        );

        await this.#readingOtaImage(filePath, stream => otaService.store(stream, updateInfo, "local"));
        return updateInfo;
    }

    /**
     * An aborted consumer (invalid header, failed store) leaves the reader open, so the fd would
     * outlive the call and block deletion of the file on Windows.
     */
    async #readingOtaImage<T>(filePath: string, use: (stream: ReadableStream<Uint8Array>) => Promise<T>): Promise<T> {
        const source = createReadStream(filePath);
        try {
            return await use(Readable.toWeb(source) as ReadableStream<Uint8Array>);
        } finally {
            source.destroy();
        }
    }
}
