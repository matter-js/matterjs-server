/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ClusterModel, Matter, ValueModel } from "@matter/main/model";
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

describe("Aqara LED strip cluster", () => {
    it("models dimming range, effects, custom effects, and music sync attributes", () => {
        const ledStrip = cluster(0x115ffc0f);
        expect(ledStrip.name).to.equal("AqaraLedStripCluster");

        const attr = (id: number) => [...ledStrip.attributes].find(attribute => attribute.id === id);

        const dimmingRangeMax = attr(0x0001);
        expect(dimmingRangeMax?.name).to.equal("dimmingRangeMax");
        expect(dimmingRangeMax?.operationalBase?.name).to.equal("uint8");
        expect(dimmingRangeMax?.effectiveAccess.writable).to.equal(true);
        expect(dimmingRangeMax?.constraint.min).to.equal(2);
        expect(dimmingRangeMax?.constraint.max).to.equal(100);

        const dimmingRangeMin = attr(0x0002);
        expect(dimmingRangeMin?.name).to.equal("dimmingRangeMin");
        expect(dimmingRangeMin?.operationalBase?.name).to.equal("uint8");
        expect(dimmingRangeMin?.effectiveAccess.writable).to.equal(true);
        expect(dimmingRangeMin?.constraint.min).to.equal(1);
        expect(dimmingRangeMin?.constraint.max).to.equal(99);

        const effect = attr(0x0006);
        expect(effect?.name).to.equal("effect");
        expect(effect?.operationalBase?.name).to.equal("uint8");
        expect(effect?.effectiveAccess.writable).to.equal(false);
        expect(effect?.effectiveQuality.nullable).to.equal(true);

        const customEffects = attr(0x0008);
        expect(customEffects?.name).to.equal("customEffects");
        expect(customEffects?.effectiveAccess.writable).to.equal(false);
        const entry = customEffects?.operationalBase?.children[0];
        expect(entry?.operationalBase?.name).to.equal("AqaraCustomLightingEffectStruct");
        expect(names(entry?.operationalBase)).to.deep.equal(["effectId", "name"]);
        expect(entry?.operationalBase?.children[0].operationalBase?.name).to.equal("uint8");
        expect(entry?.operationalBase?.children[1].operationalBase?.name).to.equal("string");

        const setEffect = [...ledStrip.commands].find(command => command.isRequest && command.id === 0x00);
        expect(setEffect?.name).to.equal("setEffect");
        expect(names(setEffect?.operationalBase)).to.deep.equal(["effectId"]);
        expect(setEffect?.operationalBase?.children[0].operationalBase?.name).to.equal("uint8");

        const setEffectResponse = [...ledStrip.commands].find(command => command.isResponse && command.id === 0x01);
        expect(setEffectResponse?.name).to.equal("setEffectResponse");
        expect(names(setEffectResponse?.operationalBase)).to.deep.equal(["status", "effectId"]);
        expect(setEffectResponse?.operationalBase?.children[0].operationalBase?.name).to.equal("uint8");
        expect(setEffectResponse?.operationalBase?.children[1].operationalBase?.name).to.equal("uint8");
    });
});
