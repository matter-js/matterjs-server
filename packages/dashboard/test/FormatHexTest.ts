/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { formatClusterIdHex, formatClusterIdLine, formatMfrClusterParts } from "../src/util/format_hex.js";

describe("formatMfrClusterParts", () => {
    it("returns undefined for standard cluster ids", () => {
        expect(formatMfrClusterParts(0x0006)).to.equal(undefined);
        expect(formatMfrClusterParts(0xfc00)).to.equal(undefined);
    });
    it("splits a manufacturer-specific id into vendor prefix and cluster suffix", () => {
        expect(formatMfrClusterParts(323615749)).to.equal("Vendor 0x1349 · Cluster 0xFC05");
        expect(formatMfrClusterParts(0x1522fc01)).to.equal("Vendor 0x1522 · Cluster 0xFC01");
    });
});

describe("formatClusterIdLine", () => {
    it("formats a standard cluster id", () => {
        expect(formatClusterIdLine(6)).to.equal("ClusterId 6 (0x0006)");
    });
    it("appends the vendor split for manufacturer-specific ids", () => {
        expect(formatClusterIdLine(323615749)).to.equal(
            "ClusterId 323615749 (0x1349FC05) · Vendor 0x1349 · Cluster 0xFC05",
        );
    });
});

describe("formatClusterIdHex", () => {
    it("formats standard and manufacturer-specific ids", () => {
        expect(formatClusterIdHex(6)).to.equal("0x0006");
        expect(formatClusterIdHex(323615749)).to.equal("0x1349FC05 (Vendor 0x1349 · Cluster 0xFC05)");
    });
});
