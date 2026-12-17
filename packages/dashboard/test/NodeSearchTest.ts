/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    nodeCountText,
    nodeMatchesSearch,
    nodeSearchFromUrl,
    type SearchableNode,
    urlWithNodeSearch,
} from "../src/util/node-search.js";

const LAMP: SearchableNode = {
    node_id: 31,
    nodeLabel: "Living Room Lamp",
    vendorName: "Acme",
    productName: "Smart Bulb",
    serialNumber: "SN-4711",
};
const LAMP_ADDRESS = "@1:1f";

function matches(query: string, node: SearchableNode = LAMP, address = LAMP_ADDRESS): boolean {
    return nodeMatchesSearch(node, query, address);
}

describe("nodeMatchesSearch", () => {
    it("matches every node for an empty or blank query", () => {
        expect(matches("")).to.be.true;
        expect(matches("   ")).to.be.true;
    });

    it("matches label, vendor, product and serial number without case", () => {
        expect(matches("living")).to.be.true;
        expect(matches("ACME")).to.be.true;
        expect(matches("bulb")).to.be.true;
        expect(matches("sn-4711")).to.be.true;
        expect(matches("kitchen")).to.be.false;
    });

    it("matches the node ID in decimal, in hex and with the word Node of the headline", () => {
        expect(matches("31")).to.be.true;
        expect(matches("1F", LAMP, "")).to.be.true;
        expect(matches("Node 31")).to.be.true;
        expect(matches("32")).to.be.false;
        expect(matches("node 32")).to.be.false;
    });

    it("matches the shown address only for a word with @ or :", () => {
        const node = { ...LAMP, node_id: 0x22, serialNumber: "" };
        expect(matches("@1:22", node, "@1:22")).to.be.true;
        expect(matches("1:22", node, "@1:22")).to.be.true;
        expect(matches("@1:2a", { ...node, node_id: 0x2a }, "@1:2A")).to.be.true;
        expect(matches("@2:22", node, "@1:22")).to.be.false;
        expect(matches("1", node, "@1:22")).to.be.false;
    });

    it("matches a 0x hex node ID with or without leading zeros", () => {
        expect(matches("0x1f")).to.be.true;
        expect(matches("0x001F")).to.be.true;
        expect(matches("0x20")).to.be.false;
    });

    it("keeps every node while only 0x is typed", () => {
        expect(matches("0x")).to.be.true;
    });

    it("matches a bigint node ID", () => {
        const node = { ...LAMP, node_id: 0x1234567890abcdefn };
        expect(matches("0x1234567890ABCDEF", node)).to.be.true;
    });

    it("matches a bigint node ID in decimal", () => {
        expect(matches("1311768467294899695", { ...LAMP, node_id: 0x1234567890abcdefn }, "")).to.be.true;
    });

    it("requires every word to match, each in any field", () => {
        expect(matches("living acme")).to.be.true;
        expect(matches("  lamp   bulb ")).to.be.true;
        expect(matches("living kitchen")).to.be.false;
    });
});

describe("node search URL", () => {
    it("reads the search, or an empty one", () => {
        expect(nodeSearchFromUrl("http://host:5580/?theme=dark&q=living%20lamp#nodes")).to.equal("living lamp");
        expect(nodeSearchFromUrl("http://host:5580/#nodes")).to.equal("");
    });

    it("stores the search and keeps other parameters and the hash", () => {
        expect(urlWithNodeSearch("http://host:5580/?dev=on#nodes", "lamp")).to.equal(
            "http://host:5580/?dev=on&q=lamp#nodes",
        );
        expect(urlWithNodeSearch("http://host:5580/?q=old#nodes", "new")).to.equal("http://host:5580/?q=new#nodes");
    });

    it("removes the search for a blank query", () => {
        expect(urlWithNodeSearch("http://host:5580/?dev=on&q=lamp#nodes", "  ")).to.equal(
            "http://host:5580/?dev=on#nodes",
        );
    });
});

describe("nodeCountText", () => {
    it("shows the total without a search and shown of total with one", () => {
        expect(nodeCountText(42, 42, "")).to.equal("42 nodes");
        expect(nodeCountText(1, 1, " ")).to.equal("1 node");
        expect(nodeCountText(3, 42, "lamp")).to.equal("3 of 42 nodes");
        expect(nodeCountText(0, 1, "lamp")).to.equal("0 of 1 node");
    });
});
