/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { MatterNode } from "@matter-server/ws-client";
import {
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    NODE_LABEL_ATTRIBUTE_PATH,
    NODE_LABEL_CLUSTER_ID,
    nodeLabelPath,
    nodeLabelSupported,
    readNodeLabel,
} from "../src/util/node-label.js";

function node(attributes: Record<string, unknown>): MatterNode {
    return new MatterNode({
        node_id: 1,
        date_commissioned: "",
        last_interview: "",
        interview_version: 1,
        available: true,
        is_bridge: true,
        attributes,
        attribute_subscriptions: [],
    });
}

const BRIDGED = BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID;

describe("node-label util", () => {
    it("builds the NodeLabel path of a bridged device's own endpoint", () => {
        expect(nodeLabelPath(4, BRIDGED)).to.equal("4/57/5");
        expect(NODE_LABEL_ATTRIBUTE_PATH).to.equal("0/40/5");
    });

    describe("readNodeLabel", () => {
        for (const [name, value] of [
            ["a label with surrounding blanks", "  Kitchen  "],
            ["a NUL padded label", "Kitchen\u0000\u0000\u0000"],
            ["a missing label", undefined],
            ["a value that is no string", 5],
        ] as const) {
            it(`reads ${name} like MatterNode.nodeLabel`, () => {
                const n = node({ "0/40/5": value, "4/57/5": value });
                expect(readNodeLabel(n, "4/57/5")).to.equal(n.nodeLabel);
                expect(readNodeLabel(n, NODE_LABEL_ATTRIBUTE_PATH)).to.equal(n.nodeLabel);
            });
        }

        it("reads the label of the given path", () => {
            const n = node({ "0/40/5": "Bridge", "4/57/5": " Door " });
            expect(readNodeLabel(n, "4/57/5")).to.equal("Door");
            expect(readNodeLabel(n, NODE_LABEL_ATTRIBUTE_PATH)).to.equal("Bridge");
        });
    });

    describe("nodeLabelSupported", () => {
        it("is true when the AttributeList contains NodeLabel", () => {
            expect(nodeLabelSupported(node({ "4/57/65531": [3, 5, 17] }), 4, BRIDGED)).to.equal(true);
        });

        it("is false when the AttributeList lacks NodeLabel", () => {
            expect(nodeLabelSupported(node({ "4/57/65531": [3, 17] }), 4, BRIDGED)).to.equal(false);
        });

        it("is undefined while the AttributeList is not in the cache", () => {
            expect(nodeLabelSupported(node({}), 4, BRIDGED)).to.equal(undefined);
            expect(nodeLabelSupported(node({ "4/57/65531": null }), 4, BRIDGED)).to.equal(undefined);
        });

        it("reads an index-keyed AttributeList", () => {
            expect(nodeLabelSupported(node({ "4/57/65531": { "0": 3, "1": 5 } }), 4, BRIDGED)).to.equal(true);
        });

        it("reads the AttributeList of the given cluster", () => {
            const n = node({ "0/40/65531": [5], "0/57/65531": [3] });
            expect(nodeLabelSupported(n, 0, NODE_LABEL_CLUSTER_ID)).to.equal(true);
            expect(nodeLabelSupported(n, 0, BRIDGED)).to.equal(false);
        });

        it("reads bigint AttributeList entries", () => {
            expect(nodeLabelSupported(node({ "4/57/65531": [BigInt(3), BigInt(5)] }), 4, BRIDGED)).to.equal(true);
        });

        it("reads the AttributeList of the given endpoint only", () => {
            expect(nodeLabelSupported(node({ "4/57/65531": [5], "5/57/65531": [3] }), 5, BRIDGED)).to.equal(false);
        });
    });
});
