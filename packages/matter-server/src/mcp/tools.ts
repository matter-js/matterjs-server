/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    type ArgsOf,
    ClusterMap,
    GlobalAttributes,
    type LocalCommand,
    type MatterNode,
    type ResponseOf,
    toBigIntAwareJson,
} from "@matter-server/ws-controller";
import { MatterModel } from "@matter/main/model";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

/** What the tools need from the server: the WebSocket handler in production, a stand-in in tests. */
export interface McpCommandRunner {
    runLocalCommand<C extends LocalCommand>(command: C, args: ArgsOf<C>): Promise<ResponseOf<C>>;
}

const READ_ONLY = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
} as const;

/** For a tool that changes state that the server can restore by itself. */
const CHANGES = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
} as const;

/** For a tool that removes stored data. */
const REMOVES = { ...CHANGES, destructiveHint: true } as const;

const LOG_LEVELS = ["critical", "error", "warning", "notice", "info", "debug"] as const;

const BASIC_INFORMATION = 40;
const DESCRIPTOR = 29;

// Clusters with the Wi-Fi name, fabric IDs or key sets: Network Commissioning, Operational Credentials,
// Wi-Fi Network Management and Joint Fabric Datastore
const PRIVATE_CLUSTERS = new Set([49, 62, 1105, 1874]);

// The IDs above these are the wildcards of an attribute path
const MAX_ENDPOINT_ID = 0xfffe;
const MAX_ID = 0xfffffffe;

const idOrNameSchema = z.union([z.number().int().nonnegative(), z.string().min(1)]);

/** Makes "On/Off" and "Power Source", the names of the specification, match "OnOff" and "PowerSource". */
function toLookupKey(value: string | number): string {
    return String(value)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

/** Converts an ID that the cluster metadata did not resolve as a name. */
function toId(value: string | number, kind: string): number {
    if (typeof value === "string" && !/^\d+$/.test(value)) {
        throw new Error(`Unknown ${kind} "${value}"`);
    }
    const id = Number(value);
    if (!(id <= MAX_ID)) {
        throw new Error(`Invalid ${kind} ID ${value}`);
    }
    return id;
}

/** A node ID above 2^53 does not fit a JSON number, so it is also accepted as a string of digits. */
const nodeIdSchema = z
    .union([
        z.number().int().nonnegative(),
        z
            .string()
            .regex(/^\d+$/)
            // The refine also runs when the regex fails, and BigInt() throws for a value that is not digits
            .refine(value => !/^\d+$/.test(value) || BigInt(value) < 2n ** 64n, "A Matter node ID is below 2^64"),
    ])
    .describe("The ID of a Matter node, from list_nodes. Give an ID above 2^53 as a string of digits.");

function toNodeId(nodeId: number | string): number | bigint {
    return typeof nodeId === "string" ? BigInt(nodeId) : nodeId;
}

const ICD_MANAGEMENT = 70;

/**
 * Fails at once for a node that cannot answer now. The server would otherwise wait for a timeout,
 * or until a sleeping node wakes up, which can take longer than an MCP client waits.
 */
async function requireReachable(commands: McpCommandRunner, nodeId: number | bigint): Promise<void> {
    const node = await commands.runLocalCommand("get_node", { node_id: nodeId });
    if (!node.available) {
        throw new Error(
            `Node ${nodeId} is not available: the server has no connection to it. ` +
                "ping_node shows whether its IP addresses answer.",
        );
    }
    if (node.attributes[`0/${ICD_MANAGEMENT}/65532`] === undefined) {
        return;
    }
    let icd: ResponseOf<"get_icd_state">;
    try {
        icd = await commands.runLocalCommand("get_icd_state", { node_id: nodeId });
    } catch {
        // Imported test nodes refuse the ICD commands, and they answer at once
        return;
    }
    if (icd.supported && icd.awake === false) {
        throw new Error(
            `Node ${nodeId} is a sleepy device that sleeps now, so it cannot answer. Try again after it ` +
                "wakes up, for example when the user presses its button. get_icd_state shows its state.",
        );
    }
}

/** Waits at most `waitMs` for a refresh of the topology and returns the stored topology after that. */
async function refreshedTopology(commands: McpCommandRunner, waitMs: number) {
    let timer: Parameters<typeof clearTimeout>[0];
    const waited = new Promise<undefined>(resolve => {
        timer = setTimeout(resolve, waitMs);
    });
    const topology = await Promise.race([commands.runLocalCommand("get_network_topology", { refresh: true }), waited]);
    clearTimeout(timer);
    return topology ?? (await commands.runLocalCommand("get_network_topology", {}));
}

function result(data: unknown) {
    return { content: [{ type: "text" as const, text: toBigIntAwareJson(data) }] };
}

/** Answers a failed command as a tool error, so the model reads the message instead of a protocol error. */
async function run(tool: () => Promise<unknown>) {
    try {
        return result(await tool());
    } catch (error) {
        return {
            content: [{ type: "text" as const, text: error instanceof Error ? error.message : String(error) }],
            isError: true,
        };
    }
}

function basicInformation(node: MatterNode, attributeId: number): unknown {
    return node.attributes[`0/${BASIC_INFORMATION}/${attributeId}`] ?? null;
}

function nodeSummary(node: MatterNode) {
    return {
        node_id: node.node_id,
        available: node.available,
        vendor_name: basicInformation(node, 1),
        product_name: basicInformation(node, 3),
        node_label: basicInformation(node, 5),
        software_version: basicInformation(node, 10),
        is_bridge: node.is_bridge,
        matter_version: node.matter_version ?? null,
        date_commissioned: node.date_commissioned,
        last_interview: node.last_interview,
    };
}

function nodeEndpoints(node: MatterNode) {
    const endpoints = new Map<number, { device_types: string[]; clusters: string[] }>();
    for (const [path, value] of Object.entries(node.attributes)) {
        const [endpointId, clusterId, attributeId] = path.split("/").map(Number);
        if (clusterId !== DESCRIPTOR || !Array.isArray(value)) continue;
        const endpoint = endpoints.get(endpointId) ?? { device_types: [], clusters: [] };
        endpoints.set(endpointId, endpoint);
        if (attributeId === 0) {
            // DeviceTypeList: structs with the device type ID in field 0
            endpoint.device_types = value.map((entry: Record<string, unknown>) => {
                const id = Number(entry["0"]);
                return MatterModel.standard.deviceTypes.find(deviceType => deviceType.id === id)?.name ?? String(id);
            });
        } else if (attributeId === 1) {
            // ServerList: the IDs of the clusters the endpoint has
            endpoint.clusters = value.map((id: unknown) => ClusterMap[String(id)]?.model.name ?? String(id));
        }
    }
    return [...endpoints.entries()].sort(([a], [b]) => a - b).map(([endpoint, details]) => ({ endpoint, ...details }));
}

export interface McpServerOptions {
    /**
     * How long get_network_topology waits for a refresh before it answers with the stored topology.
     * The server waits up to 30 seconds for the nodes, as long as some MCP clients wait for an answer.
     */
    topologyRefreshWaitMs?: number;
}

const DEFAULT_TOPOLOGY_REFRESH_WAIT_MS = 20_000;

/** Creates an MCP server with the tools of the Matter server. */
export function createMcpServer(
    commands: McpCommandRunner,
    serverVersion: string,
    { topologyRefreshWaitMs = DEFAULT_TOPOLOGY_REFRESH_WAIT_MS }: McpServerOptions = {},
): McpServer {
    // A stateless server cannot notify a client, so it does not offer list change notifications
    const server = new McpServer(
        { name: "matter-server", version: serverVersion },
        { capabilities: { tools: { listChanged: false } } },
    );

    server.registerTool(
        "get_server_info",
        {
            title: "Get Matter server info",
            description:
                "Get the state of the Matter server: its version, the node ID of the controller, how many " +
                "Matter nodes it has and how many of them are unavailable, whether Bluetooth is enabled, and " +
                "whether Wi-Fi and Thread credentials are set for commissioning. Use this for a first look at " +
                "a Matter problem, then list_nodes for the nodes.",
            inputSchema: z.object({}),
            annotations: READ_ONLY,
        },
        async () =>
            await run(async () => {
                const info = await commands.runLocalCommand("server_info", {});
                const nodes = await commands.runLocalCommand("get_nodes", {});
                return {
                    version: info.sdk_version,
                    schema_version: info.schema_version,
                    controller_node_id: info.controller_node_id ?? null,
                    node_count: nodes.length,
                    unavailable_node_count: nodes.filter(node => !node.available).length,
                    bluetooth_enabled: info.bluetooth_enabled,
                    ble_proxy_enabled: info.ble_proxy_enabled ?? false,
                    wifi_credentials_set: info.wifi_credentials_set,
                    thread_credentials_set: info.thread_credentials_set,
                };
            }),
    );

    server.registerTool(
        "list_nodes",
        {
            title: "List Matter nodes",
            description:
                "List the Matter nodes of the server, sorted by node ID. A node is one Matter device, or a " +
                "bridge with more devices behind it. Each node has its ID, whether it is available, the vendor " +
                "and product name, the label the user gave it, the software version, the Matter version, and " +
                "when it was commissioned and last interviewed. Set 'unavailable_only' to list only the nodes " +
                "the server cannot reach. Use get_node for the endpoints of one node.",
            inputSchema: z.object({
                unavailable_only: z.boolean().optional().describe("Only list the nodes that are not available."),
            }),
            annotations: READ_ONLY,
        },
        async ({ unavailable_only }) =>
            await run(async () => {
                const nodes = await commands.runLocalCommand("get_nodes", {});
                return {
                    nodes: nodes
                        .filter(node => !(unavailable_only && node.available))
                        .sort((a, b) => (BigInt(a.node_id) < BigInt(b.node_id) ? -1 : 1))
                        .map(nodeSummary),
                };
            }),
    );

    server.registerTool(
        "get_node",
        {
            title: "Get Matter node",
            description:
                "Get the details of one Matter node, by its ID from list_nodes: the data of the list, plus " +
                "its endpoints. An endpoint is one function of the device, for example one socket of a power " +
                "strip, with its device types and the clusters it has. Endpoint 0 describes the node itself. " +
                "This reads what the server already knows and sends nothing to the node.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: READ_ONLY,
        },
        async ({ node_id }) =>
            await run(async () => {
                const node = await commands.runLocalCommand("get_node", { node_id: toNodeId(node_id) });
                return { ...nodeSummary(node), endpoints: nodeEndpoints(node) };
            }),
    );

    server.registerTool(
        "ping_node",
        {
            title: "Ping Matter node",
            description:
                "Send an ICMP ping from the server host to every IP address the server finds for one Matter " +
                "node, by its ID from list_nodes. 'reachable' is true when at least one address answered. " +
                "'addresses' is empty when the server found no IP address for the node. A node that answers " +
                "but is not available has a problem in Matter and not in the IP network. A failed ping is " +
                "not proof of a fault: a node that is available, for example a Thread node, can fail every " +
                "ping, and a battery-powered node can sleep. The call can take up to about 15 seconds.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: READ_ONLY,
        },
        async ({ node_id }) =>
            await run(async () => {
                const answers = await commands.runLocalCommand("ping_node", { node_id: toNodeId(node_id) });
                const addresses = Object.entries(answers)
                    .map(([address, reachable]) => ({ address, reachable }))
                    .sort((a, b) => a.address.localeCompare(b.address));
                return { reachable: addresses.some(address => address.reachable), addresses };
            }),
    );

    server.registerTool(
        "get_node_fabrics",
        {
            title: "Get Matter node fabrics",
            description:
                "List the fabrics of one Matter node, by its ID from list_nodes. A fabric is one smart home " +
                "system that controls the node, for example Home Assistant, Apple Home or Google Home. Each " +
                "fabric has its index on the node, its label and the vendor that owns it. Use this to see " +
                "which systems a device is shared with. The server reads the list from the node, so the node " +
                "must be available and awake. The tool fails at once for a node that is not.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: READ_ONLY,
        },
        async ({ node_id }) =>
            await run(async () => {
                await requireReachable(commands, toNodeId(node_id));
                const fabrics = await commands.runLocalCommand("get_matter_fabrics", { node_id: toNodeId(node_id) });
                return {
                    fabrics: fabrics.map(fabric => ({
                        fabric_index: fabric.fabric_index ?? null,
                        fabric_label: fabric.fabric_label ?? null,
                        vendor_id: fabric.vendor_id ?? null,
                        vendor_name: fabric.vendor_name ?? null,
                    })),
                };
            }),
    );

    server.registerTool(
        "get_icd_state",
        {
            title: "Get Matter sleepy device state",
            description:
                "Get what the server knows about the sleep behaviour of one Matter node, by its ID from " +
                "list_nodes. A battery-powered node can be an Intermittently Connected Device (ICD) that " +
                "sleeps most of the time. 'supported' is false for a node that is not an ICD, and the other " +
                "values are then false or null. 'operating_mode' is 'SIT' for a node that wakes up often, and " +
                "'LIT' for a node that sleeps long and checks in with the server. 'lit_supported' says " +
                "whether the node can use 'LIT'. 'registered' says whether the server is registered for " +
                "those check-ins. 'next_expected_checkin' is the time in UTC by which the server expects the " +
                "next check-in. It is null when none is scheduled, which includes a node that the server " +
                "holds a subscription to. 'awake' is false when the server knows that the node sleeps now. It " +
                "is true while a 'LIT' node is awake, for a node that is not in 'LIT' mode, and when the " +
                "server does not follow the sleep state. 'available' " +
                "is the check-in state of the ICD and not the 'available' of list_nodes. A sleeping node " +
                "that is not available in list_nodes can be working as designed.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: READ_ONLY,
        },
        async ({ node_id }) =>
            await run(async () => {
                const state = await commands.runLocalCommand("get_icd_state", { node_id: toNodeId(node_id) });
                return {
                    supported: state.supported,
                    lit_supported: state.lit_supported,
                    registered: state.registered,
                    operating_mode: state.operating_mode,
                    awake: state.awake,
                    available: state.available,
                    next_expected_checkin:
                        state.next_expected_checkin === null
                            ? null
                            : new Date(state.next_expected_checkin).toISOString(),
                };
            }),
    );

    server.registerTool(
        "get_network_topology",
        {
            title: "Get Matter network topology",
            description:
                "Get how the Matter nodes are connected: the Thread mesh and the Wi-Fi access points. Use " +
                "this when nodes are slow or unavailable, to find a weak link, a node with one weak route, or " +
                "nodes on another Thread network. 'nodes' has the Matter nodes ('kind' is 'matter', with " +
                "'node_id' from list_nodes), the Thread border routers and other Thread devices that a Matter " +
                "node has a link to, and the Wi-Fi access points. A Thread node has the 'ext_pan_id' of its " +
                "network: nodes with different values are on different Thread networks. 'role' is what a " +
                "Matter node reports as its role in the mesh. For a border router or another Thread device " +
                "it is an estimate. 'connections' are the links between two nodes by their 'id', each with a " +
                "'strength' of 'strong', 'medium', 'weak' or 'unknown'. A Thread connection has the link " +
                "quality 'lqi', and the signal 'rssi' in dBm when the node reported it, for each direction " +
                "that was observed. Only Thread and Wi-Fi nodes get connections. One of them that is missing " +
                "from 'connections' has no known link. The result comes from what the server has stored, so " +
                "the links of an unavailable node are the last known ones. Set 'refresh' to read the tables " +
                "from the available nodes first, which takes up to about 20 seconds. When the refresh takes " +
                "longer, for example because a sleepy node does not answer, the result is the stored " +
                "topology and 'collected_at' is older. The refresh goes on, and a later call returns it.",
            inputSchema: z.object({
                refresh: z.boolean().optional().describe("Read the network tables from the nodes before answering."),
            }),
            annotations: READ_ONLY,
        },
        async ({ refresh }) =>
            await run(async () => {
                const topology =
                    refresh === true
                        ? await refreshedTopology(commands, topologyRefreshWaitMs)
                        : await commands.runLocalCommand("get_network_topology", { refresh });
                return {
                    collected_at: new Date(topology.collected_at).toISOString(),
                    // The Wi-Fi name is left out
                    nodes: topology.nodes.map(({ ssid: _ssid, last_seen, ...node }) => ({
                        ...node,
                        ...(last_seen !== undefined && { last_seen: new Date(last_seen).toISOString() }),
                    })),
                    connections: topology.connections,
                };
            }),
    );

    server.registerTool(
        "read_attribute",
        {
            title: "Read Matter node attributes",
            description:
                "Read attributes of one cluster from one Matter node, by its ID from list_nodes. Use this " +
                "when the other tools do not have the value you need, for example the battery level or a " +
                "diagnostic counter. The server reads the values from the node, so the node must be " +
                "available and awake. The tool fails at once for a node that is not. A value that the node " +
                "refuses to give is left out. get_node lists the endpoints of a node and the names of their " +
                "clusters. Each value has its endpoint, the ID of the attribute and, when the server knows it, " +
                "the name of the attribute. The values are raw: a struct has the numeric field IDs as keys, and " +
                "an enum is a number. A number above 2^53 is written as plain digits. Clusters with network " +
                "names, fabric IDs or keys cannot be read with this tool: Network Commissioning, Operational " +
                "Credentials, Wi-Fi Network Management and Joint Fabric Datastore.",
            inputSchema: z.object({
                node_id: nodeIdSchema,
                cluster: idOrNameSchema.describe(
                    "The cluster, by its name from get_node or by its numeric ID, for example 'PowerSource' or 47.",
                ),
                attribute: idOrNameSchema
                    .optional()
                    .describe(
                        "The attribute, by name or numeric ID. Leave it out to read every attribute of the cluster.",
                    ),
                endpoint: z
                    .number()
                    .int()
                    .nonnegative()
                    .max(MAX_ENDPOINT_ID)
                    .optional()
                    .describe("The endpoint to read from. Leave it out to read from every endpoint with the cluster."),
            }),
            annotations: READ_ONLY,
        },
        async ({ node_id, cluster, attribute, endpoint }) =>
            await run(async () => {
                const known = ClusterMap[toLookupKey(cluster)];
                const clusterId = known?.clusterId ?? toId(cluster, "cluster");
                if (PRIVATE_CLUSTERS.has(clusterId)) {
                    throw new Error(`Cluster ${known?.model.name ?? clusterId} cannot be read with this tool`);
                }
                const attributeId =
                    attribute === undefined
                        ? "*"
                        : (known?.attributes[toLookupKey(attribute)]?.id ?? toId(attribute, "attribute"));
                await requireReachable(commands, toNodeId(node_id));
                const values = await commands.runLocalCommand("read_attribute", {
                    node_id: toNodeId(node_id),
                    attribute_path: `${endpoint ?? "*"}/${clusterId}/${attributeId}`,
                });
                return {
                    cluster: known?.model.name ?? null,
                    cluster_id: clusterId,
                    values: Object.entries(values).map(([path, value]) => {
                        const [valueEndpoint, , id] = path.split("/").map(Number);
                        return {
                            endpoint: valueEndpoint,
                            attribute_id: id,
                            attribute: (known?.attributes[id] ?? GlobalAttributes[id])?.name ?? null,
                            value,
                        };
                    }),
                };
            }),
    );

    server.registerTool(
        "check_node_update",
        {
            title: "Check Matter node software update",
            description:
                "Check whether there is a software update for one Matter node, by its ID from list_nodes. " +
                "When the server does not know an update yet, it asks the update source, which can be the " +
                "Distributed Compliance Ledger on the internet, and downloads the update file to the server. " +
                "An update that was already approved for the node can then continue. This tool does not " +
                "approve or start an update itself. 'update' is null when the server found no update, which " +
                "includes a check that failed. Otherwise it has the new version, the link to the release " +
                "notes when there is one, and 'update_source', which says where the update comes from. The " +
                "tool fails when software updates are turned off on the server.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: { ...CHANGES, openWorldHint: true },
        },
        async ({ node_id }) =>
            await run(async () => {
                const update = await commands.runLocalCommand("check_node_update", { node_id: toNodeId(node_id) });
                return {
                    update:
                        update === null
                            ? null
                            : {
                                  software_version: update.software_version,
                                  software_version_string: update.software_version_string,
                                  release_notes_url: update.release_notes_url ?? null,
                                  update_source: update.update_source,
                              },
                };
            }),
    );

    server.registerTool(
        "interview_node",
        {
            title: "Interview Matter node",
            description:
                "Make the server read all data of one Matter node again, by its ID from list_nodes. Use this " +
                "when the stored data of a node looks old or incomplete, for example after a software update " +
                "of the device. The node must be available and awake, and the tool fails at once for a " +
                "node that is not. This updates the data that the server has " +
                "stored for the node and tells the connected clients that the node changed. It changes " +
                "nothing on the device.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: CHANGES,
        },
        async ({ node_id }) =>
            await run(async () => {
                await requireReachable(commands, toNodeId(node_id));
                await commands.runLocalCommand("interview_node", { node_id: toNodeId(node_id) });
                return { interviewed: true };
            }),
    );

    server.registerTool(
        "resync_icd",
        {
            title: "Resync Matter sleepy device registration",
            description:
                "Renew the check-in registration of one sleepy Matter node (ICD) that can use 'LIT' mode, by " +
                "its ID from list_nodes. Use this when get_icd_state shows a 'LIT' node that no longer checks " +
                "in. The server removes the registration it has stored and starts its subscription to the " +
                "node again. With the subscription back, the server sends a new registration to the device, " +
                "which can take until the node wakes up. Until then the device keeps its old registration. " +
                "When the server does not subscribe to the node, it only removes the stored registration. " +
                "The tool does not wait for the new registration: call get_icd_state later to see it. It " +
                "refuses a node that cannot use 'LIT' mode.",
            inputSchema: z.object({ node_id: nodeIdSchema }),
            annotations: REMOVES,
        },
        async ({ node_id }) =>
            await run(async () => {
                const nodeId = toNodeId(node_id);
                // Only such a node gets a new registration after the stored one is removed
                if (!(await commands.runLocalCommand("get_icd_state", { node_id: nodeId })).lit_supported) {
                    throw new Error(`Node ${nodeId} cannot use LIT mode, so it has no registration to renew`);
                }
                await commands.runLocalCommand("resync_icd", { node_id: nodeId });
                return { resync_started: true };
            }),
    );

    server.registerTool(
        "set_log_level",
        {
            title: "Set Matter server log level",
            description:
                "Set how much the Matter server writes to its log, for the console, the log file or both. " +
                "Use 'debug' to collect details for a problem report, and set the level back afterwards: " +
                "'debug' writes much more. " +
                "The result has the levels that are now active. 'file_level' is null when the server does not " +
                "write a log file, and a level for the file is then ignored. The server does not store the " +
                "levels.",
            inputSchema: z.object({
                console_level: z.enum(LOG_LEVELS).optional().describe("The new level of the console log."),
                file_level: z.enum(LOG_LEVELS).optional().describe("The new level of the log file."),
            }),
            annotations: CHANGES,
        },
        async ({ console_level, file_level }) =>
            await run(async () => {
                if (console_level === undefined && file_level === undefined) {
                    throw new Error("Give console_level, file_level or both");
                }
                const levels = await commands.runLocalCommand("set_loglevel", {
                    console_loglevel: console_level,
                    file_loglevel: file_level,
                });
                return { console_level: levels.console_loglevel, file_level: levels.file_loglevel };
            }),
    );

    return server;
}
