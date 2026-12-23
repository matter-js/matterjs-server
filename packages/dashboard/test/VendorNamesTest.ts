/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ConnectionClosedError } from "@matter-server/ws-client";
import { loadVendorNames, resetVendorNames, vendorName, vendorNamesVersion } from "../src/util/vendor-names.js";

function source(result: Record<string, string> | Error) {
    const calls = new Array<number[] | undefined>();
    return {
        calls,
        async getVendorNames(filterVendors?: number[]) {
            calls.push(filterVendors);
            if (result instanceof Error) throw result;
            return result;
        },
    };
}

describe("vendor names cache", () => {
    beforeEach(() => resetVendorNames());

    it("fetches unknown ids once and caches names", async () => {
        const src = source({ "4937": "Apple Home" });
        expect(await loadVendorNames(src, [0x1349, 0x1349])).to.equal(true);
        expect(vendorName(0x1349)).to.equal("Apple Home");
        expect(vendorNamesVersion()).to.equal(1);
        expect(await loadVendorNames(src, [0x1349])).to.equal(false);
        expect(src.calls).to.deep.equal([[0x1349]]);
    });

    it("does not ask again for ids the server has no name for", async () => {
        const src = source({});
        expect(await loadVendorNames(src, [0xfff1])).to.equal(false);
        expect(vendorName(0xfff1)).to.equal(undefined);
        await loadVendorNames(src, [0xfff1]);
        expect(src.calls.length).to.equal(1);
    });

    it("shares an in-flight request and reports its names to every caller", async () => {
        const src = source({ "4937": "Apple Home" });
        const first = loadVendorNames(src, [0x1349]);
        const second = loadVendorNames(src, [0x1349]);
        expect(await second).to.equal(true);
        expect(vendorName(0x1349)).to.equal("Apple Home");
        expect(await first).to.equal(true);
        expect(src.calls.length).to.equal(1);
    });

    it("requests only the ids not already in flight", async () => {
        const src = source({ "4937": "Apple Home", "4476": "IKEA of Sweden" });
        const first = loadVendorNames(src, [0x1349]);
        expect(await loadVendorNames(src, [0x1349, 0x117c])).to.equal(true);
        await first;
        expect(src.calls).to.deep.equal([[0x1349], [0x117c]]);
    });

    it("asks again after the connection was lost during a lookup", async () => {
        expect(await loadVendorNames(source(new ConnectionClosedError("lost")), [0x1349])).to.equal(false);
        expect(await loadVendorNames(source({ "4937": "Apple Home" }), [0x1349])).to.equal(true);
        expect(vendorName(0x1349)).to.equal("Apple Home");
    });

    it("never rejects and stops asking when the server fails", async () => {
        const src = source(new Error("offline"));
        expect(await loadVendorNames(src, [0x1349])).to.equal(false);
        expect(vendorName(0x1349)).to.equal(undefined);
        await loadVendorNames(src, [0x1349]);
        expect(src.calls.length).to.equal(1);
    });
});
