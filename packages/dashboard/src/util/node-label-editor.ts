/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterNode } from "@matter-server/ws-client";
import { nodeIdKey } from "./access-control.js";
import { labelLengthError } from "./label-length.js";
import {
    NODE_LABEL_MAX_BYTES,
    nodeLabelPath,
    nodeLabelSupported,
    readNodeLabel,
    writeNodeLabel,
    type NodeLabelClient,
} from "./node-label.js";

/** The part of `MatterClient` that {@link NodeLabelEditor} uses. */
export interface NodeLabelEditorClient extends NodeLabelClient {
    readonly nodes: Record<string, MatterNode>;
    readAttribute(
        nodeId: number | bigint,
        attributePath: string,
        timeout?: number,
        fabricFiltered?: boolean,
    ): Promise<Record<string, unknown>>;
}

export interface NodeLabelView {
    value: string;
    lengthError?: string;
    busy: boolean;
    editable: boolean;
    canSave: boolean;
    canCancel: boolean;
}

export type NodeLabelSaveResult = { kind: "saved"; label: string } | { kind: "failed"; error: unknown };

/**
 * State of a NodeLabel field, for BasicInformation (endpoint 0) or BridgedDeviceBasicInformation (a bridged device's
 * own endpoint).
 *
 * The field shows the cached label until the user types. The typed text (the draft) is kept until it is saved or
 * cancelled, or until {@link show} gets another node or endpoint. A new node object for the same node keeps the draft,
 * because the client replaces the node object on every attribute report. After a write the label is read back into
 * the cache, so the field shows the device's value at once. When that read fails, the field keeps the written text.
 *
 * `onChange` is called after every change except the one of {@link show}, which the caller makes while it updates.
 */
export class NodeLabelEditor {
    #context?: string;
    #draft?: string;
    #operation: number | null = null;
    #operationCounter = 0;

    constructor(
        readonly clusterId: number,
        private readonly onChange: () => void,
    ) {}

    /** Sets the node and endpoint the field shows; another one drops the draft and forgets a running save. */
    show(node: MatterNode, endpoint: number) {
        const context = `${String(node.node_id)}/${endpoint}`;
        if (this.#context === context) return;
        this.#context = context;
        this.#draft = undefined;
        this.#operation = null;
    }

    /** Undefined when the cluster's AttributeList shows that it has no NodeLabel. */
    view(node: MatterNode, endpoint: number): NodeLabelView | undefined {
        if (nodeLabelSupported(node, endpoint, this.clusterId) === false) return undefined;
        const value = this.#draft ?? readNodeLabel(node, nodeLabelPath(endpoint, this.clusterId));
        const lengthError = labelLengthError(value.trim(), NODE_LABEL_MAX_BYTES);
        const busy = this.#operation !== null;
        const editable = node.available && !busy;
        const hasDraft = this.#draft !== undefined;
        return {
            value,
            lengthError,
            busy,
            editable,
            canSave: editable && hasDraft && lengthError === undefined,
            canCancel: hasDraft && !busy,
        };
    }

    input(text: string) {
        this.#draft = text;
        this.onChange();
    }

    cancel() {
        if (this.#operation !== null) return;
        this.#draft = undefined;
        this.onChange();
    }

    /**
     * Writes the draft, trimmed, and reads it back into the cache. Resolves undefined when there was nothing to save,
     * and when {@link show} switched to another node or endpoint before the write finished; a failure of such a write
     * is only logged.
     */
    async save(
        client: NodeLabelEditorClient,
        node: MatterNode,
        endpoint: number,
    ): Promise<NodeLabelSaveResult | undefined> {
        this.show(node, endpoint);
        const view = this.view(node, endpoint);
        const label = this.#draft?.trim();
        if (view === undefined || !view.canSave || label === undefined) return undefined;

        const path = nodeLabelPath(endpoint, this.clusterId);
        const operation = ++this.#operationCounter;
        this.#operation = operation;
        this.onChange();
        let result: NodeLabelSaveResult;
        let readBack = false;
        try {
            await writeNodeLabel(client, node, label, path);
            result = { kind: "saved", label };
            readBack = await readBackInto(client, node, path);
        } catch (error) {
            result = { kind: "failed", error };
        }

        if (this.#operation !== operation) {
            if (result.kind === "failed") console.error("Failed to set node label", result.error);
            return undefined;
        }
        this.#operation = null;
        if (result.kind === "saved") this.#draft = readBack ? undefined : label;
        this.onChange();
        return result;
    }
}

/**
 * Fabric-filtered like the subscription, so the server also feeds the value into its own cache. Every `MatterNode`
 * object of a node shares one attributes object, so older node objects see the value too.
 */
async function readBackInto(client: NodeLabelEditorClient, node: MatterNode, path: string): Promise<boolean> {
    try {
        const values = await client.readAttribute(node.node_id, path, undefined, true);
        const cached = client.nodes[nodeIdKey(node.node_id)];
        if (cached !== undefined) Object.assign(cached.attributes, values);
        return path in values;
    } catch (error) {
        console.error("Reading the node label back failed", error);
        return false;
    }
}
