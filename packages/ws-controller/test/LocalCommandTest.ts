/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    Environment,
    FabricId,
    LogDestination,
    Logger,
    LogLevel,
    MockStorageService,
    NodeId,
    VendorId,
} from "@matter/main";
import type { MatterController } from "../src/controller/MatterController.js";
import { ConfigStorage } from "../src/server/ConfigStorage.js";
import { WebSocketControllerHandler } from "../src/server/WebSocketControllerHandler.js";
import type { MatterNode } from "../src/types/WebSocketMessageTypes.js";

function nodeDetails(nodeId: NodeId, available: boolean): MatterNode {
    return {
        node_id: nodeId,
        date_commissioned: "2026-01-02T03:04:05.000000",
        last_interview: "2026-02-03T04:05:06.000000",
        interview_version: 6,
        available,
        is_bridge: false,
        attributes: {},
        attribute_subscriptions: [],
    };
}

const ICD_STATE = {
    supported: false,
    lit_supported: false,
    registered: false,
    operating_mode: null,
    awake: null,
    available: null,
    next_expected_checkin: null,
};

const TOPOLOGY = { nodes: [], connections: [] };

describe("WebSocketControllerHandler.runLocalCommand", () => {
    const populated = new Array<NodeId>();
    const changed = new Array<string>();
    let handler: WebSocketControllerHandler;

    beforeEach(async () => {
        const env = new Environment("local-command-test");
        new MockStorageService(env);
        const nodes = new Map([
            [NodeId(1), true],
            [NodeId(2), false],
        ]);
        const commandHandler = {
            getNodeIds: () => [...nodes.keys()],
            hasNode: (nodeId: NodeId) => nodes.has(nodeId),
            ensureNodePopulated: async (nodeId: NodeId) => {
                populated.push(nodeId);
            },
            getNodeDetails: (nodeId: NodeId) => nodeDetails(nodeId, nodes.get(nodeId) ?? false),
            pingNode: async (nodeId: NodeId, attempts: number) => ({ [`node-${nodeId}`]: attempts === 1 }),
            getFabrics: async () => [
                { fabricId: FabricId(4660), vendorId: VendorId(4939), fabricIndex: 1, label: "Home" },
            ],
            handleReadAttributes: async (nodeId: NodeId, paths: string[], fabricFiltered: boolean) =>
                nodeId === NodeId(2) ? {} : { [paths.join(",")]: fabricFiltered },
            interviewNode: async (nodeId: NodeId) => {
                changed.push(`interview ${nodeId}`);
            },
            resyncIcd: async (nodeId: NodeId) => {
                changed.push(`resync ${nodeId}`);
            },
            checkNodeUpdate: async (nodeId: NodeId) => (nodeId === NodeId(1) ? { software_version: 5 } : null),
            getIcdState: (nodeId: NodeId) => ({ ...ICD_STATE, supported: nodeId === NodeId(2) }),
            bleEnabled: false,
            bleProxyEnabled: false,
            getCommissionerNodeId: () => NodeId(112233),
            start: async () => {},
            getCommissionerFabricData: async () => ({
                fabricId: FabricId(1),
                compressedFabricId: 1n,
                fabricIndex: 1,
            }),
        };
        populated.length = 0;
        changed.length = 0;
        const networkTopology = {
            addNodeSource: () => {},
            getTopology: async () => ({ ...TOPOLOGY, collected_at: 1 }),
            refresh: async () => ({ ...TOPOLOGY, collected_at: 2 }),
        };
        handler = new WebSocketControllerHandler(
            { commandHandler, networkTopology, startBorderRouterDiscovery: () => false } as unknown as MatterController,
            await ConfigStorage.create(env),
            "local-command-test",
        );
    });

    it("answers server_info as the WebSocket command does", async () => {
        const info = await handler.runLocalCommand("server_info", {});

        expect(info.sdk_version).to.match(/^matter-server\/local-command-test /);
        expect(info.controller_node_id).to.equal(NodeId(112233));
        expect(info.wifi_credentials_set).to.equal(false);
    });

    it("answers get_nodes with its filter", async () => {
        const all = await handler.runLocalCommand("get_nodes", {});
        const available = await handler.runLocalCommand("get_nodes", { only_available: true });

        expect(all.map(node => node.node_id)).to.deep.equal([NodeId(1), NodeId(2)]);
        expect(available.map(node => node.node_id)).to.deep.equal([NodeId(1)]);
    });

    it("answers get_node for a node that exists", async () => {
        const node = await handler.runLocalCommand("get_node", { node_id: 2 });

        expect(node.node_id).to.equal(NodeId(2));
        expect(node.available).to.equal(false);
        expect(populated).to.deep.equal([NodeId(2)]);
    });

    it("answers ping_node with one attempt by default", async () => {
        expect(await handler.runLocalCommand("ping_node", { node_id: 1 })).to.deep.equal({ "node-1": true });
    });

    it("answers get_matter_fabrics with the vendor name", async () => {
        expect(await handler.runLocalCommand("get_matter_fabrics", { node_id: 1 })).to.deep.equal([
            {
                fabric_id: FabricId(4660),
                vendor_id: 4939,
                fabric_index: 1,
                fabric_label: "Home",
                vendor_name: "Open Home Foundation",
            },
        ]);
    });

    it("answers get_icd_state for the node that is asked for", async () => {
        const state = await handler.runLocalCommand("get_icd_state", { node_id: 2 });

        expect(state).to.deep.equal({ ...ICD_STATE, supported: true });
    });

    it("answers get_network_topology from the stored data, or reads it again on request", async () => {
        const stored = await handler.runLocalCommand("get_network_topology", {});
        const refreshed = await handler.runLocalCommand("get_network_topology", { refresh: true });

        expect(stored.collected_at).to.equal(1);
        expect(refreshed.collected_at).to.equal(2);
    });

    it("answers read_attribute with the values of one path, not filtered by fabric", async () => {
        const values = await handler.runLocalCommand("read_attribute", { node_id: 1, attribute_path: "0/40/1" });

        expect(values).to.deep.equal({ "0/40/1": false });
    });

    it("fails read_attribute when the node returns no value", async () => {
        await expect(
            handler.runLocalCommand("read_attribute", { node_id: 2, attribute_path: "0/40/1" }),
        ).to.be.rejectedWith("Failed to read attribute: no values returned");
    });

    it("answers check_node_update with the update, or null without one", async () => {
        expect(await handler.runLocalCommand("check_node_update", { node_id: 1 })).to.deep.equal({
            software_version: 5,
        });
        expect(await handler.runLocalCommand("check_node_update", { node_id: 2 })).to.equal(null);
    });

    it("answers interview_node and resync_icd with null after the work is done", async () => {
        expect(await handler.runLocalCommand("interview_node", { node_id: 1 })).to.equal(null);
        expect(await handler.runLocalCommand("resync_icd", { node_id: 2 })).to.equal(null);

        expect(changed).to.deep.equal(["interview 1", "resync 2"]);
    });

    it("answers set_loglevel with the levels that are active", async () => {
        const before = Logger.level;
        try {
            const levels = await handler.runLocalCommand("set_loglevel", { console_loglevel: "error" });

            expect(levels.console_loglevel).to.equal("error");
        } finally {
            Logger.level = before;
        }
    });

    it("answers set_loglevel for the console without changing the level of the log file", async () => {
        const before = Logger.level;
        Logger.destinations.file = LogDestination({ write: () => {}, level: LogLevel.WARN });
        try {
            const levels = await handler.runLocalCommand("set_loglevel", { console_loglevel: "debug" });

            expect(levels).to.deep.equal({ console_loglevel: "debug", file_loglevel: "warning" });
        } finally {
            delete (Logger.destinations as Record<string, unknown>).file;
            Logger.level = before;
        }
    });

    it("fails get_node for a node that does not exist", async () => {
        await expect(handler.runLocalCommand("get_node", { node_id: 3 })).to.be.rejectedWith("Node 3 does not exist");
    });
});
