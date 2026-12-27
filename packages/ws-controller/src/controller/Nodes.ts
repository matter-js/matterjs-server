/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { type ClientNode, NodeConnectionState, type NodeId } from "@matter/main";
import type { EndpointNumber } from "@matter/main/types";
import { ServerError } from "../types/WebSocketMessageTypes.js";
import { AttributeDataCache } from "./AttributeDataCache.js";

/**
 * Manages node storage and tracks per-node availability.
 *
 * This class handles:
 * - Storage of ClientNode instances
 * - Node retrieval and existence checking
 * - Attribute data caching
 * - Connection state tracking for availability
 */
export class Nodes {
    #nodes = new Map<NodeId, ClientNode>();
    #attributeCache = new AttributeDataCache();
    /** Cached so serialization and event paths always agree on availability. */
    #lastAvailability = new Map<NodeId, boolean>();
    /**
     * Buffered endpoint_added events. python-matter-server wire contract requires
     * node_updated (carrying the new endpoint) to arrive before endpoint_added,
     * so HA can resolve node.endpoints[endpoint_id] in its callback.
     */
    #pendingEndpointAdds = new Map<NodeId, EndpointNumber[]>();
    /** Restored nodes that had no report yet when registered. */
    #awaitingFirstReport = new Set<NodeId>();

    get attributeCache(): AttributeDataCache {
        return this.#attributeCache;
    }

    getIds(): NodeId[] {
        return Array.from(this.#nodes.keys());
    }

    /** @throws ServerError if node not found */
    get(nodeId: NodeId): ClientNode {
        const node = this.#nodes.get(nodeId);
        if (node === undefined) {
            throw ServerError.nodeNotExists(nodeId);
        }
        return node;
    }

    has(nodeId: NodeId): boolean {
        return this.#nodes.has(nodeId);
    }

    set(nodeId: NodeId, node: ClientNode): void {
        this.#nodes.set(nodeId, node);
    }

    delete(nodeId: NodeId): void {
        this.#nodes.delete(nodeId);
        this.#attributeCache.delete(nodeId);
        this.#lastAvailability.delete(nodeId);
        this.#pendingEndpointAdds.delete(nodeId);
        this.#awaitingFirstReport.delete(nodeId);
    }

    awaitFirstReport(nodeId: NodeId): void {
        this.#awaitingFirstReport.add(nodeId);
    }

    isAwaitingFirstReport(nodeId: NodeId): boolean {
        return this.#awaitingFirstReport.has(nodeId);
    }

    /** Ends the wait, returning whether the node was waiting. */
    firstReportApplied(nodeId: NodeId): boolean {
        return this.#awaitingFirstReport.delete(nodeId);
    }

    queueEndpointAdded(nodeId: NodeId, endpointId: EndpointNumber): void {
        let queue = this.#pendingEndpointAdds.get(nodeId);
        if (queue === undefined) {
            queue = [];
            this.#pendingEndpointAdds.set(nodeId, queue);
        }
        queue.push(endpointId);
    }

    /**
     * Returns the queued additions in insertion order, keeping only endpoints the cached snapshot
     * carries: an endpoint removed again before the rebuild is not in it, so announcing it would point
     * a client at an endpoint its node model does not have.
     */
    drainPendingEndpointAdds(nodeId: NodeId): EndpointNumber[] {
        const queue = this.#pendingEndpointAdds.get(nodeId);
        if (queue === undefined || queue.length === 0) {
            return [];
        }
        this.#pendingEndpointAdds.delete(nodeId);
        return queue.filter(endpointId => this.#attributeCache.hasEndpoint(nodeId, endpointId));
    }

    seedState(nodeId: NodeId, initialState: NodeConnectionState): void {
        this.#lastAvailability.set(nodeId, this.isNodeAvailable(initialState));
    }

    processStateChange(
        nodeId: NodeId,
        newState: NodeConnectionState,
    ): { availabilityChanged: true; available: boolean } | { availabilityChanged: false } {
        const wasAvailable = this.isAvailable(nodeId);
        this.#lastAvailability.set(nodeId, this.isNodeAvailable(newState));
        const available = this.isAvailable(nodeId);

        if (wasAvailable !== available) {
            return { availabilityChanged: true, available };
        }
        return { availabilityChanged: false };
    }

    /**
     * Reconnecting counts as available: the new connection-state engine only reports
     * WaitingForDeviceDiscovery once a peer is known unreachable — the MRP budget was exhausted with no
     * reply, or a registered ICD missed its check-in.
     */
    isNodeAvailable(currentState: NodeConnectionState): boolean {
        return currentState === NodeConnectionState.Connected || currentState === NodeConnectionState.Reconnecting;
    }

    /**
     * The cached connection-state availability, not a recomputation, so serialization and the event path
     * agree. False while the node waits for its first report.
     */
    isAvailable(nodeId: NodeId): boolean {
        return (this.#lastAvailability.get(nodeId) ?? false) && !this.#awaitingFirstReport.has(nodeId);
    }
}
