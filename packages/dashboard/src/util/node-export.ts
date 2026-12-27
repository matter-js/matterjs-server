/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { createNodeDump, type MatterNodeData } from "@matter-server/ws-client";

/** Some browsers read a download's blob only after `click()` returns, so its object URL must outlive the click. */
const OBJECT_URL_LIFETIME_MS = 60_000;

/** `matter_<node id in hex>.json`, the hex as in the dashboard's node address (`@1:ff`). */
export function nodeExportFileName(nodeId: number | bigint): string {
    return `matter_${nodeId.toString(16)}.json`;
}

/** The file "Export node" downloads: {@link createNodeDump} as JSON, named by {@link nodeExportFileName}. */
export function nodeExportFile(node: MatterNodeData): File {
    return new File([createNodeDump(node)], nodeExportFileName(node.node_id), { type: "application/json" });
}

/** Download {@link nodeExportFile}, which the server page's "Import node" imports as a test node. */
export function downloadNodeExport(node: MatterNodeData): void {
    const file = nodeExportFile(node);
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
}
