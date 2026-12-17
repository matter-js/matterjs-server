/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { MatterNode } from "@matter-server/ws-client";

/** The node fields {@link nodeMatchesSearch} searches. */
export type SearchableNode = Pick<MatterNode, "node_id" | "nodeLabel" | "vendorName" | "productName" | "serialNumber">;

/** URL query parameter that holds the node list search, so a filtered list can be bookmarked. */
const NODE_SEARCH_URL_PARAM = "q";

/** The node list search stored in `href`, or `""`. */
export function nodeSearchFromUrl(href: string): string {
    return new URL(href).searchParams.get(NODE_SEARCH_URL_PARAM) ?? "";
}

/** `href` with `query` stored as the node list search; a blank query removes it. Other parameters and the hash stay. */
export function urlWithNodeSearch(href: string, query: string): string {
    const url = new URL(href);
    if (query.trim() === "") {
        url.searchParams.delete(NODE_SEARCH_URL_PARAM);
    } else {
        url.searchParams.set(NODE_SEARCH_URL_PARAM, query);
    }
    return url.toString();
}

/** The count above the node list: `42 nodes`, or `3 of 42 nodes` while a search is entered. */
export function nodeCountText(shown: number, total: number, query: string): string {
    const noun = total === 1 ? "node" : "nodes";
    return query.trim() === "" ? `${total} ${noun}` : `${shown} of ${total} ${noun}`;
}

/**
 * Whether a node matches a search query of the node list.
 *
 * The query is split at whitespace and every word must occur, ignoring case, in one of: the node ID in decimal or
 * hex (also as `0x` with leading zeros, like `0x001F`, or as the address shown in the list, like `@1:1f`), the
 * headline `Node 31` as shown in the list, the node label, the vendor name, the product name or the serial number.
 * The fabric index of an address is ignored, so `@2:1f` also matches node `0x1f`. An empty query matches every node.
 */
export function nodeMatchesSearch(node: SearchableNode, query: string): boolean {
    const hexId = node.node_id.toString(16);
    const texts = [
        `node ${node.node_id}`,
        hexId,
        node.nodeLabel,
        node.vendorName,
        node.productName,
        node.serialNumber,
    ].map(text => text.toLowerCase());

    return query
        .toLowerCase()
        .split(/\s+/)
        .every(word => texts.some(text => text.includes(word)) || matchesHexId(hexId, word));
}

/**
 * Whether `word` is a hex node ID written as `0x001f` or as an address `@1:1f`, `1:1f` or `:1f`, whose significant
 * digits occur in `hexId`. A bare `0x` or `@1:` matches, so the list does not empty while an ID is typed.
 */
function matchesHexId(hexId: string, word: string): boolean {
    const match = /^0x0*([0-9a-f]*)$/.exec(word) ?? /^@?(?:\d+|\?)?:([0-9a-f]*)$/.exec(word);
    return match !== null && hexId.includes(match[1]);
}
