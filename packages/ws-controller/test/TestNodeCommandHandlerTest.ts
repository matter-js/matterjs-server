/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { createNodeDump } from "@matter-server/ws-client";
import { AttributeId, ClusterId, EndpointNumber, NodeId } from "@matter/main";
import { TestNodeCommandHandler } from "../src/controller/TestNodeCommandHandler.js";

function dump(endpointParents: unknown): string {
    return JSON.stringify({
        data: {
            node: {
                node_id: 5,
                date_commissioned: "2026-01-01T00:00:00",
                last_interview: "2026-01-01T00:00:00",
                interview_version: 6,
                available: true,
                is_bridge: false,
                attributes: { "0/29/3": [1], "1/29/3": [] },
                attribute_subscriptions: [],
                endpoint_parents: endpointParents,
            },
        },
    });
}

async function importOne(endpointParents: unknown) {
    const handler = new TestNodeCommandHandler();
    const [nodeId] = handler.importTestNodes(dump(endpointParents));
    return handler.getNodeDetails(NodeId(nodeId));
}

describe("TestNodeCommandHandler", () => {
    describe("importTestNodes", () => {
        it("keeps the endpoint parents of the dump", async function () {
            const node = await importOne({ 1: 0 });

            expect(node.endpoint_parents).to.deep.equal({ 1: 0 });
        });

        it("imports a dump with null endpoint parents as not providing them", async function () {
            const node = await importOne(null);

            expect(node.endpoint_parents).to.equal(undefined);
        });

        it("imports a dump without endpoint parents as not providing them", async function () {
            const node = await importOne(undefined);

            expect(node.endpoint_parents).to.equal(undefined);
        });

        it("imports a createNodeDump output as a test node with a new node id", async function () {
            const exported = {
                node_id: 0x1an,
                date_commissioned: "2026-01-01T00:00:00",
                last_interview: "2026-01-02T00:00:00",
                interview_version: 6,
                available: true,
                is_bridge: true,
                attributes: { "0/40/3": "Light", "1/1029/0": 18446744073709551615n, "2/29/3": [] },
                attribute_subscriptions: [] as const,
                matter_version: "1.4.0",
                endpoint_parents: { 1: 0, 2: 1 },
            };
            const handler = new TestNodeCommandHandler();

            const [nodeId] = handler.importTestNodes(createNodeDump(exported));
            const node = await handler.getNodeDetails(NodeId(nodeId));

            expect(node).to.deep.equal({
                node_id: BigInt(nodeId),
                date_commissioned: exported.date_commissioned,
                last_interview: exported.last_interview,
                interview_version: exported.interview_version,
                available: exported.available,
                is_bridge: exported.is_bridge,
                attributes: exported.attributes,
                attribute_subscriptions: [],
                endpoint_parents: exported.endpoint_parents,
            });
        });
    });

    describe("handleWriteAtomicAttribute", () => {
        it("answers success for the written path without a device", async () => {
            const handler = new TestNodeCommandHandler();
            const [nodeId] = handler.importTestNodes(dump(undefined));

            const result = await handler.handleWriteAtomicAttribute({
                nodeId: NodeId(nodeId),
                endpointId: EndpointNumber(1),
                clusterId: ClusterId(513),
                attributeId: AttributeId(80),
                value: [],
                dataVersion: 0,
            });

            expect(result).to.deep.equal({ endpointId: 1, clusterId: 513, attributeId: 80, status: 0 });
        });
    });
});
