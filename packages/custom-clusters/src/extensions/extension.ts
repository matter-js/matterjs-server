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
 * always optional, so it cannot be declared.
 */
export type ExtensionCommand = Omit<CommandElement.Properties, "conformance">;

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

    cluster.children.push(...attributeModels, ...commandModels);
}

/**
 * Bounds are Matter's MEI bounds, additionally requiring a vendor prefix as extension attributes/commands are never
 * standard.
 */
function assertVendorPrefixedId(cluster: ClusterModel, element: AttributeModel | CommandModel) {
    const vendorId = element.id >>> 16;
    const suffix = element.id & 0xffff;
    if (vendorId < 0x0001 || vendorId > 0xfff4 || suffix > 0xfffe) {
        throw new SchemaImplementationError(
            { path: cluster.name },
            `Extension element "${element.name}" must use a vendor prefixed ID of the form 0xVVVVAAAA with a vendor ID of 0x0001 - 0xfff4 and an element ID of 0x0000 - 0xfffe`,
        );
    }
}
