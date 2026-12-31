/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Environment, FabricId, MockStorageService, NodeId } from "@matter/main";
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

describe("WebSocketControllerHandler.runLocalCommand", () => {
    const populated = new Array<NodeId>();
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
        handler = new WebSocketControllerHandler(
            { commandHandler } as unknown as MatterController,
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

    it("fails get_node for a node that does not exist", async () => {
        await expect(handler.runLocalCommand("get_node", { node_id: 3 })).to.be.rejectedWith("Node 3 does not exist");
    });
});
