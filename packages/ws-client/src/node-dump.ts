/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { toBigIntAwareJson } from "./json-utils.js";
import type { MatterNodeData } from "./models/node.js";

/** The value {@link createNodeDump} writes for a redacted attribute, the same as in a Home Assistant diagnostics dump. */
export const REDACTED = "**REDACTED**";

/**
 * Cluster id → attribute ids that {@link createNodeDump} redacts on every endpoint, because they identify the user's
 * location, device or network: the Home Assistant Matter diagnostics list, plus the node labels, the bridged devices'
 * serial numbers and unique IDs, the network interface addresses, the Wi-Fi BSSID, and the Thread PAN ID and mesh
 * local prefix.
 */
const REDACTED_ATTRIBUTES: ReadonlyMap<number, ReadonlySet<number>> = new Map([
    [0x0028, new Set([0x0005, 0x0006, 0x000f, 0x0012])], // Basic Information: NodeLabel, Location, SerialNumber, UniqueID
    [0x0031, new Set([0x0001, 0x0006])], // Network Commissioning: Networks, LastNetworkID
    [0x0033, new Set([0x0000])], // General Diagnostics: NetworkInterfaces
    [0x0035, new Set([0x0002, 0x0003, 0x0004, 0x0005])], // Thread Network Diagnostics: NetworkName, PanId, ExtendedPanId, MeshLocalPrefix
    [0x0036, new Set([0x0000])], // Wi-Fi Network Diagnostics: BSSID
    [0x0039, new Set([0x0005, 0x000f, 0x0012])], // Bridged Device Basic Information: NodeLabel, SerialNumber, UniqueID
    [0x0b06, new Set([0x0001, 0x0002])], // Meter Identification: PointOfDelivery, MeterSerialNumber
]);

function redactAttributes(attributes: MatterNodeData["attributes"]): MatterNodeData["attributes"] {
    const redacted: MatterNodeData["attributes"] = {};
    for (const [path, value] of Object.entries(attributes)) {
        const [, clusterId, attributeId] = path.split("/").map(Number);
        redacted[path] = REDACTED_ATTRIBUTES.get(clusterId)?.has(attributeId) ? REDACTED : value;
    }
    return redacted;
}

/**
 * A node as a diagnostics dump in the Home Assistant diagnostics shape `{ "data": { "node": ... } }`, which
 * `import_test_node` (`MatterClient.importTestNode`) imports as a test node: under a new node id, and without
 * `matter_version`. Written with {@link toBigIntAwareJson}, so int64 values and 64-bit node ids stay exact.
 *
 * The attributes that identify the user's location, device or network are written as {@link REDACTED}: all that a
 * Home Assistant diagnostics download redacts, and more. An imported dump therefore shows no node label, and the
 * network topology cannot place the node by its addresses, BSSID or Thread network.
 */
export function createNodeDump(node: MatterNodeData): string {
    const dumpNode: MatterNodeData = {
        node_id: node.node_id,
        date_commissioned: node.date_commissioned,
        last_interview: node.last_interview,
        interview_version: node.interview_version,
        available: node.available,
        disabled: node.disabled,
        is_bridge: node.is_bridge,
        attributes: redactAttributes(node.attributes),
        attribute_subscriptions: node.attribute_subscriptions,
        matter_version: node.matter_version,
        endpoint_parents: node.endpoint_parents,
    };
    return toBigIntAwareJson({ data: { node: dumpNode } }, 2);
}
