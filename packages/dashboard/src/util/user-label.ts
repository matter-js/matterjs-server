/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InteractionReadArgs, InteractionReportData, MatterNode } from "@matter-server/ws-client";
import { labelLengthError } from "./label-length.js";
import {
    decodeLabelList,
    LABEL_LIST_ATTR,
    LABEL_STRUCT_LABEL_TAG,
    LABEL_STRUCT_VALUE_TAG,
    USER_LABEL_CLUSTER_ID,
    type LabelListEntry,
    type LabelListItem,
} from "./label-list.js";
import { getMatterStatusName, requireAttributeWriteSuccess } from "./matter-status.js";

/** @see MatterSpecification.v161.Core § 9.7.4.1 */
export const USER_LABEL_MAX_BYTES = 16;

const RESOURCE_EXHAUSTED = 0x89;

/** The part of `MatterClient` a UserLabel write uses. */
export interface UserLabelClient {
    read(args: InteractionReadArgs): Promise<InteractionReportData>;
    writeAttribute(
        nodeId: number | bigint,
        attributePath: string,
        value: unknown,
    ): Promise<Array<{ Status: number }> | null>;
}

/** One change to the UserLabel list. `original` names the entry to change by its content, as the list has no ids. */
export type UserLabelEdit =
    | { kind: "add"; item: LabelListItem }
    | { kind: "replace"; original: LabelListItem; item: LabelListItem }
    | { kind: "remove"; original: LabelListItem };

export function userLabelListPath(endpoint: number): string {
    return `${endpoint}/${USER_LABEL_CLUSTER_ID}/${LABEL_LIST_ATTR}`;
}

/** The cached UserLabel list of `endpoint`, or undefined when it was not read or was removed. */
export function readUserLabelEntries(node: MatterNode, endpoint: number): LabelListEntry[] | undefined {
    return decodeLabelList(node.attributes[userLabelListPath(endpoint)]);
}

/** Why `item` can't be written, or undefined when both fields fit within {@link USER_LABEL_MAX_BYTES}. */
export function userLabelItemError(item: LabelListItem): string | undefined {
    return (
        labelLengthError(item.label, USER_LABEL_MAX_BYTES) ??
        labelLengthError(item.value, USER_LABEL_MAX_BYTES, "value")
    );
}

export function sameUserLabelItem(a: LabelListItem, b: LabelListItem): boolean {
    return a.label === b.label && a.value === b.value;
}

/**
 * Applies `edit` to `entries`. Every other entry, raw ones included, keeps its order. Of two equal labels, the first one
 * is changed; the result is the same for either.
 *
 * @throws Error when the entry to replace or remove is no longer in `entries`
 */
export function applyUserLabelEdit(entries: LabelListEntry[], edit: UserLabelEdit): LabelListEntry[] {
    if (edit.kind === "add") return [...entries, { kind: "label", item: edit.item }];
    const index = entries.findIndex(entry => entry.kind === "label" && sameUserLabelItem(entry.item, edit.original));
    if (index === -1) throw new Error("The label was changed or removed on the device, check the list and try again");
    return edit.kind === "replace"
        ? entries.map((entry, i) => (i === index ? { kind: "label", item: edit.item } : entry))
        : entries.filter((_, i) => i !== index);
}

function toWireEntry(entry: LabelListEntry): unknown {
    if (entry.kind === "raw") return entry.raw;
    return { [LABEL_STRUCT_LABEL_TAG]: entry.item.label, [LABEL_STRUCT_VALUE_TAG]: entry.item.value };
}

/**
 * Reads the UserLabel list from the device, applies `edit` and writes the whole list back.
 *
 * `write_attribute` sends no data version, so a change another controller makes between the read and the write is lost.
 * Reading right before the write keeps that window short.
 *
 * @throws Error when the item is too long, the device does not report the list, the entry to change is gone, the device
 *   refuses the write or sends no result, or the request fails
 */
export async function writeUserLabelEdit(
    client: UserLabelClient,
    nodeId: number | bigint,
    endpoint: number,
    edit: UserLabelEdit,
): Promise<void> {
    if (edit.kind !== "remove") {
        const error = userLabelItemError(edit.item);
        if (error !== undefined) throw new Error(error);
    }
    const path = userLabelListPath(endpoint);
    const report = await client.read({ node_id: nodeId, attribute_paths: [path] });
    const current = decodeLabelList(report.attributes[path]);
    if (current === undefined) throw new Error("The device did not report its user labels");
    const results = await client.writeAttribute(nodeId, path, applyUserLabelEdit(current, edit).map(toWireEntry));
    // The spec only requires room for 4 entries (MatterSpecification.v161.Core § 9.9.4.1).
    if (edit.kind === "add" && results?.length === 1 && results[0].Status === RESOURCE_EXHAUSTED) {
        throw new Error(
            `Writing the user labels failed: the device has no room for more labels (${getMatterStatusName(RESOURCE_EXHAUSTED)}, ${RESOURCE_EXHAUSTED})`,
        );
    }
    requireAttributeWriteSuccess(results, "Writing the user labels failed");
}
