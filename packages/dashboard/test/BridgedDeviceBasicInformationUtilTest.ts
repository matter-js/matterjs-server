/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { bridgedDeviceInfo, keepActive, parseKeepActiveForm } from "../src/util/bridged-device-basic-information.js";

function details(attributes: Record<number, unknown>): Record<string, string> {
    const cached = Object.fromEntries(Object.entries(attributes).map(([id, value]) => [`4/57/${id}`, value]));
    return Object.fromEntries(bridgedDeviceInfo(cached, 4).details.map(({ label, value }) => [label, value]));
}

describe("bridged device basic information util", () => {
    it("reports unsupported when the endpoint does not have the cluster", () => {
        const info = bridgedDeviceInfo({ "3/57/17": true, "4/6/0": true }, 4);
        expect(info).to.deep.equal({
            supported: false,
            reachable: undefined,
            details: [],
            supportsKeepActive: false,
        });
    });

    it("keeps an unreachable device apart from one that does not report it", () => {
        expect(bridgedDeviceInfo({ "4/57/17": false }, 4).reachable).to.equal(false);
        expect(bridgedDeviceInfo({ "4/57/17": null }, 4).reachable).to.equal(undefined);
    });

    it("decodes the product information in display order", () => {
        expect(
            Object.entries(
                details({
                    1: "Acme",
                    2: 0x1234,
                    3: "Bulb",
                    4: 0x8001,
                    7: 2,
                    8: "rev B",
                    9: 12,
                    10: "1.2.0",
                    15: "SN-1",
                    18: "uid-1",
                    24: 3,
                }),
            ),
        ).to.deep.equal([
            ["Vendor", "Acme (0x1234)"],
            ["Product", "Bulb (0x8001)"],
            ["Serial number", "SN-1"],
            ["Unique ID", "uid-1"],
            ["Hardware version", "rev B (2)"],
            ["Software version", "1.2.0 (12)"],
            ["Configuration version", "3"],
        ]);
    });

    it("shows the reported half of a name/id or version pair, and leaves blank strings out", () => {
        expect(details({ 1: " ", 2: 0x1234, 3: "Bulb", 9: 0, 15: "" })).to.deep.equal({
            Vendor: "0x1234",
            Product: "Bulb",
            "Software version": "0",
        });
    });

    it("formats the manufacturing date and keeps its vendor-specific suffix", () => {
        expect(details({ 11: "20240531" })).to.deep.equal({ Manufactured: "2024-05-31" });
        expect(details({ 11: "20240531AB12" })).to.deep.equal({ Manufactured: "2024-05-31 (AB12)" });
        expect(details({ 11: "May 2024" })).to.deep.equal({ Manufactured: "May 2024" });
    });

    it("names finish and color, also without a primary color or with unknown values", () => {
        expect(details({ 20: { "0": 1, "1": 0 } })).to.deep.equal({ Appearance: "Matte, Black" });
        expect(details({ 20: { "0": 2, "1": null } })).to.deep.equal({ Appearance: "Satin" });
        expect(details({ 20: { "0": 9, "1": 99 } })).to.deep.equal({ Appearance: "Unknown (9), Unknown (99)" });
    });

    it("links only http(s) product URLs", () => {
        const href = (url: string) => bridgedDeviceInfo({ "4/57/13": url }, 4).details[0]?.href;
        expect(href("https://example.com/bulb")).to.equal("https://example.com/bulb");
        expect(href("javascript:alert(1)")).to.equal(undefined);
        expect(href("example.com/bulb")).to.equal(undefined);
    });

    it("offers KeepActive only with the BridgedIcdSupport feature (bit 20)", () => {
        expect(bridgedDeviceInfo({ "4/57/65532": 1 << 20 }, 4).supportsKeepActive).to.equal(true);
        expect(bridgedDeviceInfo({ "4/57/65532": 0 }, 4).supportsKeepActive).to.equal(false);
    });

    it("converts the KeepActive form to milliseconds", () => {
        expect(parseKeepActiveForm({ stayActive: "30", timeout: "3600" })).to.deep.equal({
            params: { stayActiveDuration: 30_000, timeoutMs: 3_600_000 },
        });
    });

    it("rejects KeepActive values outside the allowed ranges", () => {
        for (const stayActive of ["", "0", "1.5", "4294968"]) {
            expect(parseKeepActiveForm({ stayActive, timeout: "60" })).to.have.property("error");
        }
        for (const timeout of ["", "29", "3601"]) {
            expect(parseKeepActiveForm({ stayActive: "30", timeout })).to.have.property("error");
        }
    });

    it("sends KeepActive to the bridged device's endpoint", async () => {
        const calls = new Array<unknown[]>();
        const client = {
            deviceCommand: async (...args: unknown[]) => {
                calls.push(args);
            },
        } as unknown as Parameters<typeof keepActive>[0];
        await keepActive(client, 7, 4, { stayActiveDuration: 30_000, timeoutMs: 60_000 });
        expect(calls).to.deep.equal([[7, 4, 57, "KeepActive", { stayActiveDuration: 30_000, timeoutMs: 60_000 }]]);
    });
});
