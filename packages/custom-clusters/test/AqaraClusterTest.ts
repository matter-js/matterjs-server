/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Access, type ClusterModel, Matter, ValueModel } from "@matter/main/model";
import "../src/register.js";

function cluster(id: number) {
    const model = Matter.children.find(child => child.tag === "cluster" && child.id === id);
    expect(model, `cluster 0x${id.toString(16)} is registered`).to.exist;
    return model as ClusterModel;
}

function names(model: { children: Iterable<{ name?: string }> } | null | undefined) {
    return [...(model?.children ?? [])].map(child => child.name);
}

describe("Aqara ambient sensing clusters", () => {
    it("models the configuration cluster from the ambient sensing extension", () => {
        const config = cluster(0x115ffc0a);

        expect(config.revision).to.equal(2);
        expect(config.features.map(feature => [Number(feature.key), feature.name])).to.deep.equal([
            [0, "ZONE"],
            [1, "INSTALL"],
            [2, "Fall"],
            [3, "SMODE"],
        ]);

        expect([...config.attributes].map(attribute => [attribute.id, attribute.name])).to.deep.include.members([
            [0x0000, "installModeSelection"],
            [0x0002, "sideInstallSelection"],
            [0x0004, "installHeightSetting"],
            [0x0007, "installStatus"],
            [0x0010, "zones"],
            [0x0011, "maxDetectionZones"],
            [0x0015, "interferenceSourceRecognitionReportingTimeout"],
            [0x0016, "aiSpaceBackgroundLearningReportingTimeout"],
            [0x0027, "enableActivityDetection"],
            [0x002f, "proximityDistanceLevelSetting"],
            [0x0030, "enableFallDetection"],
            [0x0040, "detectionRangeBitmask"],
            [0x0050, "sensingMode"],
        ]);

        expect(
            [...config.commands].filter(command => command.isRequest).map(command => [command.id, command.name]),
        ).to.deep.equal([
            [0x00, "subscribeAutoInterferenceSourceRecognitionData"],
            [0x01, "subscribeAutoEdgeRecognitionData"],
            [0x02, "subscribeAiEntryExitRegionData"],
            [0x03, "enableAiSpaceBackgroundLearning"],
            [0x04, "appendZone"],
            [0x06, "updateZone"],
            [0x08, "removeZone"],
            [0x0a, "setZones"],
            [0x0c, "subscribeDetectionRangeTargetPosition"],
        ]);

        expect([...config.events].map(event => [event.id, event.name])).to.deep.equal([
            [0x00, "autoInterferenceSourceRecognition"],
            [0x01, "autoEdgeRecognition"],
            [0x02, "aiEntryExitRegion"],
            [0x03, "aiSpaceBackgroundLearningComplete"],
            [0x04, "detectionRangeTargetPosition"],
        ]);
    });

    it("types a zone as ZoneID, ZoneType, a 40-byte bitmask and proximity enable", () => {
        const zones = [...cluster(0x115ffc0a).attributes].find(attribute => attribute.name === "zones");
        const entry = zones?.operationalBase?.children[0];

        expect(entry?.operationalBase?.name).to.equal("AqaraZoneInfoStruct");
        expect(names(entry?.operationalBase)).to.deep.equal([
            "zoneId",
            "zoneType",
            "zoneBitmask",
            "zoneProximityDetectionEnable",
        ]);
        expect(entry?.operationalBase?.children[1].operationalBase?.type).to.equal("enum8");
    });

    it("splits the union cluster into leader and child features", () => {
        const union = cluster(0x115ffc0b);

        expect(union.revision).to.equal(2);
        expect(union.name).to.equal("AqaraAmbientSensingUnionCluster");
        expect(union.features.map(feature => [Number(feature.key), feature.name])).to.deep.equal([
            [0, "LEADER"],
            [1, "CHILD"],
        ]);

        const humanCount = [...union.attributes].find(attribute => attribute.id === 0x0002);
        expect(humanCount?.operationalBase?.name).to.equal("uint16");
        expect(humanCount?.effectiveQuality.nullable).to.equal(true);

        expect([...union.events].map(event => event.name)).to.deep.equal([
            "motionState",
            "visitCountDelta",
            "occupancyDurationDelta",
            "walkingDistanceDelta",
            "humanEntryCountDelta",
            "humanExitCountDelta",
        ]);

        const deltaType = (name: string) =>
            [...union.events].find(event => event.name === name)?.operationalBase?.children[0]?.operationalBase?.name;
        expect(deltaType("occupancyDurationDelta")).to.equal("uint16");
        expect(deltaType("walkingDistanceDelta")).to.equal("uint32");

        const motion = [...union.events].find(event => event.name === "motionState");
        expect(names(motion?.operationalBase?.children[0]?.operationalBase)).to.deep.equal([
            "Enter",
            "Leave",
            "LeftIn",
            "RightOut",
            "RightIn",
            "LeftOut",
            "Approach",
            "Depart",
        ]);
    });

    it("reports a target as coordinates, point counts, tracking state, type and posture", () => {
        const location = cluster(0x115ffc0c);
        expect(location.revision).to.equal(2);
        const event = [...location.events].find(item => item.id === 0x00);
        const payload = event?.operationalBase?.children[0];
        const target = payload instanceof ValueModel ? payload.listEntry : undefined;

        expect(event?.name).to.equal("location");
        expect(names(target?.operationalBase)).to.deep.equal([
            "targetId",
            "targetXCoordinate",
            "targetYCoordinate",
            "dynPnts",
            "mmsPnts",
            "trackingState",
            "targetType",
            "targetPosture",
            "targetZoneId",
        ]);
        const mandatoryFields = (target?.operationalBase?.children ?? [])
            .filter(field => field instanceof ValueModel && field.mandatory)
            .map(field => field.name);
        expect(mandatoryFields).to.not.include("targetZoneId");
        expect(mandatoryFields).to.include.members(["dynPnts", "mmsPnts", "trackingState"]);

        expect([...location.commands].filter(command => command.isRequest).map(command => command.name)).to.deep.equal([
            "subscribeLocationData",
            "removeDetectionTarget",
        ]);
        expect(
            [...location.attributes]
                .filter(attribute => attribute.id !== undefined && attribute.id < 0x1000)
                .map(attribute => attribute.name),
        ).to.deep.equal([
            "maxDetectionTargets",
            "walkingState",
            "sittingState",
            "standingState",
            "lyingState",
            "largeMotionState",
            "fallState",
            "activityState",
        ]);
    });
});

describe("Aqara lighting cluster", () => {
    const lighting = () => cluster(0x115ffc0f);
    const attr = (id: number) => [...lighting().attributes].find(attribute => attribute.id === id);

    it("follows revision 10 of the lighting extension", () => {
        const model = lighting();

        expect(model.name).to.equal("AqaraLightingCluster");
        expect(model.revision).to.equal(10);
        expect(model.features.map(feature => [Number(feature.key), feature.name])).to.deep.equal([
            [0, "DL"],
            [1, "NL"],
            [2, "LSM"],
            [3, "LGC"],
            [4, "MS"],
            [5, "IC"],
            [6, "SE"],
            [7, "DIM"],
            [8, "EO"],
            [9, "EC"],
            [10, "LL"],
        ]);

        expect(
            [...model.attributes]
                .filter(attribute => attribute.id !== undefined && attribute.id < 0x1000)
                .map(attribute => [attribute.id, attribute.name]),
        ).to.deep.equal([
            [0x0000, "xCode"],
            [0x0001, "maxBrightness"],
            [0x0002, "minBrightness"],
            [0x0003, "initialBrightness"],
            [0x0004, "lightingCurvePower"],
            [0x0005, "builtInEffects"],
            [0x0006, "currentEffectId"],
            [0x0007, "maxUserDefinedEffects"],
            [0x0008, "userDefinedEffects"],
            [0x0009, "maxEffectNameLength"],
            [0x000a, "effectOperationState"],
            [0x000b, "supportedActionTypes"],
            [0x000c, "supportedDynamicEffectIds"],
            [0x000d, "supportedSegmentPatterns"],
            [0x000e, "lightStripModel"],
            [0x000f, "supportedLightStripModels"],
            [0x0010, "lightType"],
            [0x0011, "ledGridEnableMask"],
            [0x0012, "supportedLedGridMask"],
            [0x0013, "enableMusicSync"],
            [0x0014, "supportedMusicSyncEffects"],
            [0x0015, "musicSyncEffect"],
            [0x0016, "musicSyncSensitivity"],
            [0x0017, "musicSyncColorList"],
            [0x0018, "maxMusicSyncColors"],
            [0x0019, "installationConfiguration"],
            [0x001a, "shortcutEffects"],
            [0x001b, "maxShortcutEffects"],
            [0x001c, "maxOnTransitionTime"],
            [0x001d, "maxOffTransitionTime"],
            [0x001e, "wireReversed"],
            [0x001f, "endpointList"],
            [0x0020, "supportedNaturalEffectIds"],
            [0x0021, "ledLayoutPositions"],
            [0x0022, "colorTemperatureMode"],
        ]);

        const requests = [
            "startEffect",
            "getEffectData",
            "addUserDefinedEffect",
            "updateUserDefinedEffect",
            "removeUserDefinedEffect",
            "previewEffect",
            "stopPreview",
            "previewTransition",
            "enterConfigurationMode",
            "removeUserDefinedEffects",
        ];
        expect([...model.commands].map(command => [command.id, command.name, command.isRequest])).to.deep.equal(
            requests.flatMap((name, index) => [
                [index * 2, name, true],
                [index * 2 + 1, `${name}Response`, false],
            ]),
        );
    });

    it("bounds brightness by the other brightness limit and requires Manage to write it", () => {
        const max = attr(0x0001);
        const min = attr(0x0002);

        expect(max?.constraint.toString()).to.equal("minBrightness to 100");
        expect(min?.constraint.toString()).to.equal("1 to maxBrightness");
        for (const limit of [max, min]) {
            expect(limit?.operationalBase?.name).to.equal("uint8");
            expect(limit?.effectiveAccess.writable).to.equal(true);
            expect(limit?.effectiveAccess.writePriv).to.equal(Access.Privilege.Manage);
        }
        expect(attr(0x0004)?.operationalBase?.name).to.equal("single");
        expect(attr(0x0004)?.effectiveAccess.writePriv).to.not.equal(Access.Privilege.Manage);
    });

    it("types effects as built-in labels, nullable user-defined names and a nullable current id", () => {
        const builtIn = attr(0x0005)?.listEntry?.operationalBase;
        expect(builtIn?.name).to.equal("AqaraBuiltInEffectStruct");
        expect(names(builtIn)).to.deep.equal(["effectId", "builtInEffectLabelId"]);
        const label = builtIn?.children[1].operationalBase;
        expect(label?.type).to.equal("enum16");
        expect(new Set(names(label)).size).to.equal(label?.children.length);

        const current = attr(0x0006);
        expect(current?.effectiveQuality.nullable).to.equal(true);
        expect(current?.effectiveAccess.writable).to.equal(false);

        const userDefined = attr(0x0008);
        expect(userDefined?.effectiveQuality.nullable).to.equal(true);
        expect(userDefined?.listEntry?.operationalBase?.name).to.equal("AqaraUserDefinedEffectStruct");
        expect(names(userDefined?.listEntry?.operationalBase)).to.deep.equal(["effectId", "effectName"]);
    });

    it("keeps music sync engine IDs, write privileges and constraints", () => {
        const engines = attr(0x0015)?.operationalBase;
        expect(engines?.name).to.equal("MusicSyncEffectIdEnum");
        expect(attr(0x0014)?.listEntry?.operationalBase).to.equal(engines);
        expect([...(engines?.children ?? [])].map(value => [value.id, value.name])).to.deep.equal([
            [0, "Undefined"],
            [1, "Stretch"],
            [2, "Pulse"],
            [3, "Running"],
            [4, "Blink"],
        ]);
        for (const id of [0x0013, 0x0015, 0x0016, 0x0017]) {
            expect(attr(id)?.effectiveAccess.writePriv).to.equal(Access.Privilege.Manage);
        }
        expect(attr(0x0016)?.constraint.toString()).to.equal("1 to 100");
        expect(attr(0x0017)?.constraint.toString()).to.equal("max maxMusicSyncColors");
        expect(attr(0x0018)?.constraint.toString()).to.equal("1 to 32");
    });

    it("leaves every installation configuration field optional and nullable", () => {
        const struct = attr(0x0019)?.operationalBase;
        expect(names(struct)).to.deep.equal([
            "eavesWhiteLightCount",
            "eavesBlueLightCount",
            "stringLightLengthSelection",
            "lightStripTrimSegmentCount",
        ]);
        for (const fieldModel of struct?.children ?? []) {
            expect(fieldModel instanceof ValueModel && fieldModel.mandatory, fieldModel.name).to.equal(false);
            expect(fieldModel instanceof ValueModel && fieldModel.effectiveQuality.nullable, fieldModel.name).to.equal(
                true,
            );
        }
    });

    it("answers effect commands with a StatusCodeEnum and requires Manage to edit user-defined effects", () => {
        const command = (name: string) => [...lighting().commands].find(item => item.name === name);

        const start = command("startEffectResponse");
        expect(names(start?.operationalBase)).to.deep.equal(["status", "effectId"]);
        expect(start?.operationalBase?.children[0].operationalBase?.name).to.equal("StatusCodeEnum");
        expect((start?.operationalBase?.children[1] as ValueModel | undefined)?.mandatory).to.equal(true);

        const add = command("addUserDefinedEffectResponse");
        expect((add?.operationalBase?.children[1] as ValueModel | undefined)?.mandatory).to.equal(false);

        const effectIds = (name: string) => command(name)?.operationalBase?.children[0] as ValueModel;
        expect(effectIds("removeUserDefinedEffects").constraint.toString()).to.equal("max 32");
        expect(effectIds("removeUserDefinedEffectsResponse").constraint.toString()).to.equal("max 32");

        const manageCommands = [...lighting().commands]
            .filter(item => item.isRequest && item.effectiveAccess.writePriv === Access.Privilege.Manage)
            .map(item => item.name);
        expect(manageCommands).to.deep.equal([
            "addUserDefinedEffect",
            "updateUserDefinedEffect",
            "removeUserDefinedEffect",
            "removeUserDefinedEffects",
        ]);
    });
});
