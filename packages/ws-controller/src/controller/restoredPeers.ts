/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ClientNode, Logger, NetworkClient, ServerNode } from "@matter/main";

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
 * Runs once per storage scope: `isDisabled` also stores that a user disabled the node, which later starts must
 * keep. A pass in which a peer could not be repaired is repeated on the next start, for all peers. A peer that
 * fails to load during that one pass stays disabled. Once it loads, {@link logDisabledPeers} reports it and the
 * user can enable it. `autoSubscribe` is not part of the repair, {@link applyAutoSubscribe} owns it.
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
    if (marker.hasRepairedPeerSettings(scope)) {
        return 0;
    }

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

    if (repaired.length > 0) {
        logger.notice(
            `Repaired the stored connection settings of ${repaired.length} peer(s) from an earlier version: ${repaired.join(", ")}`,
        );
    }
    if (failed > 0) {
        logger.warn(`${failed} peer(s) still need repairing; the next start tries again`);
        return repaired.length;
    }

    await marker.markPeerSettingsRepaired(scope);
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

/** Log which peers are disabled, because matter.js leaves them out of the start-up connect without a log entry. */
export function logDisabledPeers(node: ServerNode) {
    const disabled = node.peers.commissioned.filter(peer => peer.maybeStateOf(NetworkClient)?.isDisabled);
    if (disabled.length > 0) {
        logger.notice(
            `${disabled.length} node(s) are disabled and will not be connected until enabled: ${disabled.join(", ")}`,
        );
    }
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
