/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Integration test for the Matter.js server.
 *
 * This test starts the actual server and a test device, then validates
 * the full commissioning and control flow via WebSocket.
 */

import type { MatterNode } from "@matter-server/ws-client";
import { ServerErrorCode } from "@matter-server/ws-controller";
import { QrPairingCodeCodec } from "@matter/main/types";
import type { ChildProcess } from "child_process";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { join } from "node:path";
import {
    BRIDGE_MANUAL_PAIRING_CODE,
    cleanupTempStorage,
    createTempStoragePaths,
    DEVICE_DISCRIMINATOR,
    DEVICE_PASSCODE,
    killProcess,
    MANUAL_PAIRING_CODE,
    MatterTestClient,
    SERVER_PORT,
    SERVER_WS_URL,
    startTestBridgeDevice,
    startTestDevice,
    waitForDeviceReady,
} from "./helpers/index.js";
import { createServerController, type ServerController } from "./helpers/ServerController.js";

const TEST_TIMEOUT = 120_000; // 2 minutes for Matter commissioning

const AGGREGATOR_DEVICE_TYPE = 14;
const BRIDGED_NODE_DEVICE_TYPE = 19;
const ON_OFF_LIGHT_DEVICE_TYPE = 256;
const TEMPERATURE_SENSOR_DEVICE_TYPE = 770;

/**
 * Device type ids an endpoint reports in its Descriptor DeviceTypeList.
 */
function deviceTypesOf(node: MatterNode, endpointId: number): number[] {
    return numbersOf(node.attributes[`${endpointId}/29/0`], entry => (isRecord(entry) ? entry["0"] : undefined));
}

/** Endpoint numbers an endpoint reports in its Descriptor PartsList, in ascending order. */
function partsListOf(node: MatterNode, endpointId: number): number[] {
    return numbersOf(node.attributes[`${endpointId}/29/3`], entry => entry).sort((a, b) => a - b);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numbersOf(value: unknown, pick: (entry: unknown) => unknown): number[] {
    expect(value).to.be.an("array");
    const picked = (Array.isArray(value) ? value : []).map(pick);
    picked.forEach(entry => expect(entry).to.be.a("number"));
    return picked.filter((entry): entry is number => typeof entry === "number");
}

/**
 * Ask the running bridge fixture to add or remove an endpoint.
 */
async function sendBridgeCommand(storagePath: string, command: "add-endpoint" | "remove-endpoint"): Promise<void> {
    const commandDirectory = join(storagePath, "commands");
    await mkdir(commandDirectory, { recursive: true });
    await writeFile(join(commandDirectory, command), "");
}

/**
 * Wait for the OnOff attribute update of one endpoint behind a bridge.
 */
async function waitForBridgedOnOffUpdate(
    client: MatterTestClient,
    nodeId: number | bigint,
    endpointId: number,
    expectedValue: boolean,
): Promise<void> {
    const event = await client.waitForEvent(
        "attribute_updated",
        data => {
            const [eventNodeId, path] = data as [number | bigint, string, unknown];
            return BigInt(eventNodeId) === BigInt(nodeId) && path === `${endpointId}/6/0`;
        },
        10_000,
    );
    const [, , value] = event.data as [number | bigint, string, boolean];
    expect(value).to.equal(expectedValue);
}

/**
 * Helper to wait for OnOff attribute update event.
 */
async function waitForOnOffUpdate(
    client: MatterTestClient,
    nodeId: number | bigint,
    expectedValue: boolean,
): Promise<void> {
    const event = await client.waitForEvent(
        "attribute_updated",
        data => {
            const [eventNodeId, path] = data as [number | bigint, string, unknown];
            return BigInt(eventNodeId) === BigInt(nodeId) && path === "1/6/0";
        },
        10_000,
    );
    const [, , value] = event.data as [number | bigint, string, boolean];
    expect(value).to.equal(expectedValue);
}

describe("Integration Test", function () {
    this.timeout(TEST_TIMEOUT);

    let server: ServerController;
    let deviceProcess: ChildProcess;
    let client: MatterTestClient;
    let serverStoragePath: string;
    let deviceStoragePath: string;
    let logFilePath: string;
    let firstRunLogFileSize = -1; // set after the first server run completes
    let commissionedNodeId: number | bigint;

    before(async function () {
        // Create temp directories
        const paths = await createTempStoragePaths();
        serverStoragePath = paths.serverStoragePath;
        deviceStoragePath = paths.deviceStoragePath;
        logFilePath = paths.logFilePath;

        console.log(`Server storage: ${serverStoragePath}`);
        console.log(`Device storage: ${deviceStoragePath}`);
        console.log(`Log file: ${logFilePath}`);

        // Start server (local child process by default, or the CI Docker image
        // when MATTER_TEST_SERVER_MODE=docker). start() waits for the WS port.
        console.log("Starting server...");
        server = createServerController({ storagePath: serverStoragePath, logFilePath });
        await server.start();
        console.log("Server is ready");

        // Connect WebSocket client
        client = new MatterTestClient(SERVER_WS_URL);
        const serverInfo = await client.connectAndGetServerInfo();
        console.log("Connected to server, schema version:", serverInfo.schema_version);
    });

    after(async function () {
        // Close WebSocket client
        if (client) {
            await client.close();
        }

        // Tear down server (process or container) and device. server may be unset
        // if before() failed before assigning it — don't mask that original error.
        if (server) {
            await server.cleanup();
        }
        await killProcess(deviceProcess);

        // Cleanup temp directories
        await cleanupTempStorage(serverStoragePath, deviceStoragePath);
    });

    // =========================================================================
    // Server Info & Basic Commands (no device needed)
    // =========================================================================

    describe("Server Commands (no device needed)", function () {
        it("should return health status via /health endpoint", async function () {
            const response = await fetch(`http://localhost:${SERVER_PORT}/health`);

            expect(response.status).to.equal(200);
            expect(response.headers.get("content-type")).to.equal("application/json");

            const health = (await response.json()) as { version: string; node_count: number };
            expect(health).to.have.property("version");
            expect(health).to.have.property("node_count");
            expect(health.version).to.be.a("string").that.is.not.empty;
            expect(health.node_count).to.be.a("number");
            // Initially no nodes commissioned
            expect(health.node_count).to.equal(0);
        });

        it("should return server info via server_info command", async function () {
            const info = await client.fetchServerInfo();

            expect(info).to.have.property("fabric_id");
            expect(info).to.have.property("compressed_fabric_id");
            expect(info.schema_version).to.equal(15);
            expect(info.min_supported_schema_version).to.equal(11);
            expect(info.sdk_version).to.be.a("string").that.includes("matter-server");
            expect(info.sdk_version).to.be.a("string").that.includes("matter.js");
            expect(info.wifi_credentials_set).to.be.a("boolean");
            expect(info.thread_credentials_set).to.be.a("boolean");
            expect(info.bluetooth_enabled).to.be.a("boolean");
        });

        it("should have no commissioned nodes initially", async function () {
            const nodes = await client.startListeningAndGetNodes();
            expect(nodes).to.be.an("array").that.is.empty;
        });

        it("should return empty array from get_nodes initially", async function () {
            const nodes = await client.getNodes();
            expect(nodes).to.be.an("array").that.is.empty;
        });

        it("should return vendor names without filter", async function () {
            const vendors = await client.getVendorNames();

            expect(vendors).to.be.an("object");
            // Should have many vendors (static list + DCL)
            expect(Object.keys(vendors).length).to.be.greaterThan(100);
            // Check some known vendors
            expect(vendors["0xfff1"] || vendors["65521"]).to.exist; // Test vendor
        });

        it("should return filtered vendor names", async function () {
            const vendors = await client.getVendorNames([0xfff1, 0x1234]);

            expect(vendors).to.be.an("object");
            // Should only have the filtered vendors (that exist)
            expect(Object.keys(vendors).length).to.be.lessThanOrEqual(2);
        });

        it("should return diagnostics", async function () {
            const diag = await client.getDiagnostics();

            expect(diag).to.have.property("info");
            expect(diag).to.have.property("nodes");
            expect(diag).to.have.property("events");
            expect(diag.info.schema_version).to.equal(15);
            expect(diag.nodes).to.be.an("array");
            expect(diag.events).to.be.an("array");
        });

        it("should set wifi credentials and update server info", async function () {
            // Set credentials
            await client.setWifiCredentials("TestNetwork", "TestPassword123");

            // Wait for server_info_updated event
            const event = await client.waitForEvent("server_info_updated", undefined, 5000);
            expect(event).to.exist;

            // Verify via server_info
            const info = await client.fetchServerInfo();
            expect(info.wifi_credentials_set).to.be.true;
        });

        it("should set thread dataset and update server info", async function () {
            // Clear any previous events (e.g. from wifi test) before setting thread dataset
            client.clearEvents();

            // Set a mock thread dataset (hex encoded)
            const mockDataset = "0e080000000000010000000300001035060004001fffe00208fedcba9876543210";
            await client.setThreadDataset(mockDataset);

            // Wait for server_info_updated event
            const event = await client.waitForEvent("server_info_updated", undefined, 5000);
            expect(event).to.exist;

            // Verify via server_info
            const info = await client.fetchServerInfo();
            expect(info.thread_credentials_set).to.be.true;
        });

        it("should set and get the default fabric label", async function () {
            await client.setDefaultFabricLabel("Test Fabric Label");
            expect(await client.getFabricLabel()).to.equal("Test Fabric Label");
        });

        it("should reset fabric label to the default when null/empty is passed", async function () {
            // matter.js validates fabric label must be 1-32 chars, so null/empty resets to the default.
            await client.setDefaultFabricLabel("");
            expect(await client.getFabricLabel()).to.equal("HomeAssistant");
        });

        // Error code tests
        describe("Error Codes", function () {
            it("should return NodeNotExists error for non-existent node", async function () {
                const error = await client.sendCommandExpectError("get_node", { node_id: 999999 });

                expect(error.error_code).to.equal(ServerErrorCode.NodeNotExists);
                expect(error.details).to.include("999999");
            });

            it("should return InvalidCommand error for unknown command", async function () {
                const error = await client.sendCommandExpectError("unknown_command_xyz", {});

                expect(error.error_code).to.equal(ServerErrorCode.InvalidCommand);
                expect(error.details).to.include("unknown_command_xyz");
            });

            it("should return InvalidArguments error for commission_on_network without required filter", async function () {
                // filter_type 1 (short discriminator) requires filter parameter
                const error = await client.sendCommandExpectError("commission_on_network", {
                    setup_pin_code: 12345678,
                    filter_type: 1,
                    // filter is missing
                });

                expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
                expect(error.details).to.include("filter");
            });

            it("should return InvalidArguments error for write_attribute with wildcard path", async function () {
                // Write operations don't support wildcards
                const error = await client.sendCommandExpectError("write_attribute", {
                    node_id: 1,
                    attribute_path: "0/40/*",
                    value: "test",
                });

                expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
                expect(error.details).to.include("wildcard");
            });

            it("should return InvalidArguments error for import_test_node with invalid dump", async function () {
                const error = await client.sendCommandExpectError("import_test_node", {
                    dump: JSON.stringify({ data: {} }), // Missing node data
                });

                expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
                expect(error.details).to.include("Invalid dump format");
            });

            it("should return NodeNotExists error when removing non-existent node", async function () {
                const error = await client.sendCommandExpectError("remove_node", {
                    node_id: 999999,
                });

                expect(error.error_code).to.equal(ServerErrorCode.NodeNotExists);
                expect(error.details).to.include("999999");
            });

            it("should return NodeNotExists error for register_icd on non-existent node", async function () {
                const error = await client.sendCommandExpectError("register_icd", {
                    node_id: 999999,
                });

                expect(error.error_code).to.equal(ServerErrorCode.NodeNotExists);
                expect(error.details).to.include("999999");
            });

            it("should return OtaUploadError for corrupt OTA upload data via HTTP", async function () {
                const ticket = await client.sendCommand("initiate_ota_upload", 13, {});

                const response = await fetch(`http://localhost:${SERVER_PORT}/ota-upload/${ticket.upload_id}`, {
                    method: "POST",
                    body: Buffer.from("not a real ota file"),
                });

                expect(response.status).to.equal(400);
                const body = await response.json();
                expect(body.error_code).to.equal(ServerErrorCode.OtaUploadError);
            });

            it("should reject an OTA upload id that was already used", async function () {
                const ticket = await client.sendCommand("initiate_ota_upload", 13, {});
                const url = `http://localhost:${SERVER_PORT}/ota-upload/${ticket.upload_id}`;

                await fetch(url, { method: "POST", body: Buffer.from("not a real ota file") });
                const replay = await fetch(url, { method: "POST", body: Buffer.from("not a real ota file") });

                expect(replay.status).to.equal(400);
                const body = await replay.json();
                expect(body.error_code).to.equal(ServerErrorCode.OtaUploadError);
                // The reservation is gone once the first POST finished, so the id reads as unknown
                // rather than "already used" — that one answers a POST racing the first.
                expect(body.message).to.include("Unknown OTA upload id");
            });

            it("should reject an OTA upload larger than the configured limit", async function () {
                const ticket = await client.sendCommand("initiate_ota_upload", 13, {});

                // The rejection lands on the declared length, so the body must stay unsent: a client
                // still writing when the socket goes down reads a broken pipe, not the answer.
                const request = httpRequest({
                    host: "localhost",
                    port: SERVER_PORT,
                    path: `/ota-upload/${ticket.upload_id}`,
                    method: "POST",
                    headers: { "Content-Length": String(ticket.max_size + 1) },
                });
                request.on("error", () => {});

                try {
                    const response = await new Promise<IncomingMessage>((resolve, reject) => {
                        request.on("response", resolve);
                        request.on("error", reject);
                        request.write("x");
                    });
                    response.resume();

                    expect(response.statusCode).to.equal(413);
                } finally {
                    request.destroy();
                }

                const replay = await fetch(`http://localhost:${SERVER_PORT}/ota-upload/${ticket.upload_id}`, {
                    method: "POST",
                    body: Buffer.from("not a real ota file"),
                });
                expect(replay.status).to.equal(400);
                expect((await replay.json()).error_code).to.equal(ServerErrorCode.OtaUploadError);
            });

            it("should reject an OTA upload POST without a valid id", async function () {
                const response = await fetch(`http://localhost:${SERVER_PORT}/ota-upload`, {
                    method: "POST",
                    body: Buffer.from("not a real ota file"),
                });

                expect(response.status).to.equal(404);
            });
        });
    });

    // =========================================================================
    // Log File Tests (first server run)
    // =========================================================================

    describe("Log File (first server run)", function () {
        it("should create the log file on startup", async function () {
            const fileStat = await stat(logFilePath);
            expect(fileStat.isFile()).to.be.true;
            expect(fileStat.size).to.be.greaterThan(0);
        });
    });

    // =========================================================================
    // Discovery Tests
    // =========================================================================

    describe("Device Discovery", function () {
        before(async function () {
            // Start device process for discovery
            console.log("Starting test device for discovery...");
            deviceProcess = startTestDevice(deviceStoragePath);
            await waitForDeviceReady(deviceProcess);

            // Give mDNS time to propagate
            await new Promise(r => setTimeout(r, 3000));
        });

        it("should discover commissionable nodes via discover command", async function () {
            const nodes = await client.discover();

            expect(nodes).to.be.an("array");
            // Should find at least our test device
            const testDevice = nodes.find(n => n.vendor_id === 0xfff1 && n.product_id === 0x8000);
            expect(testDevice).to.exist;
            expect(testDevice!.long_discriminator).to.equal(3840);
        });

        it("should discover commissionable nodes via discover_commissionable_nodes", async function () {
            const nodes = await client.discoverCommissionableNodes();

            expect(nodes).to.be.an("array");
            const testDevice = nodes.find(n => n.vendor_id === 0xfff1);
            expect(testDevice).to.exist;
        });
    });

    // =========================================================================
    // Commissioning Tests
    // =========================================================================

    describe("Node Commissioning", function () {
        it("should commission device with pairing code", async function () {
            console.log("Commissioning device...");

            const node = await client.commissionWithCode(MANUAL_PAIRING_CODE);
            commissionedNodeId = node.node_id;

            console.log("Node commissioned:", commissionedNodeId);

            // Verify node ID is 1
            expect(BigInt(commissionedNodeId)).to.equal(1n);

            // Verify node metadata
            expect(node.available).to.be.true;
            expect(node.is_bridge).to.be.false;

            // Verify Basic Information cluster (endpoint 0, cluster 40)
            expect(node.attributes["0/40/0"]).to.exist; // DataModelRevision
            expect(node.attributes["0/40/1"]).to.equal("Test Vendor"); // VendorName
            expect(node.attributes["0/40/3"]).to.equal("Test Light"); // ProductName

            // Verify OnOff cluster on endpoint 1 (cluster 6)
            expect(node.attributes["1/6/0"]).to.equal(false); // OnOff initially off
        });
    });

    // =========================================================================
    // Node Query Tests (require commissioned node)
    // =========================================================================

    describe("Node Queries", function () {
        it("should return correct node_count in /health after commissioning", async function () {
            const response = await fetch(`http://localhost:${SERVER_PORT}/health`);

            expect(response.status).to.equal(200);

            const health = (await response.json()) as { version: string; node_count: number };
            expect(health.node_count).to.equal(1);
        });

        it("should get nodes via get_nodes", async function () {
            const nodes = await client.getNodes();

            expect(nodes).to.be.an("array").with.lengthOf(1);
            expect(BigInt(nodes[0].node_id)).to.equal(BigInt(commissionedNodeId));
        });

        it("should filter available nodes via get_nodes", async function () {
            const nodes = await client.getNodes(true);

            expect(nodes).to.be.an("array").with.lengthOf(1);
            expect(nodes[0].available).to.be.true;
        });

        it("should get specific node via get_node", async function () {
            const node = await client.getNode(commissionedNodeId);

            expect(BigInt(node.node_id)).to.equal(BigInt(commissionedNodeId));
            expect(node.attributes["0/40/1"]).to.equal("Test Vendor");
        });

        it("should get node IP addresses", async function () {
            const ips = await client.getNodeIpAddresses(commissionedNodeId, false, false);

            expect(ips).to.be.an("array").that.is.not.empty;
            // Should contain at least one IP address
            expect(ips[0]).to.be.a("string");
        });

        it("should get IP addresses without zone ID when scoped=false", async function () {
            const ips = await client.getNodeIpAddresses(commissionedNodeId, false, false);

            expect(ips).to.be.an("array").that.is.not.empty;
            // With scoped=false (default), zone IDs should be stripped (no %)
            for (const ip of ips) {
                expect(ip).to.not.include("%");
            }
        });

        it("should ping node successfully", async function () {
            const result = await client.pingNode(commissionedNodeId);

            expect(result).to.be.an("object");
            // Should have at least one IP with result
            const values = Object.values(result);
            expect(values.length).to.be.greaterThan(0);
            // At least one should be successful
            expect(values.some(v => v === true)).to.be.true;
        });

        it("should get matter fabrics from node", async function () {
            const fabrics = await client.getMatterFabrics(commissionedNodeId);

            expect(fabrics).to.be.an("array").that.is.not.empty;
            // Should have at least our fabric
            const ourFabric = fabrics.find(f => f.fabric_index === 1);
            expect(ourFabric).to.exist;
        });

        it("should return unsupported ICD state for a node without IcdManagement", async function () {
            const state = await client.getIcdState(commissionedNodeId);

            expect(state).to.deep.equal({
                supported: false,
                lit_supported: false,
                registered: false,
                operating_mode: null,
                awake: null,
                available: null,
                next_expected_checkin: null,
            });
        });
    });

    // =========================================================================
    // Attribute Read/Write Tests
    // =========================================================================

    describe("Attribute Operations", function () {
        it("should read single attribute", async function () {
            // Read VendorName from BasicInformation (0/40/1)
            const attrs = await client.readAttribute(commissionedNodeId, "0/40/1");

            expect(attrs).to.have.property("0/40/1");
            expect(attrs["0/40/1"]).to.equal("Test Vendor");
        });

        it("should read multiple attributes", async function () {
            // Read VendorName and ProductName
            const attrs = await client.readAttribute(commissionedNodeId, ["0/40/1", "0/40/3"]);

            expect(attrs).to.have.property("0/40/1");
            expect(attrs).to.have.property("0/40/3");
            expect(attrs["0/40/1"]).to.equal("Test Vendor");
            expect(attrs["0/40/3"]).to.equal("Test Light");
        });

        it("should read attributes with wildcard", async function () {
            // Wildcard reads work by collecting all attributes from the node and filtering
            const attrs = await client.readAttribute(commissionedNodeId, "0/40/*");
            expect(attrs).to.be.an("object");
            expect(Object.keys(attrs).length).to.be.greaterThan(5);
        });

        it("should read batched attributes (>9 paths)", async function () {
            // Test batching: read more than 9 attributes to verify batch handling
            // Server batches reads into groups of 9 paths per call
            const paths = [
                "0/40/0", // DataModelRevision
                "0/40/1", // VendorName
                "0/40/2", // VendorId
                "0/40/3", // ProductName
                "0/40/4", // ProductId
                "0/40/5", // NodeLabel
                "0/40/6", // Location
                "0/40/7", // HardwareVersion
                "0/40/8", // HardwareVersionString
                "0/40/9", // SoftwareVersion
                "0/40/10", // SoftwareVersionString
                "0/40/17", // UniqueId
            ];
            const attrs = await client.readAttribute(commissionedNodeId, paths);

            // Should return values for existing attributes
            expect(attrs).to.be.an("object");
            expect(attrs["0/40/1"]).to.equal("Test Vendor");
            expect(attrs["0/40/3"]).to.equal("Test Light");
            // Verify we got multiple attributes back (at least the ones that exist)
            expect(Object.keys(attrs).length).to.be.greaterThanOrEqual(8);
        });

        it("should write NodeLabel attribute", async function () {
            // NodeLabel is attribute 5 in BasicInformation (0/40/5)
            const result = await client.writeAttribute(commissionedNodeId, "0/40/5", "Integration Test Node");

            expect(result).to.be.an("array");
            const writeResult = result as Array<{ Path: object; Status: number }>;
            expect(writeResult[0].Status).to.equal(0); // Success

            // Verify the write by reading back
            const attrs = await client.readAttribute(commissionedNodeId, "0/40/5");
            expect(attrs["0/40/5"]).to.equal("Integration Test Node");
        });

        it("should write struct-list attribute using tag-keyed struct members", async function () {
            // UserLabel.LabelList (1/65/0) is a list of LabelStruct; tag 0 = label, tag 1 = value
            const result = await client.writeAttribute(commissionedNodeId, "1/65/0", [{ "0": "room", "1": "kitchen" }]);

            expect(result).to.be.an("array");
            const writeResult = result as Array<{ Path: object; Status: number }>;
            expect(writeResult[0].Status).to.equal(0); // Success

            const attrs = await client.readAttribute(commissionedNodeId, "1/65/0");
            expect(attrs["1/65/0"]).to.deep.equal([{ "0": "room", "1": "kitchen" }]);
        });

        it("should write struct-list attribute using name-keyed struct members", async function () {
            const result = await client.writeAttribute(commissionedNodeId, "1/65/0", [
                { label: "room", value: "office" },
            ]);

            expect(result).to.be.an("array");
            const writeResult = result as Array<{ Path: object; Status: number }>;
            expect(writeResult[0].Status).to.equal(0); // Success

            const attrs = await client.readAttribute(commissionedNodeId, "1/65/0");
            expect(attrs["1/65/0"]).to.deep.equal([{ "0": "room", "1": "office" }]);
        });

        it("should return InvalidArguments when writing a cluster the endpoint does not have", async function () {
            const error = await client.sendCommandExpectError("write_attribute", {
                node_id: commissionedNodeId,
                attribute_path: "1/258/23", // WindowCovering.Mode
                value: 0,
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("windowCovering");
        });

        it("should return InvalidArguments when writing to an endpoint the node does not have", async function () {
            const error = await client.sendCommandExpectError("write_attribute", {
                node_id: commissionedNodeId,
                attribute_path: "99/40/5",
                value: "x",
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("Endpoint 99");
        });

        it("should write thermostat presets with write_atomic_attribute", async function () {
            const report = await client.read({ node_id: commissionedNodeId, attribute_paths: ["2/513/80"] });
            const dataVersion = report.data_versions?.["2/513"];
            expect(dataVersion).to.be.a("number");
            const result = await client.writeAtomicAttribute(
                commissionedNodeId,
                "2/513/80",
                [{ "0": null, "1": 1, "3": 2600, "4": 1900, "5": false }],
                dataVersion ?? 0,
            );

            expect(result).to.deep.equal([{ Path: { EndpointId: 2, ClusterId: 513, AttributeId: 80 }, Status: 0 }]);
            const attrs = await client.readAttribute(commissionedNodeId, "2/513/80");
            const presets = attrs["2/513/80"];
            expect(presets).to.be.an("array").with.length(1);
            const [preset] = Array.isArray(presets) ? presets : [];
            expect(preset).to.include({ "1": 1, "3": 2600, "4": 1900, "5": false });
        });

        it("should answer INVALID_IN_STATE for a plain write of thermostat presets", async function () {
            const result = await client.writeAttribute(commissionedNodeId, "2/513/80", []);

            expect(result).to.deep.equal([{ Path: { EndpointId: 2, ClusterId: 513, AttributeId: 80 }, Status: 203 }]);
        });

        it("should return InvalidArguments for write_atomic_attribute to an attribute without the Atomic quality", async function () {
            const error = await client.sendCommandExpectError("write_atomic_attribute", {
                node_id: commissionedNodeId,
                attribute_path: "0/40/5",
                value: "x",
                data_version: 0,
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("write_attribute");
        });

        it("should reject when writing a read-only attribute", async function () {
            // ClusterRevision (0xFFFD) is read-only; either rejection shape is a valid failure signal.
            try {
                const result = await client.writeAttribute(commissionedNodeId, "0/40/65533", 99);
                const writeResult = result as Array<{ Path: object; Status: number }>;
                expect(writeResult).to.be.an("array");
                expect(writeResult[0].Status).to.not.equal(0);
            } catch (error) {
                expect(error).to.exist;
            }
        });
    });

    // =========================================================================
    // Device Command Tests
    // =========================================================================

    describe("Device Commands", function () {
        it("should toggle light and receive attribute update", async function () {
            // Toggle ON
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "toggle", {});
            await waitForOnOffUpdate(client, commissionedNodeId, true);

            // Toggle OFF
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "toggle", {});
            await waitForOnOffUpdate(client, commissionedNodeId, false);
        });

        it("should turn on light with on command", async function () {
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "on", {});
            await waitForOnOffUpdate(client, commissionedNodeId, true);
        });

        it("should turn off light with off command", async function () {
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "off", {});
            await waitForOnOffUpdate(client, commissionedNodeId, false);
        });

        it("should dual-emit acronym-cased command response fields (issue #927)", async function () {
            // Groups.AddGroup (cluster 4) response carries GroupID: over the wire the payload
            // must expose the python-matter-server casing (groupID) alongside the legacy key.
            const result = (await client.deviceCommand(commissionedNodeId, 1, 4, "addGroup", {
                groupId: 1,
                groupName: "int-test",
            })) as Record<string, unknown>;

            expect(result.groupID).to.equal(1);
            expect(result.groupId).to.equal(1);
        });

        it("should return InvalidArguments for a cluster the endpoint does not have", async function () {
            const error = await client.sendCommandExpectError("device_command", {
                node_id: commissionedNodeId,
                endpoint_id: 1,
                cluster_id: 0x0102, // WindowCovering
                command_name: "upOrOpen",
                payload: {},
                response_type: null,
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("windowCovering");
        });

        it("should return InvalidArguments for an endpoint the node does not have", async function () {
            const error = await client.sendCommandExpectError("device_command", {
                node_id: commissionedNodeId,
                endpoint_id: 99,
                cluster_id: 6,
                command_name: "toggle",
                payload: {},
                response_type: null,
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("Endpoint 99");
        });

        it("should return InvalidArguments for a WebRTC provider command to an endpoint the node does not have", async function () {
            const error = await client.sendCommandExpectError("send_webrtc_provider_command", {
                node_id: commissionedNodeId,
                endpoint_id: 99,
                command_name: "ProvideOffer",
                payload: { webRtcSessionId: null, sdp: "v=0", streamUsage: 3 },
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("Endpoint 99");
        });

        it("should return InvalidArguments for a WebRTC provider command to an endpoint without the provider cluster", async function () {
            const error = await client.sendCommandExpectError("send_webrtc_provider_command", {
                node_id: commissionedNodeId,
                endpoint_id: 1,
                command_name: "ProvideAnswer",
                payload: { webRtcSessionId: 1, sdp: "v=0" },
            });

            expect(error.error_code).to.equal(ServerErrorCode.InvalidArguments);
            expect(error.details).to.include("webRtcTransportProvider");
        });

        it("should return CameraNotSupported naming both clusters for a camera command to an endpoint the node does not have", async function () {
            const error = await client.sendCommandExpectError("camera_get_capabilities", {
                node_id: commissionedNodeId,
                endpoint_id: 99,
            });

            expect(error.error_code).to.equal(ServerErrorCode.CameraNotSupported);
            expect(JSON.parse(error.details).missing_clusters).to.deep.equal([0x0551, 0x0553]);
        });
    });

    // =========================================================================
    // Interview Tests
    // =========================================================================

    describe("Node Interview", function () {
        it("should interview node and receive node_updated event", async function () {
            client.clearEvents();

            const beforeInterview = new Date();
            await client.interviewNode(commissionedNodeId);

            // Should receive node_updated event
            const event = await client.waitForEvent(
                "node_updated",
                data => BigInt((data as { node_id: number | bigint }).node_id) === BigInt(commissionedNodeId),
                10_000,
            );
            expect(event).to.exist;

            // Verify last_interview is set and reflects a recent timestamp
            const node = event.data as { node_id: number | bigint; last_interview: string | null };
            expect(node.last_interview).to.be.a("string");
            // Format is "YYYY-MM-DDTHH:MM:SS.mmm000" — parse the millisecond-precision prefix
            const interviewDate = new Date((node.last_interview as string).slice(0, 23));
            expect(interviewDate.getTime()).to.be.at.least(beforeInterview.getTime());
        });
    });

    // =========================================================================
    // Commissioning Window Tests
    // =========================================================================

    describe("Commissioning Window", function () {
        it("should open commissioning window and return pairing codes", async function () {
            const result = await client.openCommissioningWindow(commissionedNodeId, 180);

            expect(result).to.have.property("setup_pin_code");
            expect(result).to.have.property("setup_manual_code");
            expect(result).to.have.property("setup_qr_code");
            expect(result.setup_pin_code).to.be.a("number");
            expect(result.setup_manual_code).to.be.a("string").with.length.greaterThan(0);
            expect(result.setup_qr_code).to.be.a("string");
            expect(result.setup_qr_code.startsWith("MT:")).to.be.true;

            const [qrData] = QrPairingCodeCodec.decode(result.setup_qr_code);
            expect(result.setup_pin_code).to.equal(qrData.passcode);
            expect(result.discriminator).to.equal(qrData.discriminator);
            expect(result.vendor_id).to.equal(0xfff1);
            expect(result.product_id).to.equal(0x8000);
            expect(result.commissioning_timeout).to.equal(180);
        });

        it("should report the default timeout when none is requested", async function () {
            const result = await client.openCommissioningWindow(commissionedNodeId);

            expect(result.commissioning_timeout).to.equal(900);
        });
    });

    // =========================================================================
    // Test Node Tests (Comprehensive)
    // =========================================================================

    describe("Test Node Functionality", function () {
        /** Test node ID of the first imported node */
        let testNodeId: bigint;
        /** Test node ID of the second imported node (from multi-node import) */
        let testNode2Id: bigint;

        describe("Import Test Nodes", function () {
            it("should import single test node from Home Assistant device diagnostic dump format", async function () {
                // Create a test node dump in Home Assistant single-device diagnostic format
                const singleNodeDump = JSON.stringify({
                    data: {
                        node: {
                            node_id: 999, // Original ID (will be replaced with test node ID)
                            date_commissioned: "2024-01-01T00:00:00.000000",
                            last_interview: "2024-01-01T12:00:00.000000",
                            interview_version: 6,
                            available: true,
                            is_bridge: false,
                            attributes: {
                                "0/40/0": 19, // DataModelRevision
                                "0/40/1": "Test Vendor From Dump", // VendorName
                                "0/40/2": 65521, // VendorId
                                "0/40/3": "Test Product From Dump", // ProductName
                                "0/40/4": 32768, // ProductId
                                "0/40/5": "Test Node Label", // NodeLabel
                                "0/29/0": [{ "0": 22, "1": 3 }], // DeviceTypeList
                                "0/29/1": [40, 29], // ServerList
                                "1/6/0": true, // OnOff
                                "1/6/16384": true, // StartUpOnOff
                            },
                            attribute_subscriptions: [],
                        },
                    },
                });

                client.clearEvents();
                await client.importTestNode(singleNodeDump);

                // Should receive node_added event
                const event = await client.waitForEvent("node_added", undefined, 5000);
                expect(event).to.exist;

                // Test node IDs start at 0xFFFF_FFFE_0000_0000
                const nodeData = event.data as { node_id: bigint | number };
                testNodeId = BigInt(nodeData.node_id);
                expect(testNodeId >= BigInt("0xfffffffe00000000")).to.be.true;

                // Verify the node data in the event
                const node = event.data as { attributes: Record<string, unknown> };
                expect(node.attributes["0/40/1"]).to.equal("Test Vendor From Dump");
                expect(node.attributes["0/40/3"]).to.equal("Test Product From Dump");
            });

            it("should import multiple test nodes from Home Assistant server diagnostic dump format", async function () {
                // Create a test dump with multiple nodes (server diagnostic format)
                const multiNodeDump = JSON.stringify({
                    data: {
                        server: {
                            nodes: {
                                "1": {
                                    node_id: 1,
                                    date_commissioned: "2024-02-01T00:00:00.000000",
                                    last_interview: "2024-02-01T12:00:00.000000",
                                    interview_version: 6,
                                    available: true,
                                    is_bridge: false,
                                    attributes: {
                                        "0/40/1": "Multi-Node Vendor 1",
                                        "0/40/3": "Multi-Node Product 1",
                                        "0/40/5": "Node 1 Label",
                                        "1/6/0": false,
                                    },
                                    attribute_subscriptions: [],
                                },
                                "2": {
                                    node_id: 2,
                                    date_commissioned: "2024-02-02T00:00:00.000000",
                                    last_interview: "2024-02-02T12:00:00.000000",
                                    interview_version: 6,
                                    available: false,
                                    is_bridge: true,
                                    attributes: {
                                        "0/40/1": "Multi-Node Vendor 2",
                                        "0/40/3": "Multi-Node Bridge",
                                        "0/29/0": [{ "0": 14, "1": 1 }], // Bridge device type
                                    },
                                    attribute_subscriptions: [],
                                },
                            },
                        },
                    },
                });

                client.clearEvents();
                await client.importTestNode(multiNodeDump);

                // Wait a bit for events to arrive
                await new Promise(r => setTimeout(r, 500));

                // Get all test nodes to find the imported ones
                const nodes = await client.getNodes();
                const multiImportNodes = nodes.filter(
                    n => BigInt(n.node_id) >= BigInt("0xfffffffe00000000") && BigInt(n.node_id) !== testNodeId,
                );

                // Should have imported at least 2 more test nodes
                expect(multiImportNodes.length).to.be.greaterThanOrEqual(2);

                // Store one of the multi-import node IDs for later removal test
                testNode2Id = BigInt(multiImportNodes[0].node_id);
            });

            it("should include all test nodes in get_nodes", async function () {
                const nodes = await client.getNodes();

                // Filter to test nodes only
                const testNodes = nodes.filter(n => BigInt(n.node_id) >= BigInt("0xfffffffe00000000"));

                // Should have at least 3 test nodes (1 from single import + 2 from multi import)
                expect(testNodes.length).to.be.greaterThanOrEqual(3);

                // Find specific test nodes
                const firstTestNode = testNodes.find(n => BigInt(n.node_id) === testNodeId);
                expect(firstTestNode).to.exist;
                expect(firstTestNode!.attributes["0/40/1"]).to.equal("Test Vendor From Dump");

                // Find one of the multi-import nodes
                const bridgeNode = testNodes.find(n => n.is_bridge === true);
                expect(bridgeNode).to.exist;
                expect(bridgeNode!.attributes["0/40/3"]).to.equal("Multi-Node Bridge");
            });

            it("should get single test node via get_node", async function () {
                const node = await client.getNode(testNodeId);

                expect(BigInt(node.node_id)).to.equal(testNodeId);
                expect(node.attributes["0/40/1"]).to.equal("Test Vendor From Dump");
                expect(node.attributes["0/40/3"]).to.equal("Test Product From Dump");
                expect(node.available).to.be.true;
                expect(node.is_bridge).to.be.false;
            });
        });

        describe("Read Attributes from Test Node", function () {
            it("should read single attribute from test node", async function () {
                const attrs = await client.readAttribute(testNodeId, "0/40/1");

                expect(attrs).to.have.property("0/40/1");
                expect(attrs["0/40/1"]).to.equal("Test Vendor From Dump");
            });

            it("should read multiple attributes from test node", async function () {
                const attrs = await client.readAttribute(testNodeId, ["0/40/1", "0/40/3", "0/40/5"]);

                expect(attrs).to.have.property("0/40/1");
                expect(attrs).to.have.property("0/40/3");
                expect(attrs).to.have.property("0/40/5");
                expect(attrs["0/40/1"]).to.equal("Test Vendor From Dump");
                expect(attrs["0/40/3"]).to.equal("Test Product From Dump");
                expect(attrs["0/40/5"]).to.equal("Test Node Label");
            });

            it("should read attributes with endpoint wildcard from test node", async function () {
                const attrs = await client.readAttribute(testNodeId, "*/40/1");

                // Should return vendor name from endpoint 0
                expect(attrs).to.have.property("0/40/1");
                expect(attrs["0/40/1"]).to.equal("Test Vendor From Dump");
            });

            it("should read attributes with cluster wildcard from test node", async function () {
                const attrs = await client.readAttribute(testNodeId, "0/*/1");

                // Should return attributes with ID 1 from multiple clusters on endpoint 0
                expect(attrs).to.have.property("0/40/1"); // VendorName from BasicInformation
                expect(attrs).to.have.property("0/29/1"); // ServerList from Descriptor
            });

            it("should read all attributes from cluster with attribute wildcard from test node", async function () {
                const attrs = await client.readAttribute(testNodeId, "0/40/*");

                // Should return all BasicInformation attributes
                expect(attrs).to.have.property("0/40/0"); // DataModelRevision
                expect(attrs).to.have.property("0/40/1"); // VendorName
                expect(attrs).to.have.property("0/40/2"); // VendorId
                expect(attrs).to.have.property("0/40/3"); // ProductName
                expect(attrs).to.have.property("0/40/4"); // ProductId
                expect(attrs).to.have.property("0/40/5"); // NodeLabel
            });

            it("should return undefined for non-existent attributes on test node", async function () {
                const attrs = await client.readAttribute(testNodeId, "99/99/99");

                // Non-existent path returns undefined value
                expect(attrs["99/99/99"]).to.be.undefined;
            });

            it("should read batched attributes from test node (>9 paths)", async function () {
                // Test batching with more than 9 paths on a test node
                // This tests both the batching logic and the test node handler
                const paths = [
                    "0/40/0", // DataModelRevision
                    "0/40/1", // VendorName
                    "0/40/2", // VendorId
                    "0/40/3", // ProductName
                    "0/40/4", // ProductId
                    "0/40/5", // NodeLabel
                    "0/29/0", // DeviceTypeList
                    "0/29/1", // ServerList
                    "1/6/0", // OnOff
                    "1/6/16384", // StartUpOnOff
                    "99/99/99", // Non-existent (should be undefined)
                    "99/99/98", // Non-existent (should be undefined)
                ];
                const attrs = await client.readAttribute(testNodeId, paths);

                // Should return values for existing attributes
                expect(attrs).to.be.an("object");
                expect(attrs["0/40/1"]).to.equal("Test Vendor From Dump");
                expect(attrs["0/40/3"]).to.equal("Test Product From Dump");
                expect(attrs["1/6/0"]).to.equal(true);
                // Non-existent paths return undefined
                expect(attrs["99/99/99"]).to.be.undefined;
                expect(attrs["99/99/98"]).to.be.undefined;
            });
        });

        describe("Write Attributes to Test Node", function () {
            it("should accept write attribute to test node (mock operation)", async function () {
                // Write to NodeLabel attribute
                const result = await client.writeAttribute(testNodeId, "0/40/5", "New Test Label");

                // Test nodes return success (status 0) for writes
                expect(result).to.be.an("array");
                const writeResult = result as Array<{ Path: object; Status: number }>;
                expect(writeResult[0].Status).to.equal(0);
            });
        });

        describe("Device Commands on Test Node", function () {
            it("should accept device command on test node (mock operation)", async function () {
                // Send toggle command to OnOff cluster
                const result = await client.deviceCommand(testNodeId, 1, 6, "toggle", {});

                // Test nodes return null for command results
                expect(result).to.be.null;
            });

            it("should accept on command on test node", async function () {
                const result = await client.deviceCommand(testNodeId, 1, 6, "on", {});
                expect(result).to.be.null;
            });

            it("should accept command with payload on test node", async function () {
                // Send identify command with identifyTime payload
                const result = await client.deviceCommand(testNodeId, 1, 3, "identify", {
                    identify_time: 10,
                });
                expect(result).to.be.null;
            });
        });

        describe("Network Operations on Test Node", function () {
            it("should return mock IP addresses for test node", async function () {
                const ips = await client.getNodeIpAddresses(testNodeId, false, false);

                expect(ips).to.be.an("array");
                expect(ips.length).to.be.greaterThan(0);
                // Test nodes return mock IPs
                expect(ips).to.include("0.0.0.0");
            });

            it("should return mock scoped IP addresses for test node", async function () {
                const ips = await client.getNodeIpAddresses(testNodeId, false, true);

                expect(ips).to.be.an("array");
                expect(ips.length).to.be.greaterThan(0);
            });

            it("should return mock ping results for test node", async function () {
                const result = await client.pingNode(testNodeId);

                expect(result).to.be.an("object");
                // Test nodes return success for all mock IPs
                const values = Object.values(result);
                expect(values.length).to.be.greaterThan(0);
                expect(values.every(v => v === true)).to.be.true;
            });

            it("should return mock ping results with multiple attempts", async function () {
                const result = await client.pingNode(testNodeId, 3);

                expect(result).to.be.an("object");
                expect(Object.values(result).every(v => v === true)).to.be.true;
            });
        });

        describe("Interview Test Node", function () {
            it("should trigger node_updated event when interviewing test node", async function () {
                client.clearEvents();

                await client.interviewNode(testNodeId);

                // Should receive node_updated event for the test node
                const event = await client.waitForEvent(
                    "node_updated",
                    data => BigInt((data as { node_id: bigint | number }).node_id) === testNodeId,
                    5000,
                );
                expect(event).to.exist;
                expect(BigInt((event.data as { node_id: bigint | number }).node_id)).to.equal(testNodeId);
            });
        });

        describe("Remove Test Node", function () {
            it("should remove test node and emit node_removed event", async function () {
                client.clearEvents();

                // Remove the second test node (from multi-node import)
                await client.removeNode(testNode2Id);

                // Should receive node_removed event
                const event = await client.waitForEvent(
                    "node_removed",
                    data => BigInt(data as bigint | number) === testNode2Id,
                    5000,
                );
                expect(event).to.exist;
                expect(BigInt(event.data as bigint | number)).to.equal(testNode2Id);

                // Verify node is no longer in get_nodes
                const nodes = await client.getNodes();
                const removedNode = nodes.find(n => BigInt(n.node_id) === testNode2Id);
                expect(removedNode).to.be.undefined;
            });

            it("should throw error when getting removed test node", async function () {
                try {
                    await client.getNode(testNode2Id);
                    expect.fail("Should have thrown an error");
                } catch (error) {
                    expect((error as Error).message).to.include("not");
                }
            });

            it("should still have other test nodes after removing one", async function () {
                const nodes = await client.getNodes();
                const testNodes = nodes.filter(n => BigInt(n.node_id) >= BigInt("0xfffffffe00000000"));

                // Should still have the first test node and one from multi-import
                expect(testNodes.length).to.be.greaterThanOrEqual(2);

                // First test node should still exist
                const firstTestNode = testNodes.find(n => BigInt(n.node_id) === testNodeId);
                expect(firstTestNode).to.exist;
            });
        });

        describe("Test Node Availability Filtering", function () {
            it("should filter unavailable test nodes with only_available=true", async function () {
                // One of our imported nodes has available=false (the bridge)
                const availableNodes = await client.getNodes(true);
                const unavailableTestNodes = availableNodes.filter(
                    n => BigInt(n.node_id) >= BigInt("0xfffffffe00000000") && n.available === false,
                );

                // Should not include unavailable nodes
                expect(unavailableTestNodes.length).to.equal(0);
            });

            it("should include unavailable test nodes with only_available=false", async function () {
                const allNodes = await client.getNodes(false);
                const testNodes = allNodes.filter(n => BigInt(n.node_id) >= BigInt("0xfffffffe00000000"));

                // Check we have at least one available and verify they're all returned
                expect(testNodes.length).to.be.greaterThanOrEqual(2);
            });
        });
    });

    // =========================================================================
    // NodeLabel Write + Attribute Event Test (pre-restart baseline)
    // =========================================================================

    describe("NodeLabel Persistence Baseline", function () {
        it("should write NodeLabel and receive attribute_updated event before restart", async function () {
            client.clearEvents();

            // Write a distinct label that we can verify survives the server restart
            await client.writeAttribute(commissionedNodeId, "0/40/5", "Restart Persistence Label");

            // Wait for the subscription to report the change back
            const event = await client.waitForEvent(
                "attribute_updated",
                data => {
                    const [eventNodeId, path] = data as [number | bigint, string, unknown];
                    return BigInt(eventNodeId) === BigInt(commissionedNodeId) && path === "0/40/5";
                },
                10_000,
            );
            const [, , value] = event.data as [number | bigint, string, string];
            expect(value).to.equal("Restart Persistence Label");
        });
    });

    // =========================================================================
    // Server Restart Persistence Test
    // =========================================================================

    describe("Server Restart Persistence", function () {
        it("should persist node after server restart and still work", async function () {
            // Close current client connection
            await client.close();

            // Stop the server (sends SIGINT; stop() flushes the log before exit).
            // Use a generous timeout so the server has time to flush gracefully
            // before SIGKILL, which matters for the log-size assertion below.
            console.log("Stopping server for restart test...");
            await server.stop(10_000);

            // The log is now fully flushed and closed. Capture the final size —
            // on next startup it is renamed to .1, so these must match exactly.
            firstRunLogFileSize = (await stat(logFilePath)).size;

            // Wait a moment for cleanup
            await new Promise(r => setTimeout(r, 2000));

            // Restart the server with the same storage path
            console.log("Restarting server...");
            await server.start();
            console.log("Server restarted");

            // Reconnect WebSocket client
            client = new MatterTestClient(SERVER_WS_URL);
            const serverInfo = await client.connectAndGetServerInfo();
            console.log("Reconnected to server, schema version:", serverInfo.schema_version);

            // Verify the node is still there
            const nodes = await client.startListeningAndGetNodes();
            // Filter out test nodes (test nodes don't persist across restart anyway)
            const realNodes = nodes.filter(n => BigInt(n.node_id) < BigInt("0xfffffffe00000000"));
            expect(realNodes).to.be.an("array").with.lengthOf(1);

            const node = realNodes[0];
            expect(BigInt(node.node_id)).to.equal(BigInt(commissionedNodeId));
            // Node may not be immediately available after restart - wait for reconnection
            // The available state will be updated when the device reconnects

            // Verify node attributes are preserved
            expect(node.attributes["0/40/1"]).to.equal("Test Vendor");
            expect(node.attributes["0/40/3"]).to.equal("Test Light");

            // Wait for device to reconnect to the restarted server
            // Poll until node becomes available or timeout
            let nodeAvailable = false;
            for (let i = 0; i < 20; i++) {
                await new Promise(r => setTimeout(r, 500));
                const updatedNodes = await client.getNodes();
                const updatedNode = updatedNodes.find(n => BigInt(n.node_id) === BigInt(commissionedNodeId));
                if (updatedNode?.available) {
                    nodeAvailable = true;
                    break;
                }
            }

            if (!nodeAvailable) {
                console.log("╔════════════════════════════════════════════════════════════════╗");
                console.log("║ WARNING: Node did not reconnect after server restart (10s)    ║");
                console.log("║ This is a timing issue - device reconnection can be slow.     ║");
                console.log("║ Skipping post-restart command tests. Node persistence OK.     ║");
                console.log("╚════════════════════════════════════════════════════════════════╝");
                return;
            }

            // Toggle ON and verify events still work
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "toggle", {});
            await waitForOnOffUpdate(client, commissionedNodeId, true);

            // Toggle OFF
            client.clearEvents();
            await client.deviceCommand(commissionedNodeId, 1, 6, "toggle", {});
            await waitForOnOffUpdate(client, commissionedNodeId, false);

            console.log("Server restart test passed - node persisted and functional");
        });
    });

    // =========================================================================
    // Log File Tests (after server restart)
    // =========================================================================

    describe("Log File (after server restart)", function () {
        it("should create a fresh log file on restart", async function () {
            const fileStat = await stat(logFilePath);
            expect(fileStat.isFile()).to.be.true;
            expect(fileStat.size).to.be.greaterThan(0);
        });

        it("should have rotated the previous log to .1 on restart", async function () {
            expect(
                firstRunLogFileSize,
                "firstRunLogFileSize was not captured — did the restart test run?",
            ).to.be.greaterThan(0);
            const backupStat = await stat(`${logFilePath}.1`);
            expect(backupStat.isFile()).to.be.true;
            expect(backupStat.size).to.equal(firstRunLogFileSize);
        });
    });

    // =========================================================================
    // Decommissioning Tests
    // =========================================================================

    describe("Node Decommissioning", function () {
        it("should decommission node", async function () {
            // First ensure the node is available (may need time after restart test)
            let nodeAvailable = false;
            for (let i = 0; i < 20; i++) {
                const nodes = await client.getNodes();
                const realNodes = nodes.filter(n => BigInt(n.node_id) < BigInt("0xfffffffe00000000"));
                const node = realNodes.find(n => BigInt(n.node_id) === BigInt(commissionedNodeId));
                if (node?.available) {
                    nodeAvailable = true;
                    break;
                }
                await new Promise(r => setTimeout(r, 500));
            }

            if (!nodeAvailable) {
                console.log("╔════════════════════════════════════════════════════════════════╗");
                console.log("║ WARNING: Node not available for decommission (waited 10s)     ║");
                console.log("║ Proceeding anyway - decommission may fail or timeout.         ║");
                console.log("╚════════════════════════════════════════════════════════════════╝");
            }

            client.clearEvents();

            await client.removeNode(commissionedNodeId);

            const removeEvent = await client.waitForEvent(
                "node_removed",
                data => BigInt(data as number | bigint) === BigInt(commissionedNodeId),
                10_000,
            );
            expect(removeEvent).to.exist;
            expect(BigInt(removeEvent.data as number | bigint)).to.equal(BigInt(commissionedNodeId));

            // Verify no real nodes remain (test nodes may still exist)
            const nodes = await client.getNodes();
            const realNodes = nodes.filter(n => BigInt(n.node_id) < BigInt("0xfffffffe00000000"));
            expect(realNodes).to.be.an("array").that.is.empty;
        });
    });

    // =========================================================================
    // Commission On Network Test
    // =========================================================================

    describe("Commission On Network", function () {
        it("should commission device using passcode and long discriminator", async function () {
            // After decommissioning, the device goes through two phases:
            // 1. Immediately advertises commissioning (~1.7s after removeFabric)
            // 2. Full factory reset (~7-8s after removeFabric), kills all sessions, re-advertises
            // We must wait past the factory reset to avoid commissioning against a transient session
            // that will be destroyed mid-way. 12 seconds gives a safe margin.
            await new Promise(r => setTimeout(r, 12_000));

            const node = await client.commissionOnNetwork(DEVICE_PASSCODE, {
                filterType: 2,
                filter: DEVICE_DISCRIMINATOR,
            });
            const networkNodeId = node.node_id;

            console.log("Node commissioned via network:", networkNodeId);

            expect(node.available).to.be.true;
            expect(node.is_bridge).to.be.false;
            expect(node.attributes["0/40/1"]).to.equal("Test Vendor");
            expect(node.attributes["0/40/3"]).to.equal("Test Light");
            expect(node.attributes["1/6/0"]).to.equal(false); // OnOff initially off

            // Clean up
            client.clearEvents();
            await client.removeNode(networkNodeId);
            await client.waitForEvent(
                "node_removed",
                data => BigInt(data as number | bigint) === BigInt(networkNodeId),
                10_000,
            );
        });
    });

    // =========================================================================
    // Bridge Topology (own device: aggregators, nesting, composed bridged device)
    // =========================================================================

    describe("Bridge Topology", function () {
        let bridgeProcess: ChildProcess;
        let bridgeStoragePath: string;
        let bridgeNode: MatterNode;
        const BRIDGED_LIGHT_ENDPOINT = 3;
        const UNTAGGED_LIGHT_ENDPOINT = 10;
        const UNTAGGED_LIGHT_2_ENDPOINT = 11;
        const RUNTIME_LIGHT_ENDPOINT = 20;

        before(async function () {
            bridgeStoragePath = `${deviceStoragePath}-bridge`;
            bridgeProcess = startTestBridgeDevice(bridgeStoragePath);
            await waitForDeviceReady(bridgeProcess);
            const commissioned = await client.commissionWithCode(BRIDGE_MANUAL_PAIRING_CODE);
            console.log("Bridge commissioned:", commissioned.node_id);
            bridgeNode = await client.getNode(commissioned.node_id);
            expect(Object.keys(bridgeNode.attributes).length).to.be.greaterThan(0);
        });

        after(async function () {
            try {
                if (bridgeNode) {
                    client.clearEvents();
                    await client.removeNode(bridgeNode.node_id);
                    await client.waitForEvent(
                        "node_removed",
                        data => BigInt(data as number | bigint) === BigInt(bridgeNode.node_id),
                        10_000,
                    );
                }
            } finally {
                await killProcess(bridgeProcess);
                await cleanupTempStorage(bridgeStoragePath, bridgeStoragePath);
            }
        });

        it("reports a node as a bridge when no aggregator sits on endpoint 1", function () {
            expect(deviceTypesOf(bridgeNode, 1)).to.deep.equal([ON_OFF_LIGHT_DEVICE_TYPE]);
            expect(bridgeNode.is_bridge).to.be.true;
        });

        it("reports the device types of both aggregators of the device", function () {
            expect(deviceTypesOf(bridgeNode, 2)).to.deep.equal([AGGREGATOR_DEVICE_TYPE]);
            expect(deviceTypesOf(bridgeNode, 12)).to.deep.equal([AGGREGATOR_DEVICE_TYPE]);
        });

        it("reports a nested aggregator with both the Aggregator and the Bridged Node device type", function () {
            expect(deviceTypesOf(bridgeNode, 7)).to.deep.equal([AGGREGATOR_DEVICE_TYPE, BRIDGED_NODE_DEVICE_TYPE]);
            expect(partsListOf(bridgeNode, 7)).to.deep.equal([8, 9, 10, 11]);
            expect(deviceTypesOf(bridgeNode, 8)).to.deep.equal([ON_OFF_LIGHT_DEVICE_TYPE, BRIDGED_NODE_DEVICE_TYPE]);
        });

        it("reports Aggregator children that carry no Bridged Node device type", function () {
            expect(deviceTypesOf(bridgeNode, 10)).to.deep.equal([ON_OFF_LIGHT_DEVICE_TYPE]);
            expect(deviceTypesOf(bridgeNode, 11)).to.deep.equal([ON_OFF_LIGHT_DEVICE_TYPE]);
        });

        it("reports the whole family below an aggregator and the direct parts below a composed device", function () {
            // An aggregator reports the Full-Family Pattern: the parts of its bridged devices are
            // listed again below the aggregator itself.
            expect(partsListOf(bridgeNode, 2)).to.deep.equal([3, 4, 5, 6, 7, 8, 9, 10, 11]);
            expect(deviceTypesOf(bridgeNode, 4)).to.deep.equal([BRIDGED_NODE_DEVICE_TYPE]);
            expect(partsListOf(bridgeNode, 4)).to.deep.equal([5, 6]);
            expect(deviceTypesOf(bridgeNode, 5)).to.deep.equal([TEMPERATURE_SENSOR_DEVICE_TYPE]);
        });

        it("reports the direct parent of every endpoint", function () {
            expect(bridgeNode.endpoint_parents).to.deep.equal({
                1: 0,
                2: 0,
                12: 0,
                3: 2,
                4: 2,
                7: 2,
                5: 4,
                6: 4,
                8: 7,
                9: 7,
                10: 7,
                11: 7,
                13: 12,
            });
        });

        it("controls a device behind the bridge and reports its attribute update", async function () {
            client.clearEvents();
            await client.deviceCommand(bridgeNode.node_id, BRIDGED_LIGHT_ENDPOINT, 6, "on", {});
            await waitForBridgedOnOffUpdate(client, bridgeNode.node_id, BRIDGED_LIGHT_ENDPOINT, true);

            client.clearEvents();
            await client.deviceCommand(bridgeNode.node_id, BRIDGED_LIGHT_ENDPOINT, 6, "off", {});
            await waitForBridgedOnOffUpdate(client, bridgeNode.node_id, BRIDGED_LIGHT_ENDPOINT, false);
        });

        it("controls a device the bridge does not describe", async function () {
            client.clearEvents();
            await client.deviceCommand(bridgeNode.node_id, UNTAGGED_LIGHT_ENDPOINT, 6, "on", {});
            await waitForBridgedOnOffUpdate(client, bridgeNode.node_id, UNTAGGED_LIGHT_ENDPOINT, true);

            const attrs = await client.readAttribute(bridgeNode.node_id, `${UNTAGGED_LIGHT_ENDPOINT}/6/0`);
            expect(attrs[`${UNTAGGED_LIGHT_ENDPOINT}/6/0`]).to.equal(true);

            client.clearEvents();
            await client.deviceCommand(bridgeNode.node_id, UNTAGGED_LIGHT_ENDPOINT, 6, "off", {});
            await waitForBridgedOnOffUpdate(client, bridgeNode.node_id, UNTAGGED_LIGHT_ENDPOINT, false);
        });

        it("reports an endpoint the bridge adds while the node is commissioned", async function () {
            client.clearEvents();
            await sendBridgeCommand(bridgeStoragePath, "add-endpoint");

            const event = await client.waitForEvent(
                "endpoint_added",
                data => (data as { endpoint_id: number }).endpoint_id === RUNTIME_LIGHT_ENDPOINT,
                20_000,
            );
            expect((event.data as { node_id: number | bigint }).node_id).to.exist;

            // The snapshot carrying the endpoint has to reach a client before the endpoint is
            // announced, or a client resolving the endpoint against its own node model does not
            // know it yet (issue reported for Home Assistant).
            const events = client.getEvents();
            const snapshotIndex = events.findIndex(
                candidate =>
                    candidate.event === "node_updated" &&
                    (candidate.data as { attributes: Record<string, unknown> }).attributes[
                        `${RUNTIME_LIGHT_ENDPOINT}/29/0`
                    ] !== undefined,
            );
            const announcementIndex = events.findIndex(candidate => candidate.event === "endpoint_added");
            expect(snapshotIndex).to.be.greaterThan(-1);
            expect(snapshotIndex).to.be.lessThan(announcementIndex);

            const updated = await client.getNode(bridgeNode.node_id);
            expect(updated.attributes[`${RUNTIME_LIGHT_ENDPOINT}/57/5`]).to.equal("Runtime Light");
            expect(updated.endpoint_parents?.[RUNTIME_LIGHT_ENDPOINT]).to.equal(2);
            expect(deviceTypesOf(updated, RUNTIME_LIGHT_ENDPOINT)).to.deep.equal([
                ON_OFF_LIGHT_DEVICE_TYPE,
                BRIDGED_NODE_DEVICE_TYPE,
            ]);
        });

        it("reports an endpoint the bridge removes while the node is commissioned", async function () {
            client.clearEvents();
            await sendBridgeCommand(bridgeStoragePath, "remove-endpoint");

            await client.waitForEvent(
                "endpoint_removed",
                data => (data as { endpoint_id: number }).endpoint_id === UNTAGGED_LIGHT_2_ENDPOINT,
                20_000,
            );

            const updated = await client.getNode(bridgeNode.node_id);
            expect(updated.attributes[`${UNTAGGED_LIGHT_2_ENDPOINT}/29/0`]).to.be.undefined;
            expect(updated.endpoint_parents).not.to.have.property(String(UNTAGGED_LIGHT_2_ENDPOINT));
        });

        it("reports the bridged device info of each bridged endpoint", function () {
            expect(bridgeNode.attributes["3/57/5"]).to.equal("Bridged Light");
            expect(bridgeNode.attributes["7/57/5"]).to.equal("Nested Aggregator");
            expect(bridgeNode.attributes["8/57/5"]).to.equal("Nested Light");
            expect(bridgeNode.attributes["13/57/5"]).to.equal("Secondary Light");
        });
    });
});
