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

/**
 * Names one label of the list. LabelStruct has no id, so a label is named by its content and, when the list holds equal
 * labels, by which of them it is (`occurrence`, counted from 0 in list order).
 */
export interface UserLabelRef {
    item: LabelListItem;
    occurrence: number;
}

/** One change to the UserLabel list. */
export type UserLabelEdit =
    | { kind: "add"; item: LabelListItem }
    | { kind: "replace"; target: UserLabelRef; item: LabelListItem }
    | { kind: "remove"; target: UserLabelRef };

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

function sameUserLabelItem(a: LabelListItem, b: LabelListItem): boolean {
    return a.label === b.label && a.value === b.value;
}

/** The reference to the label at `index` of `items`, the decoded labels in list order without the raw entries. */
export function userLabelRefAt(items: LabelListItem[], index: number): UserLabelRef {
    const item = items[index];
    const occurrence = items.slice(0, index).filter(other => sameUserLabelItem(other, item)).length;
    return { item, occurrence };
}

/** The index of the label `ref` names, or -1 when `items` no longer holds it. `undefined` items never match. */
export function userLabelIndexOf(items: ReadonlyArray<LabelListItem | undefined>, ref: UserLabelRef): number {
    let seen = 0;
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item === undefined || !sameUserLabelItem(item, ref.item)) continue;
        if (seen === ref.occurrence) return i;
        seen++;
    }
    return -1;
}

/**
 * Applies `edit` to `entries`. Every other entry, raw ones included, keeps its order.
 *
 * @throws Error when the entry to replace or remove is no longer in `entries`
 */
export function applyUserLabelEdit(entries: LabelListEntry[], edit: UserLabelEdit): LabelListEntry[] {
    if (edit.kind === "add") return [...entries, { kind: "label", item: edit.item }];
    const index = userLabelIndexOf(
        entries.map(entry => (entry.kind === "label" ? entry.item : undefined)),
        edit.target,
    );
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
