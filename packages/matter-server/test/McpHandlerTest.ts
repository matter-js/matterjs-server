/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type {
    ArgsOf,
    IcdStateData,
    LocalCommand,
    MatterNode,
    MatterSoftwareVersion,
    NodePingResult,
    ResponseOf,
    UpdateSource,
    WebSocketControllerHandler,
} from "@matter-server/ws-controller";
import { McpHandler, MCP_PATH } from "../src/mcp/McpHandler.js";
import type { McpCommandRunner } from "../src/mcp/tools.js";
import { HealthHandler } from "../src/server/HealthHandler.js";
import { WebServer } from "../src/server/WebServer.js";

// Above 2^53, so it only survives as a bigint
const LARGE_NODE_ID = 18446744069414584320n;

function node(data: Partial<MatterNode> & Pick<MatterNode, "node_id">): MatterNode {
    return {
        date_commissioned: "2026-01-02T03:04:05.000000",
        last_interview: "2026-02-03T04:05:06.000000",
        interview_version: 6,
        available: true,
        is_bridge: false,
        attributes: {},
        attribute_subscriptions: [],
        ...data,
    };
}

const PLUG = node({
    node_id: 5,
    matter_version: "1.4.0",
    attributes: {
        "0/40/1": "Example",
        "0/40/3": "Smart plug",
        "0/40/5": "Coffee machine",
        "0/40/10": "1.2.3",
        "0/29/0": [{ "0": 22, "1": 1 }],
        "0/29/1": [29, 40],
        "1/29/0": [{ "0": 266, "1": 2 }],
        // 64000 is not a cluster of the Matter specification
        "1/29/1": [6, 29, 64000],
    },
});
const SENSOR = node({ node_id: LARGE_NODE_ID, available: false });
// A battery-powered node with the ICD Management cluster
const DOOR = node({ node_id: 7, attributes: { "0/70/65532": 7 } });

const TOPOLOGY: ResponseOf<"get_network_topology"> = {
    collected_at: Date.UTC(2026, 11, 30, 12, 0, 0),
    nodes: [
        {
            id: "5",
            kind: "matter",
            network_type: "thread",
            node_id: 5,
            role: "router",
            available: true,
            ext_pan_id: "DEADBEEFCAFE1122",
            network_name: "OpenThread",
        },
        {
            id: "br_0011223344556677",
            kind: "border_router",
            network_type: "thread",
            role: "leader",
            host_name: "Kitchen",
            last_seen: Date.UTC(2026, 11, 30, 11, 59, 0),
        },
        {
            id: "ap_112233445566",
            kind: "wifi_ap",
            network_type: "wifi",
            ssid: "Home network",
            bssid: "11:22:33:44:55:66",
        },
    ],
    connections: [
        {
            source: "5",
            target: "br_0011223344556677",
            network: "thread",
            strength: "weak",
            source_to_target: { strength: "weak", lqi: 1, rssi: -92 },
        },
    ],
};

class FakeCommands implements McpCommandRunner {
    readonly calls = new Array<{ command: LocalCommand; args: unknown }>();
    nodes = [SENSOR, PLUG];
    pingResult: NodePingResult = { "fe80::2": false, "192.168.1.20": true };
    update: MatterSoftwareVersion | null = {
        vid: 4939,
        pid: 1,
        software_version: 5,
        software_version_string: "1.3.0",
        min_applicable_software_version: 1,
        max_applicable_software_version: 4,
        update_source: "main-net-dcl" as UpdateSource,
    };
    icdState: IcdStateData = {
        supported: true,
        lit_supported: true,
        registered: true,
        operating_mode: "LIT",
        awake: false,
        available: true,
        next_expected_checkin: Date.UTC(2026, 11, 30, 12, 0, 0),
    };

    /** get_icd_state fails with this message when it is set. */
    icdError?: string;
    /** A refresh of the topology does not answer, as when a sleepy node does not. */
    refreshNeverAnswers = false;
    /** A command waits for this before it answers. */
    gate?: Promise<void>;

    async runLocalCommand<C extends LocalCommand>(command: C, args: ArgsOf<C>): Promise<ResponseOf<C>> {
        this.calls.push({ command, args });
        await this.gate;
        if (this.refreshNeverAnswers && command === "get_network_topology" && (args as { refresh?: boolean }).refresh) {
            await new Promise(() => {});
        }
        const results: { [K in LocalCommand]: () => ResponseOf<K> } = {
            server_info: () => ({
                fabric_id: 1n,
                compressed_fabric_id: 2n,
                fabric_index: 1,
                schema_version: 14,
                min_supported_schema_version: 11,
                sdk_version: "matter-server/1.2.3 (matter.js/0.18.2)",
                wifi_credentials_set: true,
                wifi_ssid: "Home network",
                thread_credentials_set: false,
                bluetooth_enabled: false,
                controller_node_id: 112233,
            }),
            get_nodes: () => this.nodes,
            get_node: () => {
                const { node_id } = args as ArgsOf<"get_node">;
                const found = this.nodes.find(candidate => BigInt(candidate.node_id) === BigInt(node_id));
                if (found === undefined) {
                    throw new Error(`Node ${node_id} does not exist`);
                }
                return found;
            },
            ping_node: () => this.pingResult,
            get_matter_fabrics: () => [
                {
                    fabric_id: 4660n,
                    vendor_id: 4939,
                    fabric_index: 1,
                    fabric_label: "Home",
                    vendor_name: "Open Home Foundation",
                },
                { fabric_id: 22136n, vendor_id: 4937, fabric_index: 2 },
            ],
            get_icd_state: () => {
                if (this.icdError !== undefined) {
                    throw new Error(this.icdError);
                }
                return this.icdState;
            },
            get_network_topology: () => TOPOLOGY,
            read_attribute: () => ({ "1/47/12": 190, "2/47/65533": 3, "2/47/64000": null }),
            check_node_update: () => this.update,
            interview_node: () => null,
            resync_icd: () => null,
            set_loglevel: () => ({ console_loglevel: "debug", file_loglevel: null }),
        };
        return results[command]();
    }
}

describe("McpHandler", () => {
    let commands: FakeCommands;
    let server: WebServer;
    let nextId = 1;

    beforeEach(async () => {
        commands = new FakeCommands();
        // The health handler listens to the same requests, as every handler of the server does
        const health = { health: () => ({ version: "1.2.3", node_count: 2 }) } as unknown as WebSocketControllerHandler;
        server = new WebServer({ listenAddresses: ["127.0.0.1"], port: 0 }, [
            new HealthHandler(health),
            new McpHandler(commands, "1.2.3", { topologyRefreshWaitMs: 50 }),
        ]);
        await server.start();
    });

    let stopped = false;

    afterEach(async () => {
        if (!stopped) {
            await server.stop();
        }
        stopped = false;
    });

    /** Posts a body as it is: a string is sent without another JSON encoding. */
    function post(body: unknown, headers: Record<string, string> = {}) {
        return fetch(`http://127.0.0.1:${server.port}${MCP_PATH}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Accept: "application/json, text/event-stream",
                ...headers,
            },
            body: typeof body === "string" ? body : JSON.stringify(body),
        });
    }

    async function request(method: string, params: Record<string, unknown> = {}) {
        const response = await post({ jsonrpc: "2.0", id: nextId++, method, params });
        expect(response.status).to.equal(200);
        // The answer is a JSON body, or one server-sent event with the JSON in its data line
        const body = await response.text();
        const json =
            body
                .split("\n")
                .find(line => line.startsWith("data: "))
                ?.slice(6) ?? body;
        const { result } = JSON.parse(json) as { result: Record<string, any> };
        return result;
    }

    /** Calls a tool and returns its result, and whether the tool reported an error. */
    async function callTool(name: string, args: Record<string, unknown> = {}) {
        const result = await request("tools/call", { name, arguments: args });
        const text: string = result.content[0].text;
        return { text, isError: result.isError === true };
    }

    it("lists the tools", async () => {
        const { tools } = await request("tools/list");

        expect(tools.map((tool: { name: string }) => tool.name)).to.deep.equal([
            "get_server_info",
            "list_nodes",
            "get_node",
            "ping_node",
            "get_node_fabrics",
            "get_icd_state",
            "get_network_topology",
            "read_attribute",
            "check_node_update",
            "interview_node",
            "resync_icd",
            "set_log_level",
        ]);
    });

    it("returns the server state without the Wi-Fi name and the fabric", async () => {
        const { text, isError } = await callTool("get_server_info");

        expect(isError).to.equal(false);
        expect(JSON.parse(text)).to.deep.equal({
            version: "matter-server/1.2.3 (matter.js/0.18.2)",
            schema_version: 14,
            controller_node_id: 112233,
            node_count: 2,
            unavailable_node_count: 1,
            bluetooth_enabled: false,
            ble_proxy_enabled: false,
            wifi_credentials_set: true,
            thread_credentials_set: false,
        });
    });

    it("lists the nodes by node ID and keeps a large node ID exact", async () => {
        const { text } = await callTool("list_nodes");

        expect(text).to.contain(`"node_id":${LARGE_NODE_ID}`);
        // The large ID is beyond what JSON.parse keeps, so only the order and the plug are compared
        const { nodes } = JSON.parse(text) as { nodes: Array<Record<string, unknown>> };
        expect(nodes.map(listed => listed.available)).to.deep.equal([true, false]);
        expect(nodes[0]).to.deep.equal({
            node_id: 5,
            available: true,
            vendor_name: "Example",
            product_name: "Smart plug",
            node_label: "Coffee machine",
            software_version: "1.2.3",
            is_bridge: false,
            matter_version: "1.4.0",
            date_commissioned: "2026-01-02T03:04:05.000000",
            last_interview: "2026-02-03T04:05:06.000000",
        });
    });

    it("lists only the unavailable nodes on request", async () => {
        const { text } = await callTool("list_nodes", { unavailable_only: true });

        const { nodes } = JSON.parse(text) as { nodes: Array<Record<string, unknown>> };
        expect(nodes.map(listed => listed.available)).to.deep.equal([false]);
        expect(nodes[0].vendor_name).to.equal(null);
    });

    it("returns the endpoints of a node with the names of device types and clusters", async () => {
        const { text } = await callTool("get_node", { node_id: 5 });

        const result = JSON.parse(text) as Record<string, unknown>;
        expect(result.product_name).to.equal("Smart plug");
        expect(result.endpoints).to.deep.equal([
            { endpoint: 0, device_types: ["RootNode"], clusters: ["Descriptor", "BasicInformation"] },
            { endpoint: 1, device_types: ["OnOffPlugInUnit"], clusters: ["OnOff", "Descriptor", "64000"] },
        ]);
    });

    it("accepts a large node ID as a string", async () => {
        const { isError } = await callTool("get_node", { node_id: LARGE_NODE_ID.toString() });

        expect(isError).to.equal(false);
        expect(commands.calls.at(-1)).to.deep.equal({ command: "get_node", args: { node_id: LARGE_NODE_ID } });
    });

    it("refuses a node ID that a JSON number cannot hold", async () => {
        const response = await post(
            `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_node","arguments":{"node_id":${LARGE_NODE_ID}}}}`,
        );

        expect(await response.text()).to.contain("isError");
        expect(commands.calls).to.deep.equal([]);
    });

    it("refuses a node ID that does not fit 64 bits", async () => {
        const { text, isError } = await callTool("get_node", { node_id: (2n ** 64n).toString() });

        expect(isError).to.equal(true);
        expect(text).to.contain("A Matter node ID is below 2^64");
        expect(commands.calls).to.deep.equal([]);
    });

    it("refuses a node ID string that is not digits", async () => {
        const { text, isError } = await callTool("get_node", { node_id: "abc" });

        expect(isError).to.equal(true);
        expect(text).to.contain("must match pattern");
        expect(commands.calls).to.deep.equal([]);
    });

    it("offers no list change notifications", async () => {
        const { capabilities } = await request("initialize", {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
        });

        expect(capabilities.tools).to.deep.equal({ listChanged: false });
    });

    it("reports a failed command as a tool error", async () => {
        const { text, isError } = await callTool("get_node", { node_id: 99 });

        expect(isError).to.equal(true);
        expect(text).to.equal("Node 99 does not exist");
    });

    it("pings a node and reports every address", async () => {
        const { text } = await callTool("ping_node", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({
            reachable: true,
            addresses: [
                { address: "192.168.1.20", reachable: true },
                { address: "fe80::2", reachable: false },
            ],
        });
        expect(commands.calls.at(-1)).to.deep.equal({ command: "ping_node", args: { node_id: 5 } });
    });

    it("reports a node as not reachable when no address answers", async () => {
        commands.pingResult = { "192.168.1.20": false };

        const { text } = await callTool("ping_node", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({
            reachable: false,
            addresses: [{ address: "192.168.1.20", reachable: false }],
        });
    });

    it("reports a node without a known address as not reachable", async () => {
        commands.pingResult = {};

        const { text } = await callTool("ping_node", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({ reachable: false, addresses: [] });
    });

    it("lists the fabrics of a node without the fabric IDs", async () => {
        const { text } = await callTool("get_node_fabrics", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({
            fabrics: [
                { fabric_index: 1, fabric_label: "Home", vendor_id: 4939, vendor_name: "Open Home Foundation" },
                { fabric_index: 2, fabric_label: null, vendor_id: 4937, vendor_name: null },
            ],
        });
    });

    it("refuses to read the fabrics of a node that is not available", async () => {
        const { text, isError } = await callTool("get_node_fabrics", { node_id: String(LARGE_NODE_ID) });

        expect(isError).to.equal(true);
        expect(text).to.equal(
            `Node ${LARGE_NODE_ID} is not available: the server has no connection to it. ` +
                "ping_node shows whether its IP addresses answer.",
        );
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node"]);
    });

    it("refuses to read the fabrics of a sleepy node that sleeps now", async () => {
        commands.nodes = [...commands.nodes, DOOR];

        const { text, isError } = await callTool("get_node_fabrics", { node_id: 7 });

        expect(isError).to.equal(true);
        expect(text).to.contain("Node 7 is a sleepy device that sleeps now");
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node", "get_icd_state"]);
    });

    for (const [name, change] of [
        ["while it is awake", (fake: FakeCommands) => (fake.icdState = { ...fake.icdState, awake: true })],
        [
            "when the node refuses the ICD commands",
            (fake: FakeCommands) => (fake.icdError = "ICD commands are not supported for test nodes"),
        ],
    ] as const) {
        it(`reads the fabrics of a sleepy node ${name}`, async () => {
            commands.nodes = [...commands.nodes, DOOR];
            change(commands);

            const { isError } = await callTool("get_node_fabrics", { node_id: 7 });

            expect(isError).to.equal(false);
            expect(commands.calls.at(-1)?.command).to.equal("get_matter_fabrics");
        });
    }

    it("returns the sleep state of a node with the next check-in as a time", async () => {
        const { text } = await callTool("get_icd_state", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({
            supported: true,
            lit_supported: true,
            registered: true,
            operating_mode: "LIT",
            awake: false,
            available: true,
            next_expected_checkin: "2026-12-30T12:00:00.000Z",
        });
    });

    it("refuses the endpoint ID that is the wildcard", async () => {
        const { isError } = await callTool("read_attribute", { node_id: 5, cluster: 47, endpoint: 65535 });

        expect(isError).to.equal(true);
        expect(commands.calls).to.deep.equal([]);
    });

    it("returns no check-in time when none is known", async () => {
        commands.icdState = { ...commands.icdState, next_expected_checkin: null };

        const { text } = await callTool("get_icd_state", { node_id: 5 });

        expect(JSON.parse(text).next_expected_checkin).to.equal(null);
    });

    it("returns the network topology with times and without the Wi-Fi name", async () => {
        const { text } = await callTool("get_network_topology");

        expect(text).to.not.contain("Home network");
        expect(JSON.parse(text)).to.deep.equal({
            collected_at: "2026-12-30T12:00:00.000Z",
            nodes: [
                TOPOLOGY.nodes[0],
                { ...TOPOLOGY.nodes[1], last_seen: "2026-12-30T11:59:00.000Z" },
                { id: "ap_112233445566", kind: "wifi_ap", network_type: "wifi", bssid: "11:22:33:44:55:66" },
            ],
            connections: TOPOLOGY.connections,
        });
        expect(commands.calls.at(-1)).to.deep.equal({ command: "get_network_topology", args: { refresh: undefined } });
    });

    it("reads the tables from the nodes on request", async () => {
        await callTool("get_network_topology", { refresh: true });

        expect(commands.calls.at(-1)).to.deep.equal({ command: "get_network_topology", args: { refresh: true } });
    });

    it("answers with the stored topology when the refresh takes too long", async () => {
        commands.refreshNeverAnswers = true;

        const { text, isError } = await callTool("get_network_topology", { refresh: true });

        expect(isError).to.equal(false);
        expect(JSON.parse(text).collected_at).to.equal("2026-12-30T12:00:00.000Z");
        expect(commands.calls).to.deep.equal([
            { command: "get_network_topology", args: { refresh: true } },
            { command: "get_network_topology", args: {} },
        ]);
    });

    it("reads every attribute of a cluster by its name and names the attributes", async () => {
        const { text } = await callTool("read_attribute", { node_id: 5, cluster: "PowerSource" });

        expect(JSON.parse(text)).to.deep.equal({
            cluster: "PowerSource",
            cluster_id: 47,
            values: [
                { endpoint: 1, attribute_id: 12, attribute: "BatPercentRemaining", value: 190 },
                { endpoint: 2, attribute_id: 65533, attribute: "ClusterRevision", value: 3 },
                { endpoint: 2, attribute_id: 64000, attribute: null, value: null },
            ],
        });
        expect(commands.calls.at(-1)).to.deep.equal({
            command: "read_attribute",
            args: { node_id: 5, attribute_path: "*/47/*" },
        });
    });

    for (const [name, args, path] of [
        ["by name", { cluster: "powersource", attribute: "batPercentRemaining", endpoint: 0 }, "0/47/12"],
        ["by ID", { cluster: 47, attribute: 12, endpoint: 0 }, "0/47/12"],
        ["by ID in a string", { cluster: "47", attribute: "12" }, "*/47/12"],
        ["by the names of the specification", { cluster: "Power Source", attribute: "BatPercentRemaining" }, "*/47/12"],
        ["of a cluster the server does not know", { cluster: 64001, attribute: 1 }, "*/64001/1"],
    ] as const) {
        it(`reads one attribute ${name}`, async () => {
            await callTool("read_attribute", { node_id: 5, ...args });

            expect(commands.calls.at(-1)).to.deep.equal({
                command: "read_attribute",
                args: { node_id: 5, attribute_path: path },
            });
        });
    }

    for (const [args, message] of [
        [{ cluster: "NetworkCommissioning" }, "Cluster NetworkCommissioning cannot be read with this tool"],
        [{ cluster: 62 }, "Cluster OperationalCredentials cannot be read with this tool"],
        [{ cluster: "49" }, "Cluster NetworkCommissioning cannot be read with this tool"],
        [{ cluster: "wifinetworkmanagement" }, "Cluster WiFiNetworkManagement cannot be read with this tool"],
        [{ cluster: 1874 }, "Cluster JointFabricDatastore cannot be read with this tool"],
        [{ cluster: 4294967295 }, "Invalid cluster ID 4294967295"],
        [{ cluster: "100000000000000000000000" }, "Invalid cluster ID 100000000000000000000000"],
        [{ cluster: 47, attribute: 4294967295 }, "Invalid attribute ID 4294967295"],
        [{ cluster: "NoSuchCluster" }, 'Unknown cluster "NoSuchCluster"'],
        [{ cluster: 47, attribute: "noSuchAttribute" }, 'Unknown attribute "noSuchAttribute"'],
    ] as const) {
        it(`refuses to read: ${message}`, async () => {
            const { text, isError } = await callTool("read_attribute", { node_id: 5, ...args });

            expect(isError).to.equal(true);
            expect(text).to.equal(message);
            expect(commands.calls).to.deep.equal([]);
        });
    }

    it("refuses to read from a node that is not available", async () => {
        const { text, isError } = await callTool("read_attribute", {
            node_id: String(LARGE_NODE_ID),
            cluster: "OnOff",
        });

        expect(isError).to.equal(true);
        expect(text).to.contain(`Node ${LARGE_NODE_ID} is not available`);
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node"]);
    });

    it("refuses to read from a sleepy node that sleeps now", async () => {
        commands.nodes = [...commands.nodes, DOOR];

        const { text, isError } = await callTool("read_attribute", { node_id: 7, cluster: "PowerSource" });

        expect(isError).to.equal(true);
        expect(text).to.contain("Node 7 is a sleepy device that sleeps now");
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node", "get_icd_state"]);
    });

    it("returns the software update of a node", async () => {
        const { text } = await callTool("check_node_update", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({
            update: {
                software_version: 5,
                software_version_string: "1.3.0",
                release_notes_url: null,
                update_source: "main-net-dcl",
            },
        });
        expect(commands.calls.at(-1)).to.deep.equal({ command: "check_node_update", args: { node_id: 5 } });
    });

    it("returns no software update when the server found none", async () => {
        commands.update = null;

        const { text } = await callTool("check_node_update", { node_id: 5 });

        expect(JSON.parse(text)).to.deep.equal({ update: null });
    });

    it("marks only the tools that change something as not read-only", async () => {
        const { tools } = (await request("tools/list")) as {
            tools: Array<{ name: string; annotations: { readOnlyHint: boolean; destructiveHint: boolean } }>;
        };

        const changes = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
        const changing = tools.filter(tool => !tool.annotations.readOnlyHint || tool.annotations.destructiveHint);
        expect(Object.fromEntries(changing.map(tool => [tool.name, tool.annotations]))).to.deep.equal({
            // The update check can ask the Distributed Compliance Ledger
            check_node_update: { ...changes, openWorldHint: true },
            interview_node: changes,
            resync_icd: { ...changes, destructiveHint: true },
            set_log_level: changes,
        });
    });

    it("interviews a node with a large ID", async () => {
        commands.nodes = [{ ...SENSOR, available: true }, PLUG];

        const { text, isError } = await callTool("interview_node", { node_id: String(LARGE_NODE_ID) });

        expect(isError).to.equal(false);
        expect(JSON.parse(text)).to.deep.equal({ interviewed: true });
        expect(commands.calls).to.deep.equal([
            { command: "get_node", args: { node_id: LARGE_NODE_ID } },
            { command: "interview_node", args: { node_id: LARGE_NODE_ID } },
        ]);
    });

    it("refuses to interview a node that is not available", async () => {
        const { text, isError } = await callTool("interview_node", { node_id: String(LARGE_NODE_ID) });

        expect(isError).to.equal(true);
        expect(text).to.contain(`Node ${LARGE_NODE_ID} is not available`);
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node"]);
    });

    it("refuses to interview a sleepy node that sleeps now", async () => {
        commands.nodes = [...commands.nodes, DOOR];

        const { text, isError } = await callTool("interview_node", { node_id: 7 });

        expect(isError).to.equal(true);
        expect(text).to.contain("Node 7 is a sleepy device that sleeps now");
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_node", "get_icd_state"]);
    });

    it("starts the resync of a node that can use LIT mode", async () => {
        const { text, isError } = await callTool("resync_icd", { node_id: 5 });

        expect(isError).to.equal(false);
        expect(JSON.parse(text)).to.deep.equal({ resync_started: true });
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_icd_state", "resync_icd"]);
        expect(commands.calls.at(-1)?.args).to.deep.equal({ node_id: 5 });
    });

    it("refuses the resync of a node that cannot use LIT mode", async () => {
        commands.icdState = { ...commands.icdState, lit_supported: false };

        const { text, isError } = await callTool("resync_icd", { node_id: 5 });

        expect(isError).to.equal(true);
        expect(text).to.equal("Node 5 cannot use LIT mode, so it has no registration to renew");
        expect(commands.calls.map(call => call.command)).to.deep.equal(["get_icd_state"]);
    });

    it("sets only the level of the log file", async () => {
        await callTool("set_log_level", { file_level: "debug" });

        expect(commands.calls.at(-1)?.args).to.deep.equal({ console_loglevel: undefined, file_loglevel: "debug" });
    });

    it("sets the log levels and returns the active ones", async () => {
        const { text } = await callTool("set_log_level", { console_level: "debug", file_level: "info" });

        expect(JSON.parse(text)).to.deep.equal({ console_level: "debug", file_level: null });
        expect(commands.calls.at(-1)).to.deep.equal({
            command: "set_loglevel",
            args: { console_loglevel: "debug", file_loglevel: "info" },
        });
    });

    it("refuses to set the log levels without a level", async () => {
        const { text, isError } = await callTool("set_log_level");

        expect(isError).to.equal(true);
        expect(text).to.equal("Give console_level, file_level or both");
        expect(commands.calls).to.deep.equal([]);
    });

    it("refuses a log level that does not exist", async () => {
        const { isError } = await callTool("set_log_level", { console_level: "loud" });

        expect(isError).to.equal(true);
        expect(commands.calls).to.deep.equal([]);
    });

    it("refuses a request from another origin", async () => {
        const response = await post(
            { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
            { Origin: "http://example.com" },
        );

        expect(response.status).to.equal(403);
        expect(commands.calls).to.deep.equal([]);
    });

    it("accepts a request from its own origin", async () => {
        const response = await post(
            { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
            { Origin: `http://127.0.0.1:${server.port}` },
        );

        expect(response.status).to.equal(200);
    });

    it("leaves the paths of the other handlers alone", async () => {
        const response = await fetch(`http://127.0.0.1:${server.port}/health`);

        expect(response.status).to.equal(200);
        expect(await response.json()).to.deep.equal({ version: "1.2.3", node_count: 2 });
    });

    it("answers 503 while the server shuts down", async () => {
        server.initiateShutdown();

        const response = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

        expect(response.status).to.equal(503);
    });

    it("lets a running tool call answer during the shutdown and answers 503 to a new request", async () => {
        let release!: () => void;
        commands.gate = new Promise(resolve => (release = resolve));
        const running = callTool("list_nodes");
        while (commands.calls.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 5));
        }

        server.initiateShutdown();
        const stopping = server.stop();
        stopped = true;
        const refused = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
        release();

        expect(refused.status).to.equal(503);
        expect((await running).isError).to.equal(false);
        await stopping;
    });

    it("answers a path below the endpoint with 404", async () => {
        const response = await fetch(`http://127.0.0.1:${server.port}${MCP_PATH}/other`, { method: "POST" });

        expect(response.status).to.equal(404);
    });
});
