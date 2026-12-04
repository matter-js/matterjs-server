/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    AttributeElement,
    AttributeModel,
    ClusterModel,
    CommandElement,
    CommandModel,
    Matter,
    SchemaImplementationError,
} from "@matter/main/model";
import { ClusterId } from "@matter/main/types";

/**
 * A vendor-specific attribute added to a standard cluster. Conformance is
 * always optional, so it cannot be declared.
 */
export type ExtensionAttribute = Omit<AttributeElement.Properties, "conformance">;

/**
 * A vendor-specific command added to a standard cluster. Conformance is
 * always optional, so it cannot be declared. A request and its response may
 * share an ID, so the direction is required to tell them apart. A request
 * without `response` is answered with a status only.
 */
export type ExtensionCommand = Omit<CommandElement.Properties, "conformance" | "direction"> &
    Required<Pick<CommandElement.Properties, "direction">>;

/**
 * Largest ID suffix of a manufacturer-specific attribute and command, and largest ID of a command field.
 *
 * @see MatterSpecification.v161.Core § 7.21.2.2, Table 102
 */
const MAX_ATTRIBUTE_SUFFIX = 0x4fff;
const MAX_COMMAND_SUFFIX = 0xff;
const MAX_FIELD_ID = 0xdf;

/**
 * Add vendor-specific (manufacturer extension) attributes and commands to a
 * standard Matter cluster in the matter.js model.
 *
 * Unlike a custom cluster, these attributes and commands live inside a
 * standard cluster and use vendor-prefixed IDs (vendor ID in the upper 16 bits).
 */
export function clusterExtension(
    cluster: ClusterId | string,
    attributes: ExtensionAttribute[],
    commands: ExtensionCommand[] = [],
): void {
    const clusterModel = Matter.clusters(cluster);
    if (clusterModel === undefined) {
        throw new SchemaImplementationError({ path: `${cluster}` }, "Cannot extend unknown cluster");
    }
    extendCluster(clusterModel, attributes, commands);
}

/**
 * Add extension attributes and commands to a resolved cluster model. Either everything is added or nothing is.
 */
export function extendCluster(
    cluster: ClusterModel,
    attributes: ExtensionAttribute[],
    commands: ExtensionCommand[] = [],
): void {
    // A cluster model freezes once anything uses it, and pushing children then fails with an opaque TypeError
    if (Object.isFrozen(cluster.children)) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            "Cluster is already in use and can no longer be extended; register extensions before using any cluster",
        );
    }

    const attributeModels = new Array<AttributeModel>();
    for (const attribute of attributes) {
        const model = new AttributeModel({ ...attribute, conformance: "O" });

        assertVendorPrefixedId(cluster, model);

        const conflict = [...cluster.properties, ...attributeModels].find(
            existing => existing.id === model.id || existing.propertyName === model.propertyName,
        );
        if (conflict !== undefined) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Extension attribute "${model.name}" (0x${model.id.toString(16)}) conflicts with "${conflict.name}" (0x${conflict.id?.toString(16)})`,
            );
        }

        attributeModels.push(model);
    }

    const commandModels = new Array<CommandModel>();
    for (const command of commands) {
        const model = new CommandModel({ ...command, conformance: "O" });

        assertVendorPrefixedId(cluster, model);
        assertFieldIds(cluster, model);

        const conflict = [...cluster.commands, ...commandModels].find(
            existing =>
                (existing.id === model.id && existing.isResponse === model.isResponse) ||
                existing.propertyName === model.propertyName,
        );
        if (conflict !== undefined) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Extension command "${model.name}" (0x${model.id.toString(16)}) conflicts with "${conflict.name}" (0x${conflict.id?.toString(16)})`,
            );
        }

        commandModels.push(model);
    }

    for (const model of commandModels) {
        assertResponseExists(cluster, model, commandModels);
    }

    cluster.children.push(...attributeModels, ...commandModels);
}

/**
 * Bounds are Matter's MEI bounds for manufacturer-specific attributes and commands, additionally requiring a vendor
 * prefix as extension attributes and commands are never standard.
 *
 * @see MatterSpecification.v161.Core § 7.21.2.2
 */
function assertVendorPrefixedId(cluster: ClusterModel, element: AttributeModel | CommandModel) {
    const kind = element instanceof CommandModel ? "command" : "attribute";
    const maxSuffix = element instanceof CommandModel ? MAX_COMMAND_SUFFIX : MAX_ATTRIBUTE_SUFFIX;
    const vendorId = element.id >>> 16;
    const suffix = element.id & 0xffff;
    if (vendorId < 0x0001 || vendorId > 0xfff4 || suffix > maxSuffix) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            `Extension ${kind} "${element.name}" must use a vendor prefixed ID of the form 0xVVVVIIII with a vendor ID of 0x0001 - 0xfff4 and an ID suffix of 0x0000 - 0x${maxSuffix.toString(16).padStart(4, "0")}`,
        );
    }
}

/** A misspelled response name would silently turn the request into one answered with a status only. */
function assertResponseExists(cluster: ClusterModel, command: CommandModel, added: CommandModel[]) {
    const response = command.response;
    if (!command.isRequest || response === undefined || response === "status") {
        return;
    }
    if (![...cluster.commands, ...added].some(candidate => candidate.isResponse && candidate.name === response)) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            `Extension command "${command.name}" names the response "${response}", which is not a response command of the cluster or of this extension`,
        );
    }
}

/** @see MatterSpecification.v161.Core § 7.21.2.2 */
function assertFieldIds(cluster: ClusterModel, command: CommandModel) {
    for (const field of command.children) {
        if (field.id === undefined || field.id < 0 || field.id > MAX_FIELD_ID) {
            throw new SchemaImplementationError(
                { path: cluster.name },
                `Field "${field.name}" of extension command "${command.name}" must use an ID of 0x00 - 0x${MAX_FIELD_ID.toString(16)}`,
            );
        }
    }
}
