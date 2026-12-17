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
 * hex (also as `0x` with leading zeros, like `0x001F`), the headline `Node 31` as shown in the list, the node label,
 * the vendor name, the product name or the serial number. A word with `@` or `:` is searched in the address as shown
 * in the list (`@1:1f`) instead, so `1` does not match every node through the fabric index. An empty query matches
 * every node.
 */
export function nodeMatchesSearch(node: SearchableNode, query: string, address: string): boolean {
    const hexId = node.node_id.toString(16);
    const texts = [
        `node ${node.node_id}`,
        hexId,
        node.nodeLabel,
        node.vendorName,
        node.productName,
        node.serialNumber,
    ].map(text => text.toLowerCase());
    const lowerAddress = address.toLowerCase();

    return query
        .toLowerCase()
        .split(/\s+/)
        .every(word =>
            /[@:]/.test(word)
                ? lowerAddress.includes(word)
                : texts.some(text => text.includes(word)) || matchesHexId(hexId, word),
        );
}

/** Whether `word` is a `0x` hex number whose significant digits (`0x001f` → `1f`) occur in `hexId`; a bare `0x` matches. */
function matchesHexId(hexId: string, word: string): boolean {
    const match = /^0x0*([0-9a-f]*)$/.exec(word);
    return match !== null && hexId.includes(match[1]);
}
