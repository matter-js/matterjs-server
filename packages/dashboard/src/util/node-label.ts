/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterNode } from "@matter-server/ws-client";
import { attributeArray } from "./access-control.js";
import { toNumber } from "./attribute-shapes.js";
import { labelLengthError } from "./label-length.js";
import { requireAttributeWriteSuccess } from "./matter-status.js";

// BasicInformation cluster (0x28 / 40), always on endpoint 0 per Matter specification.
export const NODE_LABEL_CLUSTER_ID = 0x28;
// BridgedDeviceBasicInformation cluster (0x39 / 57), on each bridged device's own endpoint.
export const BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID = 0x39;
export const NODE_LABEL_ATTRIBUTE_ID = 5;
export const NODE_LABEL_MAX_BYTES = 32;

const ATTRIBUTE_LIST_ATTRIBUTE_ID = 0xfffb;

export const NODE_LABEL_ATTRIBUTE_PATH = nodeLabelPath(0, NODE_LABEL_CLUSTER_ID);

/** Path of the NodeLabel attribute of BasicInformation or BridgedDeviceBasicInformation. */
export function nodeLabelPath(endpoint: number, cluster: number): string {
    return `${endpoint}/${cluster}/${NODE_LABEL_ATTRIBUTE_ID}`;
}

/** The cached NodeLabel at `path`, read the way `MatterNode.nodeLabel` reads the one of endpoint 0. */
export function readNodeLabel(node: MatterNode, path: string): string {
    const label = node.attributes[path];
    if (typeof label !== "string") return "";
    if (label.includes("\u0000\u0000")) return "";
    return label.trim();
}

/**
 * Whether the cluster's AttributeList contains NodeLabel, which is optional in BridgedDeviceBasicInformation.
 * Undefined while the AttributeList is not in the cache, because that does not prove the attribute is missing.
 */
export function nodeLabelSupported(node: MatterNode, endpoint: number, cluster: number): boolean | undefined {
    const raw = node.attributes[`${endpoint}/${cluster}/${ATTRIBUTE_LIST_ATTRIBUTE_ID}`];
    if (raw === undefined || raw === null) return undefined;
    return attributeArray(raw).map(toNumber).includes(NODE_LABEL_ATTRIBUTE_ID);
}

/** The part of `MatterClient` that {@link writeNodeLabel} uses. */
export interface NodeLabelClient {
    writeAttribute(
        nodeId: number | bigint,
        attributePath: string,
        value: unknown,
    ): Promise<Array<{ Status: number }> | null>;
}

/**
 * Write a NodeLabel attribute, by default the one of BasicInformation on endpoint 0.
 * Trims surrounding whitespace so the stored value matches what {@link readNodeLabel} reads back. Throws without
 * writing when the label is longer than {@link NODE_LABEL_MAX_BYTES} bytes.
 */
export async function writeNodeLabel(
    client: NodeLabelClient,
    node: MatterNode,
    label: string,
    path = NODE_LABEL_ATTRIBUTE_PATH,
): Promise<void> {
    const trimmed = label.trim();
    const lengthError = labelLengthError(trimmed, NODE_LABEL_MAX_BYTES);
    if (lengthError !== undefined) throw new Error(lengthError);
    requireAttributeWriteSuccess(
        await client.writeAttribute(node.node_id, path, trimmed),
        "Writing the node label failed",
    );
}
