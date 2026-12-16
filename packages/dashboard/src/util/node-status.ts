/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { isTestNodeId, type MatterNode } from "@matter-server/ws-client";

const NODE_ENABLEMENT_MIN_SCHEMA = 16;

/** Status text for a node that is not online, or undefined for one that is. */
export function offlineStatus(node: Pick<MatterNode, "available" | "disabled">): "Disabled" | "Offline" | undefined {
    if (node.disabled) return "Disabled";
    return node.available ? undefined : "Offline";
}

export function canChangeEnablement(node: Pick<MatterNode, "node_id">, schemaVersion: number | undefined): boolean {
    return (schemaVersion ?? 0) >= NODE_ENABLEMENT_MIN_SCHEMA && !isTestNodeId(node.node_id);
}
