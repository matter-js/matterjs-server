/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Matter } from "@matter/main/model";
import "../src/register.js";

describe("Apple Energy Efficiency clusters", () => {
    it("registers the server cluster attributes with the types a W200 reports", () => {
        const cluster = Matter.clusters.find(model => model.id === 0x1349fc05);
        expect(cluster, "cluster 0x1349fc05 is registered").to.exist;

        expect(
            [...(cluster?.attributes ?? [])]
                .filter(attribute => !attribute.isGlobal)
                .map(attribute => [attribute.id, attribute.base?.name, attribute.nullable, attribute.writable]),
        ).to.deep.equal([
            [0x0000, "bool", false, true],
            [0x0001, "uint8", false, false],
            [0x0002, "uint8", false, false],
            [0x0003, "uint8", false, false],
            [0x0004, "bool", false, false],
            [0x0005, "uint8", true, false],
            [0x0006, "bool", false, false],
            [0x0007, "uint8", false, false],
            [0x0008, "uint8", true, false],
            [0x0009, "uint8", true, false],
            [0x1000, "uint16", false, false],
            [0x1001, "uint16", false, false],
            [0x1002, "bool", false, false],
            [0x1003, "uint16", false, false],
            [0x1004, "uint16", false, false],
        ]);
    });

    it("registers the client cluster without attributes of its own", () => {
        const cluster = Matter.clusters.find(model => model.id === 0x1349fc06);
        expect(cluster, "cluster 0x1349fc06 is registered").to.exist;
        expect([...(cluster?.attributes ?? [])].filter(attribute => !attribute.isGlobal)).to.be.empty;
    });
});
