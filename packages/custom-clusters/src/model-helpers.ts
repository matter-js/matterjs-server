/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Decorator } from "@matter/main";
import {
    Access,
    ClusterModel,
    DatatypeModel,
    FieldModel,
    FieldSemantics,
    InvalidMetadataError,
    Semantics,
    ValueModel,
} from "@matter/main/model";

/** An enum datatype; `values` maps each name to its value. */
export function enumeration(name: string, base: "enum8" | "enum16", values: Record<string, number>) {
    return new DatatypeModel({
        name,
        type: base,
        children: Object.entries(values).map(([fieldName, id]) => new FieldModel({ name: fieldName, id })),
    });
}

/** A bitmap datatype; `bits` maps each name to its bit number, not to its mask. */
export function bitmap(name: string, base: "map8", bits: Record<string, number>) {
    return new DatatypeModel({
        name,
        type: base,
        children: Object.entries(bits).map(([fieldName, bit]) => new FieldModel({ name: fieldName, constraint: bit })),
    });
}

/**
 * The Matter constraint of a field or attribute (for a list: its length). matter.js refuses a command that violates it
 * before sending. An attribute write is sent anyway, and the device decides.
 */
export function constraint(definition: string): Decorator.PropertyCollector {
    return Decorator<Decorator.PropertyCollector>((_target, context) => {
        valueModelOf(context).constraint = definition;
    });
}

/** Like {@link constraint}, for each entry of a list field. */
export function entryConstraint(definition: string): Decorator.PropertyCollector {
    return Decorator<Decorator.PropertyCollector>((_target, context) => {
        const model = valueModelOf(context);
        if (model.listEntry === undefined) {
            throw new InvalidMetadataError(`Cannot constrain entries of ${model.path} because it is not a list`);
        }
        model.listEntry.constraint = definition;
    });
}

function requirePrivilege(writePriv: Access.Privilege) {
    return (_target: unknown, context: DecoratorContext) => {
        const model = valueModelOf(context);
        model.access = new Access({ ...model.access, writePriv });
    };
}

/** Writing the attribute requires Manage. */
export const manage = Decorator<Decorator.PropertyCollector>(requirePrivilege(Access.Privilege.Manage));

/** Invoking the command requires Manage. */
export const manageCommand = Decorator<Decorator.MethodCollector>(requirePrivilege(Access.Privilege.Manage));

/** Invoking the command requires Administer. */
export const administerCommand = Decorator<Decorator.MethodCollector>(requirePrivilege(Access.Privilege.Administer));

/** The vendor definition's ClusterRevision. A local copy keeps the global attribute unchanged. */
export function revision(value: number): Decorator.ClassCollector {
    return Decorator((_target, context) => {
        const model = Semantics.of(context).mutableModel;
        if (!(model instanceof ClusterModel)) {
            throw new InvalidMetadataError(`Cannot set the revision of ${model.name}`);
        }
        const current = model.attributes(0xfffd);
        if (current === undefined) {
            throw new InvalidMetadataError(`${model.name} has no ClusterRevision attribute`);
        }
        const owned = current.parent === model ? current : current.clone();
        owned.default = value;
        if (owned.parent !== model) {
            model.children.push(owned);
        }
    });
}

/** The cluster's FeatureMap bits, optional unless `conformance` says otherwise. */
export function withFeatures(
    features: { code: string; bit: number; title: string; conformance?: string }[],
): Decorator.ClassCollector {
    return Decorator((_target, context) => {
        const model = Semantics.of(context).mutableModel;
        if (!(model instanceof ClusterModel)) {
            throw new InvalidMetadataError(`Cannot add features to ${model.name}`);
        }
        let featureMap = model.featureMap;
        if (featureMap.parent !== model) {
            featureMap = featureMap.clone();
            model.children.push(featureMap);
        }
        for (const feature of features) {
            featureMap.children.push(
                new FieldModel({
                    name: feature.code,
                    title: feature.title,
                    constraint: String(feature.bit),
                    conformance: feature.conformance ?? "O",
                }),
            );
        }
    });
}

function valueModelOf(context: DecoratorContext) {
    const model = FieldSemantics.of(context).mutableModel;
    if (!(model instanceof ValueModel)) {
        throw new InvalidMetadataError(`${model.path} has no value because it is a ${model.tag} element`);
    }
    return model;
}
