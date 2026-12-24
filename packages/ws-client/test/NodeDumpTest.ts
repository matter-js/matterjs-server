/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { parseBigIntAwareJson } from "../src/json-utils.js";
import { MatterNode, MatterNodeData } from "../src/models/node.js";
import { createNodeDump, REDACTED } from "../src/node-dump.js";

/** Every field set: a field added to MatterNodeData must be added here, and the first test then checks the export. */
const NODE_DATA: Required<MatterNodeData> = {
    node_id: 0xffff_fffe_0000_0001n,
    date_commissioned: "2026-01-01T00:00:00",
    last_interview: "2026-01-02T00:00:00",
    interview_version: 6,
    available: true,
    disabled: false,
    is_bridge: false,
    attributes: { "0/40/3": "Light", "0/29/3": [1], "1/1029/0": 18446744073709551615n },
    attribute_subscriptions: [],
    matter_version: "1.4.0",
    endpoint_parents: { 1: 0 },
};

describe("createNodeDump", () => {
    it("writes the node under data.node with every MatterNodeData field", () => {
        const dump = parseBigIntAwareJson(createNodeDump(NODE_DATA));

        expect(dump).to.deep.equal({ data: { node: NODE_DATA } });
    });

    it("keeps an int64 attribute value exact", () => {
        const text = createNodeDump(NODE_DATA);

        expect(text).to.match(/"1\/1029\/0":\s*18446744073709551615\b/);
    });

    it("redacts the attributes that identify a location, device or network, on every endpoint", () => {
        const kept = {
            "0/40/3": "Light",
            "0/40/16": false,
            "0/49/3": 30,
            "0/51/1": 3,
            "0/53/1": 15,
            "0/53/7": [{ extAddress: 0x1122_3344_5566_7788n }],
            "0/54/4": -50,
            "3/57/1": "Vendor",
            "1/2822/0": 0,
            "1/6/6": 1,
        };
        const node = {
            ...NODE_DATA,
            attributes: {
                ...kept,
                "0/40/5": "Kitchen",
                "0/40/6": "XX",
                "0/40/15": "serial",
                "0/40/18": "unique",
                "0/49/1": [{ networkID: "AAEC", connected: true }],
                "0/49/6": "AAEC",
                "0/51/0": [{ hardwareAddress: "AAEC", IPv6Addresses: ["/oAAAAAAAAA="] }],
                "0/53/2": "thread-network",
                "0/53/3": 0x1234,
                "0/53/4": 0x1122_3344_5566_7788n,
                "0/53/5": "/f8AAAAAAAA=",
                "0/54/0": "AAECAwQF",
                "3/57/5": "Lamp",
                "3/57/15": "bridged-serial",
                "3/57/18": "bridged-unique",
                "1/2822/1": "delivery-point",
                "1/2822/2": "meter-serial",
                "2/40/6": "XX",
            },
        };

        const dump = parseBigIntAwareJson(createNodeDump(node));

        expect(dump).to.deep.equal({
            data: {
                node: {
                    ...node,
                    attributes: {
                        ...kept,
                        "0/40/5": REDACTED,
                        "0/40/6": REDACTED,
                        "0/40/15": REDACTED,
                        "0/40/18": REDACTED,
                        "0/49/1": REDACTED,
                        "0/49/6": REDACTED,
                        "0/51/0": REDACTED,
                        "0/53/2": REDACTED,
                        "0/53/3": REDACTED,
                        "0/53/4": REDACTED,
                        "0/53/5": REDACTED,
                        "0/54/0": REDACTED,
                        "3/57/5": REDACTED,
                        "3/57/15": REDACTED,
                        "3/57/18": REDACTED,
                        "1/2822/1": REDACTED,
                        "1/2822/2": REDACTED,
                        "2/40/6": REDACTED,
                    },
                },
            },
        });
        expect(node.attributes["0/40/15"]).to.equal("serial");
    });

    it("writes the MatterNodeData fields of a MatterNode, without its wrapped data", () => {
        const node = new MatterNode({
            ...NODE_DATA,
            matter_version: undefined,
            endpoint_parents: undefined,
        });

        const dump = parseBigIntAwareJson(createNodeDump(node));

        expect(dump).to.deep.equal({
            data: {
                node: {
                    node_id: NODE_DATA.node_id,
                    date_commissioned: NODE_DATA.date_commissioned,
                    last_interview: NODE_DATA.last_interview,
                    interview_version: NODE_DATA.interview_version,
                    available: true,
                    disabled: false,
                    is_bridge: false,
                    attributes: NODE_DATA.attributes,
                    attribute_subscriptions: [],
                },
            },
        });
    });
});
