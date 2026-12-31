/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    type ArgsOf,
    ClusterMap,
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

const BASIC_INFORMATION = 40;
const DESCRIPTOR = 29;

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

/** Creates an MCP server with the tools of the Matter server. */
export function createMcpServer(commands: McpCommandRunner, serverVersion: string): McpServer {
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
                const node = await commands.runLocalCommand("get_node", {
                    node_id: typeof node_id === "string" ? BigInt(node_id) : node_id,
                });
                return { ...nodeSummary(node), endpoints: nodeEndpoints(node) };
            }),
    );

    return server;
}
