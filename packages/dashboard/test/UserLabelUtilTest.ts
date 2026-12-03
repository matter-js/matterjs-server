/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InteractionReadArgs, InteractionReportData } from "@matter-server/ws-client";
import type { LabelListEntry } from "../src/util/label-list.js";
import {
    applyUserLabelEdit,
    userLabelRefAt,
    writeUserLabelEdit,
    type UserLabelClient,
} from "../src/util/user-label.js";

const PATH = "2/65/0";

function label(l: string, v: string): LabelListEntry {
    return { kind: "label", item: { label: l, value: v } };
}

/** Answers `read` with `deviceList` (absent when undefined) and logs every call in order. */
function fakeClient(deviceList: unknown, writeStatus = 0) {
    const steps = new Array<string>();
    const writes = new Array<unknown>();
    const client: UserLabelClient = {
        read(_args: InteractionReadArgs): Promise<InteractionReportData> {
            steps.push("read");
            return Promise.resolve({ attributes: deviceList === undefined ? {} : { [PATH]: deviceList }, events: [] });
        },
        writeAttribute(_nodeId: number | bigint, path: string, value: unknown) {
            steps.push("write");
            writes.push({ path, value });
            return Promise.resolve([{ Status: writeStatus }]);
        },
    };
    return { client, steps, writes };
}

describe("user-label util", () => {
    describe("applyUserLabelEdit", () => {
        const raw: LabelListEntry = { kind: "raw", raw: { "1": "Kitchen" } };

        it("appends an added label", () => {
            expect(
                applyUserLabelEdit([label("room", "Kitchen")], { kind: "add", item: { label: "floor", value: "2" } }),
            ).to.deep.equal([label("room", "Kitchen"), label("floor", "2")]);
        });

        it("replaces the matching label in place and keeps raw entries where they are", () => {
            const entries = [label("a", "1"), raw, label("b", "2")];
            const next = applyUserLabelEdit(entries, {
                kind: "replace",
                target: { item: { label: "b", value: "2" }, occurrence: 0 },
                item: { label: "b", value: "3" },
            });
            expect(next).to.deep.equal([label("a", "1"), raw, label("b", "3")]);
        });

        it("replaces the equal label the reference names, not the first one", () => {
            const items = [
                { label: "room", value: "Kitchen" },
                { label: "floor", value: "2" },
                { label: "room", value: "Kitchen" },
            ];
            const entries = items.map(item => label(item.label, item.value));
            const next = applyUserLabelEdit(entries, {
                kind: "replace",
                target: userLabelRefAt(items, 2),
                item: { label: "room", value: "Hall" },
            });
            expect(next).to.deep.equal([label("room", "Kitchen"), label("floor", "2"), label("room", "Hall")]);
        });

        it("counts equal labels past raw entries", () => {
            const next = applyUserLabelEdit([label("a", "1"), raw, label("a", "1"), label("b", "2")], {
                kind: "remove",
                target: { item: { label: "a", value: "1" }, occurrence: 1 },
            });
            expect(next).to.deep.equal([label("a", "1"), raw, label("b", "2")]);
        });

        it("throws when the list holds fewer equal labels than the reference counts", () => {
            expect(() =>
                applyUserLabelEdit([label("a", "1")], {
                    kind: "remove",
                    target: { item: { label: "a", value: "1" }, occurrence: 1 },
                }),
            ).to.throw("The label was changed or removed on the device");
        });

        it("throws when the label to change is no longer in the list", () => {
            expect(() =>
                applyUserLabelEdit([label("a", "1")], {
                    kind: "remove",
                    target: { item: { label: "a", value: "2" }, occurrence: 0 },
                }),
            ).to.throw("The label was changed or removed on the device");
        });
    });

    describe("writeUserLabelEdit", () => {
        it("applies the edit to the list read right before the write and keeps the other entries in order", async () => {
            const { client, steps, writes } = fakeClient([
                { "0": "room", "1": "Kitchen" },
                { "0": "added", "1": "elsewhere" },
                { "1": "no label" },
            ]);
            await writeUserLabelEdit(client, 5, 2, {
                kind: "replace",
                target: { item: { label: "room", value: "Kitchen" }, occurrence: 0 },
                item: { label: "room", value: "Hall" },
            });
            expect(steps).to.deep.equal(["read", "write"]);
            expect(writes).to.deep.equal([
                {
                    path: PATH,
                    value: [{ "0": "room", "1": "Hall" }, { "0": "added", "1": "elsewhere" }, { "1": "no label" }],
                },
            ]);
        });

        it("writes nothing when a field is longer than 16 bytes", async () => {
            const { client, steps } = fakeClient([]);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, { kind: "add", item: { label: "ä".repeat(9), value: "" } });
            } catch (err) {
                error = err;
            }
            expect(error).to.be.instanceOf(Error);
            expect(steps).to.deep.equal([]);
        });

        it("writes nothing when the device does not report the list", async () => {
            const { client, steps } = fakeClient(undefined);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, { kind: "add", item: { label: "a", value: "b" } });
            } catch (err) {
                error = err;
            }
            expect(error).to.be.instanceOf(Error).with.property("message", "The device did not report its user labels");
            expect(steps).to.deep.equal(["read"]);
        });

        it("explains a RESOURCE_EXHAUSTED answer as a full list", async () => {
            const { client } = fakeClient([], 0x89);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, { kind: "add", item: { label: "a", value: "b" } });
            } catch (err) {
                error = err;
            }
            expect(error)
                .to.be.instanceOf(Error)
                .with.property(
                    "message",
                    "Writing the user labels failed: the device has no room for more labels (ResourceExhausted, 137)",
                );
        });

        it("gives no full-list hint for a RESOURCE_EXHAUSTED answer to a replace", async () => {
            const { client } = fakeClient([{ "0": "a", "1": "b" }], 0x89);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, {
                    kind: "replace",
                    target: { item: { label: "a", value: "b" }, occurrence: 0 },
                    item: { label: "a", value: "c" },
                });
            } catch (err) {
                error = err;
            }
            expect(error)
                .to.be.instanceOf(Error)
                .with.property("message", "Writing the user labels failed: ResourceExhausted (137)");
        });

        it("names the value field when the value is too long", async () => {
            const { client } = fakeClient([]);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, { kind: "add", item: { label: "a", value: "x".repeat(17) } });
            } catch (err) {
                error = err;
            }
            expect(error)
                .to.be.instanceOf(Error)
                .with.property("message")
                .that.matches(/^The value is 17 bytes long/);
        });

        it("reports any other failure status", async () => {
            const { client } = fakeClient([], 0x87);
            let error: unknown;
            try {
                await writeUserLabelEdit(client, 5, 2, { kind: "add", item: { label: "a", value: "b" } });
            } catch (err) {
                error = err;
            }
            expect(error)
                .to.be.instanceOf(Error)
                .with.property("message", "Writing the user labels failed: ConstraintError (135)");
        });
    });
});
