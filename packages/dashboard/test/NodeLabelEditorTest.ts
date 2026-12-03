/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { MatterNode } from "@matter-server/ws-client";
import { NodeLabelEditor, type NodeLabelEditorClient } from "../src/util/node-label-editor.js";
import { BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID } from "../src/util/node-label.js";

function nodeOf(id: number, attributes: Record<string, unknown>, available = true): MatterNode {
    return new MatterNode({
        node_id: id,
        date_commissioned: "",
        last_interview: "",
        interview_version: 1,
        available,
        is_bridge: true,
        attributes,
        attribute_subscriptions: [],
    });
}

class FakeClient implements NodeLabelEditorClient {
    nodes: Record<string, MatterNode> = {};
    writes = new Array<{ path: string; value: unknown }>();
    reads = new Array<{ path: string; fabricFiltered: boolean | undefined }>();
    /** Values the device reports on a read; undefined makes the read fail. */
    device: Record<string, unknown> | undefined = {};
    writeStatus = 0;
    /** While set, each write waits until its entry in {@link held} is called. */
    holdWrites = false;
    held = new Array<() => void>();

    async writeAttribute(_nodeId: number | bigint, path: string, value: unknown) {
        this.writes.push({ path, value });
        if (this.holdWrites) await new Promise<void>(resolve => this.held.push(resolve));
        if (this.device !== undefined && this.writeStatus === 0) this.device[path] = value;
        return [{ Status: this.writeStatus }];
    }

    async readAttribute(_nodeId: number | bigint, path: string, _timeout?: number, fabricFiltered?: boolean) {
        this.reads.push({ path, fabricFiltered });
        if (this.device === undefined) throw new Error("read failed");
        return path in this.device ? { [path]: this.device[path] } : {};
    }
}

const PATH = "4/57/5";
const LIST = { "4/57/65531": [3, 5] };

function setup(attributes: Record<string, unknown> = { [PATH]: "Door", ...LIST }) {
    const client = new FakeClient();
    const node = nodeOf(1, attributes);
    client.nodes["1"] = node;
    let changes = 0;
    const editor = new NodeLabelEditor(BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID, () => changes++);
    editor.show(node, 4);
    return { client, node, editor, changes: () => changes };
}

/** Lets a save reach its held write. */
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

describe("NodeLabelEditor", () => {
    it("shows the cached label until the user types", () => {
        const { node, editor } = setup();
        expect(editor.view(node, 4)).to.include({ value: "Door", canSave: false, canCancel: false });
        editor.input("Gate");
        expect(editor.view(node, 4)).to.include({ value: "Gate", canSave: true, canCancel: true });
    });

    it("shows an empty draft as empty, not as the cached label", () => {
        const { node, editor } = setup();
        editor.input("");
        expect(editor.view(node, 4)?.value).to.equal("");
    });

    it("keeps the draft when a report replaces the node object", () => {
        const { editor } = setup();
        editor.input("Gate");
        const reported = nodeOf(1, { [PATH]: "Door 2", ...LIST });
        editor.show(reported, 4);
        expect(editor.view(reported, 4)?.value).to.equal("Gate");
    });

    it("drops the draft on another endpoint or node", () => {
        const { node, editor } = setup({ [PATH]: "Door", "5/57/5": "Window", ...LIST });
        editor.input("Gate");
        editor.show(node, 5);
        expect(editor.view(node, 5)?.value).to.equal("Window");

        editor.input("Gate");
        const other = nodeOf(2, { [PATH]: "Other" });
        editor.show(other, 4);
        expect(editor.view(other, 4)?.value).to.equal("Other");
    });

    it("drops the draft on cancel", () => {
        const { node, editor, changes } = setup();
        editor.input("Gate");
        const before = changes();
        editor.cancel();
        expect(editor.view(node, 4)?.value).to.equal("Door");
        expect(changes()).to.equal(before + 1);
    });

    it("is hidden only when the AttributeList lacks NodeLabel", () => {
        const { editor } = setup();
        expect(editor.view(nodeOf(1, { "4/57/65531": [3] }), 4)).to.equal(undefined);
        expect(editor.view(nodeOf(1, {}), 4)?.value).to.equal("");
    });

    it("cannot save a label that is too long, or while the node is offline", () => {
        const { node, editor } = setup();
        editor.input("Küchenlicht Erdgeschoss West Süd");
        expect(editor.view(node, 4)).to.include({ canSave: false });
        expect(editor.view(node, 4)?.lengthError).to.match(/34 bytes/);

        editor.input("Gate");
        const offline = nodeOf(1, { [PATH]: "Door", ...LIST }, false);
        expect(editor.view(offline, 4)).to.include({ editable: false, canSave: false });
    });

    it("writes the trimmed draft to the endpoint's path, reads it back fabric-filtered and drops the draft", async () => {
        const { client, node, editor } = setup();
        editor.input("  Gate ");
        const result = await editor.save(client, node, 4);
        expect(result).to.deep.equal({ kind: "saved", label: "Gate" });
        expect(client.writes).to.deep.equal([{ path: PATH, value: "Gate" }]);
        expect(client.reads).to.deep.equal([{ path: PATH, fabricFiltered: true }]);
        expect(node.attributes[PATH]).to.equal("Gate");
        expect(editor.view(node, 4)).to.include({ value: "Gate", busy: false, canCancel: false });
    });

    it("keeps the written text when the read-back fails", async () => {
        const { client, node, editor } = setup();
        client.device = undefined;
        editor.input(" Gate ");
        expect(await editor.save(client, node, 4)).to.deep.equal({ kind: "saved", label: "Gate" });
        expect(node.attributes[PATH]).to.equal("Door");
        expect(editor.view(node, 4)).to.include({ value: "Gate", busy: false });
    });

    it("keeps the written text when the read-back does not report the label", async () => {
        const { client, node, editor } = setup();
        client.readAttribute = async () => ({});
        editor.input("Gate");
        await editor.save(client, node, 4);
        expect(editor.view(node, 4)?.value).to.equal("Gate");
    });

    it("keeps the draft and reports a write the device rejects", async () => {
        const { client, node, editor } = setup();
        client.writeStatus = 135;
        editor.input("Gate");
        const result = await editor.save(client, node, 4);
        expect(result?.kind).to.equal("failed");
        expect(client.reads).to.deep.equal([]);
        expect(editor.view(node, 4)).to.include({ value: "Gate", busy: false, canSave: true });
    });

    it("is busy during a save and ignores a second save", async () => {
        const { client, node, editor } = setup();
        editor.input("Gate");
        client.holdWrites = true;
        const first = editor.save(client, node, 4);
        await tick();
        expect(editor.view(node, 4)).to.include({ busy: true, editable: false, canSave: false, canCancel: false });
        expect(await editor.save(client, node, 4)).to.equal(undefined);
        editor.cancel();
        expect(editor.view(node, 4)?.value).to.equal("Gate");
        client.held[0]();
        expect((await first)?.kind).to.equal("saved");
        expect(client.writes.length).to.equal(1);
    });

    it("saves nothing without a draft or while the node is offline", async () => {
        const { client, node, editor } = setup();
        expect(await editor.save(client, node, 4)).to.equal(undefined);
        editor.input("Gate");
        expect(await editor.save(client, nodeOf(1, { [PATH]: "Door", ...LIST }, false), 4)).to.equal(undefined);
        expect(client.writes).to.deep.equal([]);
    });

    it("does not write a draft to an endpoint it was not typed for", async () => {
        const { client, node, editor } = setup({ [PATH]: "Door", "5/57/5": "Window", ...LIST });
        editor.input("Gate");
        expect(await editor.save(client, node, 5)).to.equal(undefined);
        expect(client.writes).to.deep.equal([]);
    });

    it("forgets a save when another endpoint is shown before it finishes", async () => {
        const { client, node, editor } = setup({ [PATH]: "Door", "5/57/5": "Window", ...LIST });
        editor.input("Gate");
        client.holdWrites = true;
        const pending = editor.save(client, node, 4);
        await tick();
        editor.show(node, 5);
        editor.input("Pane");
        client.held[0]();
        expect(await pending).to.equal(undefined);
        expect(editor.view(node, 5)).to.include({ value: "Pane", busy: false });
    });

    it("forgets a save across a switch away and back, so a newer save keeps its busy state", async () => {
        const { client, node, editor } = setup({ [PATH]: "Door", "5/57/5": "Window", ...LIST });
        editor.input("Gate");
        client.holdWrites = true;
        const older = editor.save(client, node, 4);
        await tick();
        editor.show(node, 5);
        editor.show(node, 4);
        editor.input("Gate 2");
        const newer = editor.save(client, node, 4);
        await tick();
        client.held[0]();
        expect(await older).to.equal(undefined);
        expect(editor.view(node, 4)?.busy).to.equal(true);
        client.held[1]();
        expect((await newer)?.kind).to.equal("saved");
    });

    it("only logs the failure of a forgotten save", async () => {
        const { client, node, editor } = setup();
        client.writeStatus = 135;
        editor.input("Gate");
        client.holdWrites = true;
        const pending = editor.save(client, node, 4);
        await tick();
        editor.show(node, 5);
        client.held[0]();
        expect(await pending).to.equal(undefined);
    });
});
