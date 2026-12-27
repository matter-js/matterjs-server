/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { createNodeDump, type MatterNodeData } from "@matter-server/ws-client";
import { nodeExportFile, nodeExportFileName } from "../src/util/node-export.js";

const NODE: MatterNodeData = {
    node_id: 255,
    date_commissioned: "2026-01-01T00:00:00",
    last_interview: "2026-01-02T00:00:00",
    interview_version: 6,
    available: true,
    is_bridge: false,
    attributes: { "0/40/3": "Light" },
    attribute_subscriptions: [],
};

describe("nodeExportFileName", () => {
    it("names the file after the node id in hex", () => {
        expect(nodeExportFileName(255)).to.equal("matter_ff.json");
    });

    it("writes a 64-bit node id in full", () => {
        expect(nodeExportFileName(0xffff_fffe_0000_0001n)).to.equal("matter_fffffffe00000001.json");
    });
});

describe("nodeExportFile", () => {
    it("holds the node dump as a JSON file named after the node", async () => {
        const file = nodeExportFile(NODE);

        expect(file.name).to.equal("matter_ff.json");
        expect(file.type).to.equal("application/json");
        expect(await file.text()).to.equal(createNodeDump(NODE));
    });
});
