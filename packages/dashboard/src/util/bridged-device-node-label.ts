/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterClient, MatterNode } from "@matter-server/ws-client";
import { labelLengthError } from "./label-length.js";
import { requireAttributeWriteSuccess } from "./matter-status.js";
import { NODE_LABEL_ATTRIBUTE_ID, NODE_LABEL_MAX_BYTES } from "./node-label.js";

// BridgedDeviceBasicInformation cluster (0x39 / 57); its NodeLabel attribute shares the same id and
// string32 type as BasicInformation's (type: "BasicInformation" in the Matter data model), but lives on
// the bridged device's own endpoint rather than being fixed to endpoint 0.
export const BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID = 0x39;

export function bridgedDeviceNodeLabelPath(endpoint: number): string {
    return `${endpoint}/${BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID}/${NODE_LABEL_ATTRIBUTE_ID}`;
}

export function readBridgedDeviceNodeLabel(node: MatterNode, endpoint: number): string {
    const label = node.attributes[bridgedDeviceNodeLabelPath(endpoint)];
    if (typeof label !== "string") return "";
    if (label.includes("\u0000\u0000")) return "";
    return label.trim();
}

/**
 * Write the BridgedDeviceBasicInformation NodeLabel attribute for a bridged device's endpoint. Trims
 * surrounding whitespace so the stored value matches {@link readBridgedDeviceNodeLabel}. Throws without
 * writing when the label is longer than {@link NODE_LABEL_MAX_BYTES} bytes.
 */
export async function writeBridgedDeviceNodeLabel(
    client: MatterClient,
    node: MatterNode,
    endpoint: number,
    label: string,
): Promise<void> {
    const trimmed = label.trim();
    const lengthError = labelLengthError(trimmed, NODE_LABEL_MAX_BYTES);
    if (lengthError !== undefined) throw new Error(lengthError);
    requireAttributeWriteSuccess(
        await client.writeAttribute(node.node_id, bridgedDeviceNodeLabelPath(endpoint), trimmed),
        "Writing the node label failed",
    );
}
