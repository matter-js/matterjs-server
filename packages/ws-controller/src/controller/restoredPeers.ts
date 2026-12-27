/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { type ClientNode, Logger, NetworkClient, type ServerNode } from "@matter/main";

const logger = Logger.get("RestoredPeers");

export interface PeerSettingsRepairMarker {
    hasRepairedPeerSettings(scope: string): boolean;

    markPeerSettingsRepaired(scope: string): Promise<void>;
}

/**
 * Repair the stored connection settings of peers commissioned before the controller handed peer startup to
 * matter.js. Those versions connected each peer by hand and persisted `isDisabled: true` to keep matter.js out
 * of it, so a peer left as stored is skipped by the controller's own start-up connect without any log entry.
 *
 * Checks every commissioned peer on every start, because a marked scope can still hold such a peer: one that
 * failed to load is not among the commissioned peers, so the pass that set the marker did not see it. The marker
 * only records that a pass completed. This enables every disabled peer, so nothing else may use `isDisabled` to
 * keep a peer disabled. `autoSubscribe` is not part of the repair, {@link applyAutoSubscribe} owns it.
 *
 * Call before the controller node goes online, so the corrected settings are what matter.js acts on.
 *
 * @returns the number of peers whose settings were rewritten
 */
export async function repairRestoredPeers(
    node: ServerNode,
    scope: string,
    marker: PeerSettingsRepairMarker,
): Promise<number> {
    const repaired = new Array<string>();
    let failed = 0;
    for (const peer of node.peers.commissioned) {
        try {
            if (await repairRestoredPeer(peer)) {
                repaired.push(`${peer}`);
            }
        } catch (error) {
            failed++;
            logger.warn(`Could not repair the stored connection settings of ${peer}:`, error);
        }
    }

    const repairedBefore = marker.hasRepairedPeerSettings(scope);
    if (repaired.length > 0) {
        logger.notice(
            `Repaired the stored connection settings of ${repaired.length} peer(s) from an earlier version${
                repairedBefore ? " (an earlier start already ran this repair)" : ""
            }: ${repaired.join(", ")}`,
        );
    }
    if (failed > 0) {
        logger.warn(`${failed} peer(s) still need repairing; the next start tries again`);
        return repaired.length;
    }

    if (!repairedBefore) {
        await marker.markPeerSettingsRepaired(scope);
    }
    return repaired.length;
}

async function repairRestoredPeer(peer: ClientNode): Promise<boolean> {
    const network = peer.maybeStateOf(NetworkClient);
    if (network === undefined) {
        return false;
    }

    const patch: { isDisabled?: boolean; defaultSubscription?: undefined } = {};
    if (network.isDisabled) {
        patch.isDisabled = false;
    }
    if (network.defaultSubscription !== undefined) {
        patch.defaultSubscription = undefined;
    }

    if (Object.keys(patch).length === 0) {
        return false;
    }
    await peer.set({ network: patch });
    return true;
}

/**
 * Bring every stored peer's `autoSubscribe` in line with the controller setting. Runs on every start, after
 * {@link repairRestoredPeers}, so the setting is what matter.js acts on when the controller goes online.
 *
 * A peer that cannot be switched off fails the call, because it would subscribe against the setting. One that
 * cannot be switched back on only stays unsubscribed, so it is logged and skipped.
 *
 * @returns the number of peers whose setting was rewritten
 */
export async function applyAutoSubscribe(node: ServerNode, autoSubscribe: boolean): Promise<number> {
    let changed = 0;
    for (const peer of node.peers.commissioned) {
        const network = peer.maybeStateOf(NetworkClient);
        if (network === undefined || network.autoSubscribe === autoSubscribe) {
            continue;
        }
        try {
            await peer.set({ network: { autoSubscribe } });
        } catch (error) {
            if (!autoSubscribe) {
                throw error;
            }
            logger.warn(`Could not enable auto subscription for ${peer}; the next start tries again:`, error);
            continue;
        }
        changed++;
    }
    if (changed > 0) {
        logger.info(`${autoSubscribe ? "Enabled" : "Disabled"} auto subscription for ${changed} stored peer(s)`);
    }
    return changed;
}
