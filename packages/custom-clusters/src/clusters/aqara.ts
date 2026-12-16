/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Bytes, Decorator } from "@matter/main";
import {
    Access,
    attribute,
    bool,
    cluster,
    ClusterModel,
    command,
    DatatypeModel,
    endpointNo,
    event,
    field,
    FieldModel,
    FieldSemantics,
    int16,
    InvalidMetadataError,
    listOf,
    mandatory,
    nullable,
    octstr,
    response,
    Semantics,
    single,
    string,
    uint8,
    uint16,
    uint32,
    ValueModel,
    writable,
} from "@matter/main/model";

// Occupancy Sensor (0x0107) splits these clusters by feature. The leader endpoint serves configuration
// plus LEADER; each zone is a child Occupancy Sensor endpoint with CHILD.

function enumeration(name: string, base: "enum8" | "enum16", values: Record<string, number>) {
    return new DatatypeModel({
        name,
        type: base,
        children: Object.entries(values).map(([fieldName, id]) => new FieldModel({ name: fieldName, id })),
    });
}

function constraint(definition: string): Decorator.PropertyCollector {
    return Decorator((_target, context) => {
        const model = FieldSemantics.of(context).mutableModel;
        if (!(model instanceof ValueModel)) {
            throw new InvalidMetadataError(`Cannot constrain ${String(context.name)}`);
        }
        model.constraint = definition;
    });
}

/** Spec access RVWM / command access M: a write or invoke requires Manage. */
function setManageAccess(_target: unknown, context: DecoratorContext) {
    const model = FieldSemantics.of(context).mutableModel;
    if (!(model instanceof ValueModel)) {
        throw new InvalidMetadataError(`Cannot set manage access on ${String(context.name)}`);
    }
    model.access = new Access({ ...model.access, writePriv: Access.Privilege.Manage });
}

const manage = Decorator<Decorator.PropertyCollector>(setManageAccess);
const manageCommand = Decorator<Decorator.MethodCollector>(setManageAccess);

/** The extension's ClusterRevision. A local copy keeps the global attribute unchanged. */
function revision(value: number): Decorator.ClassCollector {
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

function withFeatures(features: { code: string; bit: number; title: string }[]): Decorator.ClassCollector {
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
                    conformance: "O",
                }),
            );
        }
    });
}

const InstallModeEnum = enumeration("InstallModeEnum", "enum8", {
    Unknown: 0,
    SideMount: 1,
    TopMount: 2,
});

const SideInstallEnum = enumeration("SideInstallEnum", "enum8", {
    Unknown: 0,
    Wall: 1,
    LeftCorner: 2,
    RightCorner: 3,
});

const InstallStatusEnum = enumeration("InstallStatusEnum", "enum8", {
    LevelFacingUp: 0,
    LevelTiltedFacingUp: 1,
    LevelReverseTiltedFacingUp: 2,
    SideFacingForward: 3,
    SideReverseFacingForward: 4,
    TopFacingDown: 5,
    TiltedFacingDown: 6,
    ReverseTiltedFacingDown: 7,
    Invalid: 8,
});

const CoordinateReverseEnum = enumeration("CoordinateReverseEnum", "enum8", {
    Disabled: 0,
    Enabled: 1,
    Auto: 2,
});

const DetectionDirectionEnum = enumeration("DetectionDirectionEnum", "enum8", {
    OmniDirectional: 0,
    LeftRight: 1,
});

const ProximityDistanceLevelEnum = enumeration("ProximityDistanceLevelEnum", "enum8", {
    Far: 0,
    Medium: 1,
    Near: 2,
});

const SensitivityEnum = enumeration("SensitivityEnum", "enum8", {
    Low: 0,
    Medium: 1,
    High: 2,
});

const SensingModeEnum = enumeration("SensingModeEnum", "enum8", {
    PIROnly: 0,
    RadarOnly: 1,
    RadarPIR: 2,
});

const ZoneErrorCodeEnum = enumeration("ZoneErrorCodeEnum", "enum8", {
    Success: 0,
    InvalidArgument: 1,
    InvalidState: 2,
    ResourceExhausted: 3,
    Busy: 4,
    DuplicateZoneId: 5,
});

const ZoneTypeEnum = enumeration("ZoneTypeEnum", "enum8", {
    Other: 0x00,
    LivingRoom: 0x01,
    Balcony: 0x02,
    Bedroom: 0x03,
    DiningRoom: 0x04,
    Bathroom: 0x05,
    Kitchen: 0x06,
    MeetingRoom: 0x07,
    Office: 0x08,
    Bathroom2: 0x09,
    LivingRoomTVzone: 0x11,
    LivingRoomSofazone: 0x12,
    LivingRoomFitnesszone: 0x13,
    LivingRoomEntertainmentzone: 0x14,
    LivingRoomReadingzone: 0x15,
    LivingRoomStoragezone: 0x16,
    BalconyClothesDryingzone: 0x21,
    BalconyGreenPlantszone: 0x22,
    BalconyLeisurezone: 0x23,
    BedroomDressingTable: 0x31,
    BedroomCloakroom: 0x32,
    BedroomDesk: 0x33,
    BedroomRecliner: 0x34,
    BedroomWardrobe: 0x35,
    BedroomBed: 0x36,
    DiningRoomDiningTable: 0x41,
    DiningRoomRefrigerator: 0x42,
    DiningRoomWineCabinet: 0x43,
    BathroomShowerzone: 0x51,
    BathroomBathtubzone: 0x52,
    BathroomToilet: 0x53,
    KitchenSink: 0x61,
    KitchenCookingzone: 0x62,
    MeetingRoomConferenceTable: 0x71,
    MeetingRoomNegotiationzone: 0x72,
    OfficeWorkstation: 0x81,
    OfficeRestzone: 0x82,
    Staircase: 0x91,
    Corridor: 0x92,
    Intersection: 0x93,
});

const MotionStateEnum = enumeration("MotionStateEnum", "enum8", {
    Enter: 0x00,
    Leave: 0x01,
    LeftIn: 0x02,
    RightOut: 0x03,
    RightIn: 0x04,
    LeftOut: 0x05,
    Approach: 0x06,
    Depart: 0x07,
});

const WalkingStateEnum = enumeration("WalkingStateEnum", "enum8", { None: 0, Present: 1 });
const SittingStateEnum = enumeration("SittingStateEnum", "enum8", { None: 0, Present: 1 });
const StandingStateEnum = enumeration("StandingStateEnum", "enum8", { None: 0, Present: 1 });
const LyingStateEnum = enumeration("LyingStateEnum", "enum8", { None: 0, Present: 1 });
const LargeMotionStateEnum = enumeration("LargeMotionStateEnum", "enum8", {
    None: 0,
    Action1: 1,
    Action2: 2,
});
const FallStateEnum = enumeration("FallStateEnum", "enum8", {
    Cleared: 0,
    Fall: 1,
    SuspectedFall: 2,
});
const ActivityStateEnum = enumeration("ActivityStateEnum", "enum8", {
    Unknown: 0,
    Active: 1,
    Still: 2,
});

const TargetTypeEnum = enumeration("TargetTypeEnum", "enum8", {
    Person: 0x00,
    NotPerson: 0x01,
    Fan: 0x02,
    Pet: 0x03,
    Curtain: 0x04,
    GreenPlants: 0x05,
    Sweeper: 0x06,
    AirPurifier: 0x07,
    Child: 0x08,
    Unknown: 0xfe,
    Invalid: 0xff,
});

const PostureEnum = enumeration("PostureEnum", "enum8", {
    Walk: 0x00,
    Sit: 0x01,
    Stand: 0x02,
    Lie: 0x03,
    Fall: 0x04,
    SuspectedFall: 0x05,
    Unknown: 0xfe,
    Invalid: 0xff,
});

/** 40-byte cell bitmask. Bit n (LSB = bit 0) is cell n, numbered 1..320. */
class AqaraZoneInfoStruct {
    @field(0x0, uint8, mandatory)
    zoneId!: number;

    @field(0x1, ZoneTypeEnum, mandatory)
    zoneType!: number;

    @constraint("40")
    @field(0x2, octstr, mandatory)
    zoneBitmask!: Bytes;

    @field(0x3, bool, mandatory)
    zoneProximityDetectionEnable!: boolean;
}

class AqaraZoneRequest {
    @field(0x0, AqaraZoneInfoStruct, mandatory)
    zone!: AqaraZoneInfoStruct;
}

class AqaraZoneIdRequest {
    @field(0x0, uint8, mandatory)
    zoneId!: number;
}

class AqaraZonesRequest {
    /** At most 20 entries so the command fits in one IPv6 MTU. An empty list removes every zone. */
    @constraint("max 20")
    @field(0x0, listOf(AqaraZoneInfoStruct), mandatory)
    zones!: AqaraZoneInfoStruct[];
}

class AqaraZoneResponse {
    @field(0x0, ZoneErrorCodeEnum, mandatory)
    errorCode!: number;
}

/**
 * Seconds, 0 to 600.
 * Non-zero starts or restarts the reporting window. Zero stops the current window and leaves every other sensing state as it is.
 */
class AqaraEdgeTimeoutRequest {
    @constraint("0 to 600")
    @field(0x0, uint16, mandatory)
    timeout!: number;
}

/**
 * Seconds, 0 to 3600.
 * Non-zero starts or restarts location reporting. Zero stops Location events for the current window and does not reset detection.
 */
class AqaraLocationTimeoutRequest {
    @constraint("0 to 3600")
    @field(0x0, uint16, mandatory)
    timeout!: number;
}

class AqaraAutoInterferenceSourceRecognitionEvent {
    @constraint("40")
    @field(0x0, octstr, nullable, mandatory)
    autoInterferenceSourceData!: Bytes | null;
}

class AqaraAutoEdgeRecognitionEvent {
    @constraint("40")
    @field(0x0, octstr, mandatory)
    autoEdgeRecognitionData!: Bytes;
}

class AqaraAiEntryExitRegionEvent {
    @constraint("40")
    @field(0x0, octstr, nullable, mandatory)
    aiEntryExitRegionData!: Bytes | null;
}

class AqaraZoneErrorEvent {
    @field(0x0, ZoneErrorCodeEnum, mandatory)
    errorCode!: number;
}

class AqaraDetectionRangeTargetPositionEvent {
    /** Hundredths of a meter. Null when no target is inside the configured range. */
    @field(0x0, uint16, nullable, mandatory)
    targetDistance!: number | null;
}

class AqaraMotionStateEvent {
    @field(0x0, MotionStateEnum, mandatory)
    state!: number;
}

class AqaraCountDeltaEvent {
    @constraint("min 1")
    @field(0x0, uint16, mandatory)
    countDelta!: number;

    /** Seconds. */
    @field(0x1, uint32, mandatory)
    observationDuration!: number;
}

class AqaraOccupancyDurationDeltaEvent {
    @constraint("min 1")
    @field(0x0, uint16, mandatory)
    durationDelta!: number;

    /** Seconds. */
    @field(0x1, uint32, mandatory)
    observationDuration!: number;
}

class AqaraWalkingDistanceDeltaEvent {
    @constraint("min 1")
    @field(0x0, uint32, mandatory)
    distanceDelta!: number;

    /** Seconds. */
    @field(0x1, uint32, mandatory)
    observationDuration!: number;
}

class AqaraTargetLocationInfoStruct {
    @field(0x0, uint8, mandatory)
    targetId!: number;

    @field(0x1, int16, mandatory)
    targetXCoordinate!: number;

    @field(0x2, int16, mandatory)
    targetYCoordinate!: number;

    /**
     * Dynamic point-cloud points for this target in the current frame, 0 to 10000. Above 0 for any noticeable
     * movement, including movement in place, and larger for larger movement; 0 means only micro-motion, so the target
     * is still.
     */
    @field(0x3, int16, mandatory)
    dynPnts!: number;

    /** Micro-motion point-cloud points for this target in the current frame, 0 to 10000. */
    @field(0x4, int16, mandatory)
    mmsPnts!: number;

    /** Tracker diagnostics; not a presence or motion signal. */
    @field(0x5, uint16, mandatory)
    trackingState!: number;

    @field(0x6, TargetTypeEnum, mandatory)
    targetType!: number;

    @field(0x7, PostureEnum, mandatory)
    targetPosture!: number;

    /** Zone that contains the target. 0 is the global zone: the target is in no configured zone. */
    @field(0x8, uint8)
    targetZoneId?: number;
}

class AqaraLocationEvent {
    @field(0x0, listOf(AqaraTargetLocationInfoStruct), mandatory)
    location!: AqaraTargetLocationInfoStruct[];
}

class AqaraTargetIdRequest {
    @field(0x0, uint8, mandatory)
    targetId!: number;
}

/**
 * Zone and installation configuration for an Occupancy Sensor leader endpoint.
 * Cluster 0x115FFC0A.
 */
@revision(2)
@withFeatures([
    { code: "ZONE", bit: 0, title: "ZoneManagement" },
    { code: "INSTALL", bit: 1, title: "InstallationModeSelection" },
    { code: "Fall", bit: 2, title: "FallDetection" },
    { code: "SMODE", bit: 3, title: "SensingModeSelection" },
])
@cluster(0x115ffc0a)
export class AqaraAmbientSensingConfigurationCluster {
    /** Selected installation mode. */
    @attribute(0x0000, InstallModeEnum, writable, manage)
    installModeSelection?: number;

    /** Installation modes the device supports. An empty list means none. */
    @attribute(0x0001, listOf(InstallModeEnum))
    supportedInstallModes?: number[];

    /** Selected side-mount position. */
    @attribute(0x0002, SideInstallEnum, writable, manage)
    sideInstallSelection?: number;

    /** Side-mount positions the device supports. An empty list means none. */
    @attribute(0x0003, listOf(SideInstallEnum))
    supportedSideInstallModes?: number[];

    /** Configured installation height. */
    @attribute(0x0004, uint16, writable, manage)
    installHeightSetting?: number;

    /** Lowest installation height the device accepts. */
    @attribute(0x0005, uint16)
    minInstallHeight?: number;

    /** Highest installation height the device accepts. */
    @attribute(0x0006, uint16)
    maxInstallHeight?: number;

    /** Installation orientation last measured by the device. */
    @attribute(0x0007, InstallStatusEnum)
    installStatus?: number;

    /** Installation angle last measured by the device. */
    @attribute(0x0008, uint8)
    installAngle?: number;

    /** Configured zones. Read only; zone commands change it. An empty list means none. */
    @attribute(0x0010, listOf(AqaraZoneInfoStruct))
    zones?: AqaraZoneInfoStruct[];

    /** Maximum number of detection zones. */
    @attribute(0x0011, uint8)
    maxDetectionZones?: number;

    /** Manually marked entry/exit cells. Null means none; a null write clears the marking. */
    @constraint("40")
    @attribute(0x0012, octstr, writable, manage, nullable)
    entryExitRegionBitmask?: Bytes | null;

    /** Manually marked interference-source cells. Null means none; a null write clears the marking. */
    @constraint("40")
    @attribute(0x0013, octstr, writable, manage, nullable)
    interferenceRegionBitmask?: Bytes | null;

    /** Manually marked edge cells. 1 means that cell is not monitored; 0 means it is. Null means none; a null write clears the marking. */
    @constraint("40")
    @attribute(0x0014, octstr, writable, manage, nullable)
    edgeRegionBitmask?: Bytes | null;

    /**
     * Seconds the interference-source window stays open after {@link subscribeAutoInterferenceSourceRecognitionData}.
     * The client waits at least this long for {@link autoInterferenceSourceRecognition}.
     */
    @constraint("min 1")
    @attribute(0x0015, uint16)
    interferenceSourceRecognitionReportingTimeout?: number;

    /**
     * Length of one AI space background learning run, in seconds. 20 means the run lasts 20 seconds.
     * The client waits at least this long after {@link enableAiSpaceBackgroundLearning} for {@link aiSpaceBackgroundLearningComplete}.
     */
    @constraint("min 1")
    @attribute(0x0016, uint16)
    aiSpaceBackgroundLearningReportingTimeout?: number;

    /** Turns posture recognition on or off. */
    @attribute(0x0021, bool, writable, manage)
    enablePostureRecognition?: boolean;

    /** Turns large-motion recognition on or off. */
    @attribute(0x0022, bool, writable, manage)
    enableLargeMotionRecognition?: boolean;

    /** Turns live human-count detection on or off. */
    @attribute(0x0023, bool, writable, manage)
    enableHumanCountDetection?: boolean;

    /** Turns visitor-count detection on or off. */
    @attribute(0x0024, bool, writable, manage)
    enableVisitorCountDetection?: boolean;

    /** Turns cumulative walking-distance detection on or off. */
    @attribute(0x0025, bool, writable, manage)
    enableWalkingDistanceDetection?: boolean;

    /** Turns traffic-flow detection on or off. */
    @attribute(0x0026, bool, writable, manage)
    enableTrafficFlowDetection?: boolean;

    /** Turns activity detection on or off. */
    @attribute(0x0027, bool, writable, manage)
    enableActivityDetection?: boolean;

    /** Turns average occupancy-duration detection on or off. */
    @attribute(0x0028, bool, writable, manage)
    enableAverageOccupancyDurationDetection?: boolean;

    /** Turns AI high-precision recognition on or off. */
    @attribute(0x0029, bool, writable, manage)
    enableAiHighPrecisionRecognition?: boolean;

    /** Turns AI adaptive sensitivity on or off. */
    @attribute(0x002a, bool, writable, manage)
    enableAiAdaptiveSensitivity?: boolean;

    /** Turns AI entry/exit region recognition on or off. */
    @attribute(0x002b, bool, writable, manage)
    enableAiEntryExitRegionRecognition?: boolean;

    /** Turns AI interference-source recognition on or off. */
    @attribute(0x002c, bool, writable, manage)
    enableAiInterferenceSourceRecognition?: boolean;

    /** Coordinate reversal: disabled, enabled, or automatic. */
    @attribute(0x002d, CoordinateReverseEnum, writable, manage)
    coordinateReverseSetting?: number;

    /** Omni-directional detection, or detection biased to the left and right. */
    @attribute(0x002e, DetectionDirectionEnum, writable, manage)
    detectionDirectionSetting?: number;

    /** Proximity distance: far, medium, or near. */
    @attribute(0x002f, ProximityDistanceLevelEnum, writable, manage)
    proximityDistanceLevelSetting?: number;

    /** Turns fall detection on or off. */
    @attribute(0x0030, bool, writable, manage)
    enableFallDetection?: boolean;

    /** Cells included in fall detection. Null means no mask; a null write clears it. */
    @constraint("40")
    @attribute(0x0031, octstr, writable, manage, nullable)
    fallMaskBitmask?: Bytes | null;

    /** Fall-detection sensitivity: low, medium, or high. */
    @attribute(0x0032, SensitivityEnum, writable, manage)
    fallDetectionSensitivity?: number;

    /** Bed height used to suppress false falls from someone lying on the bed. */
    @attribute(0x0033, uint16, writable, manage)
    bedHeightSetting?: number;

    /** Lowest bed height the device accepts. */
    @attribute(0x0034, uint16)
    minBedHeight?: number;

    /** Highest bed height the device accepts. */
    @attribute(0x0035, uint16)
    maxBedHeight?: number;

    /** Delay before a fall is reported. */
    @attribute(0x0036, uint16, writable, manage)
    fallDelayTimeSetting?: number;

    /** Shortest fall delay the device accepts. */
    @attribute(0x0037, uint16)
    minFallDelayTime?: number;

    /** Longest fall delay the device accepts. */
    @attribute(0x0038, uint16)
    maxFallDelayTime?: number;

    /**
     * Selected radar range cells, in steps of {@link detectionRangeStep} from {@link minDetectionRange}.
     * Distances are hundredths of a meter. Null clears the range. At least one cell must stay selected.
     */
    @constraint("max 6")
    @attribute(0x0040, octstr, writable, manage, nullable)
    detectionRangeBitmask?: Bytes | null;

    /** Nearest detection distance the device supports, in hundredths of a meter. */
    @attribute(0x0041, uint16)
    minDetectionRange?: number;

    /** Farthest detection distance the device supports, in hundredths of a meter. */
    @attribute(0x0042, uint16)
    maxDetectionRange?: number;

    /** Width of one detection-range cell, in hundredths of a meter. */
    @attribute(0x0043, uint16)
    detectionRangeStep?: number;

    /** Selected sensing mode for a PIR and radar device. */
    @attribute(0x0050, SensingModeEnum, writable, manage)
    sensingMode?: number;

    /** Sensing modes the device supports. An empty list means none. */
    @attribute(0x0051, listOf(SensingModeEnum))
    supportedSensingModes?: number[];

    /** Seconds the PIR sensor keeps reporting presence after motion. */
    @attribute(0x0052, uint8, writable, manage)
    pirDetectionTimeSetting?: number;

    /** Shortest PIR presence time the device accepts, in seconds. */
    @attribute(0x0053, uint8)
    minPirDetectionTime?: number;

    /** Longest PIR presence time the device accepts, in seconds. */
    @attribute(0x0054, uint8)
    maxPirDetectionTime?: number;

    /**
     * Starts or restarts interference-source recognition.
     * The window length is {@link interferenceSourceRecognitionReportingTimeout}.
     * When it ends, the server emits exactly one {@link autoInterferenceSourceRecognition}.
     */
    @command(0x00, manageCommand)
    subscribeAutoInterferenceSourceRecognitionData(): void {}

    /**
     * Starts, restarts, or stops edge recognition. See {@link AqaraEdgeTimeoutRequest}.
     * A non-zero timeout emits {@link autoEdgeRecognition} once immediately, then again only when the edge data changes.
     */
    @command(0x01, AqaraEdgeTimeoutRequest, manageCommand)
    subscribeAutoEdgeRecognitionData(_request: AqaraEdgeTimeoutRequest): void {}

    /**
     * Asks for the current AI entry/exit region.
     * Each invoke makes the server emit exactly one {@link aiEntryExitRegion} immediately.
     */
    @command(0x02, manageCommand)
    subscribeAiEntryExitRegionData(): void {}

    /**
     * Starts or restarts AI space background learning.
     * The server emits exactly one {@link aiSpaceBackgroundLearningComplete} when the attempt finishes.
     * Wait at least {@link aiSpaceBackgroundLearningReportingTimeout} seconds before treating that event as missing.
     */
    @command(0x03, manageCommand)
    enableAiSpaceBackgroundLearning(): void {}

    /**
     * Adds one zone. A ZoneID that already exists returns DuplicateZoneId and adds nothing.
     * Success creates one child endpoint for that zone.
     */
    @command(0x04, AqaraZoneRequest, response(0x05, AqaraZoneResponse), manageCommand)
    appendZone(_request: AqaraZoneRequest): AqaraZoneResponse {
        return {} as AqaraZoneResponse;
    }

    /** Replaces the definition of the zone with this ZoneID. */
    @command(0x06, AqaraZoneRequest, response(0x07, AqaraZoneResponse), manageCommand)
    updateZone(_request: AqaraZoneRequest): AqaraZoneResponse {
        return {} as AqaraZoneResponse;
    }

    /** Removes one zone and its child endpoint. */
    @command(0x08, AqaraZoneIdRequest, response(0x09, AqaraZoneResponse), manageCommand)
    removeZone(_request: AqaraZoneIdRequest): AqaraZoneResponse {
        return {} as AqaraZoneResponse;
    }

    /**
     * Replaces every zone. An empty list removes them all.
     * A repeated ZoneID, or more zones than {@link maxDetectionZones} or 20, is rejected and the current zones stay.
     */
    @command(0x0a, AqaraZonesRequest, response(0x0b, AqaraZoneResponse), manageCommand)
    setZones(_request: AqaraZonesRequest): AqaraZoneResponse {
        return {} as AqaraZoneResponse;
    }

    /**
     * Starts, restarts, or stops detection-range target reporting. See {@link AqaraEdgeTimeoutRequest}.
     * A non-zero timeout emits {@link detectionRangeTargetPosition} once immediately, then again only when that distance changes.
     */
    @command(0x0c, AqaraEdgeTimeoutRequest, manageCommand)
    subscribeDetectionRangeTargetPosition(_request: AqaraEdgeTimeoutRequest): void {}

    /**
     * One result for an interference-source window opened by {@link subscribeAutoInterferenceSourceRecognitionData}.
     * Emitted when the window ends. Null data means no result.
     */
    @event(0x00, AqaraAutoInterferenceSourceRecognitionEvent)
    autoInterferenceSourceRecognition!: AqaraAutoInterferenceSourceRecognitionEvent;

    /**
     * Edge bitmap during a window opened by {@link subscribeAutoEdgeRecognitionData}.
     * One event at the start, then another only when the bitmap changes.
     */
    @event(0x01, AqaraAutoEdgeRecognitionEvent)
    autoEdgeRecognition!: AqaraAutoEdgeRecognitionEvent;

    /**
     * Current AI entry/exit bitmap, emitted once for each {@link subscribeAiEntryExitRegionData}.
     * Null data means no result.
     */
    @event(0x02, AqaraAiEntryExitRegionEvent)
    aiEntryExitRegion!: AqaraAiEntryExitRegionEvent;

    /**
     * Outcome of one learning attempt started by {@link enableAiSpaceBackgroundLearning}.
     * Emitted once, when the attempt finishes. Success is the only successful code.
     */
    @event(0x03, AqaraZoneErrorEvent)
    aiSpaceBackgroundLearningComplete!: AqaraZoneErrorEvent;

    /**
     * Nearest target during a window opened by {@link subscribeDetectionRangeTargetPosition}.
     * One event at the start, then another only when the distance changes. Null means no target in range.
     */
    @event(0x04, AqaraDetectionRangeTargetPositionEvent)
    detectionRangeTargetPosition!: AqaraDetectionRangeTargetPositionEvent;
}

/**
 * Aggregated ambient sensing for an Occupancy Sensor.
 * Cluster 0x115FFC0B. LEADER on the leader endpoint carries ChildEndpointList;
 * CHILD on each zone endpoint carries ZoneID.
 */
@revision(2)
@withFeatures([
    { code: "LEADER", bit: 0, title: "Leader" },
    { code: "CHILD", bit: 1, title: "Child" },
])
@cluster(0x115ffc0b)
export class AqaraAmbientSensingUnionCluster {
    /** Child endpoint ids owned by the leader. An empty list means none. */
    @attribute(0x0000, listOf(uint16))
    childEndpointList?: number[];

    /** Zone id of this child endpoint. */
    @attribute(0x0001, uint8)
    zoneId?: number;

    /** People currently detected. Null while the count is unavailable. */
    @attribute(0x0002, uint16, nullable)
    currentHumanCount?: number | null;

    /** Emitted when motion state changes. The leader reports the whole area; a child reports its zone. */
    @event(0x00, AqaraMotionStateEvent)
    motionState!: AqaraMotionStateEvent;

    /** Visitors since the previous event, not a running total. countDelta is at least 1. Duration is seconds. */
    @event(0x01, AqaraCountDeltaEvent)
    visitCountDelta!: AqaraCountDeltaEvent;

    /** Occupancy time accumulated since the previous event, in seconds. durationDelta is at least 1. */
    @event(0x02, AqaraOccupancyDurationDeltaEvent)
    occupancyDurationDelta!: AqaraOccupancyDurationDeltaEvent;

    /** Walking distance accumulated since the previous event. The extension uses meters. distanceDelta is at least 1. */
    @event(0x03, AqaraWalkingDistanceDeltaEvent)
    walkingDistanceDelta!: AqaraWalkingDistanceDeltaEvent;

    /** Entries since the previous event, not a running total. Leader only. countDelta is at least 1. */
    @event(0x04, AqaraCountDeltaEvent)
    humanEntryCountDelta!: AqaraCountDeltaEvent;

    /** Exits since the previous event, not a running total. Leader only. countDelta is at least 1. */
    @event(0x05, AqaraCountDeltaEvent)
    humanExitCountDelta!: AqaraCountDeltaEvent;
}

/**
 * Occupant location for an Occupancy Sensor.
 * Cluster 0x115FFC0C. Location reporting and target removal are leader commands;
 * child endpoints report the zone-scoped state attributes.
 */
@revision(2)
@withFeatures([
    { code: "LEADER", bit: 0, title: "Leader" },
    { code: "CHILD", bit: 1, title: "Child" },
])
@cluster(0x115ffc0c)
export class AqaraOccupantLocationCluster {
    /** Maximum number of targets the device can track. */
    @attribute(0x0000, uint8)
    maxDetectionTargets?: number;

    /** Whether any target is walking. */
    @attribute(0x0001, WalkingStateEnum)
    walkingState?: number;

    /** Whether any target is sitting. */
    @attribute(0x0002, SittingStateEnum)
    sittingState?: number;

    /** Whether any target is standing. */
    @attribute(0x0003, StandingStateEnum)
    standingState?: number;

    /** Whether any target is lying. */
    @attribute(0x0004, LyingStateEnum)
    lyingState?: number;

    /** Large-motion classification: none, action 1, or action 2. */
    @attribute(0x0005, LargeMotionStateEnum)
    largeMotionState?: number;

    /**
     * Fall, suspected fall, or cleared.
     * Any fall forces Fall. After that fall clears, a remaining suspected target keeps the state at SuspectedFall.
     */
    @attribute(0x0006, FallStateEnum)
    fallState?: number;

    /** Active when any target is active. Still only when every target is still. */
    @attribute(0x0007, ActivityStateEnum)
    activityState?: number;

    /**
     * Starts, restarts, or stops occupant location reporting. See {@link AqaraLocationTimeoutRequest}.
     * A non-zero timeout emits {@link location} once immediately, then again only when the reported targets change.
     */
    @command(0x00, AqaraLocationTimeoutRequest, manageCommand)
    subscribeLocationData(_request: AqaraLocationTimeoutRequest): void {}

    /** Drops the tracked target with this id. */
    @command(0x01, AqaraTargetIdRequest, manageCommand)
    removeDetectionTarget(_request: AqaraTargetIdRequest): void {}

    /**
     * Targets during a window opened by {@link subscribeLocationData}.
     * One event at the start, then another only when the list changes. An empty list means no target.
     */
    @event(0x00, AqaraLocationEvent)
    location!: AqaraLocationEvent;
}

const LightingStatusCodeEnum = enumeration("StatusCodeEnum", "enum8", {
    Success: 0x00,
    Failure: 0x01,
    InvalidEffect: 0x02,
    EffectNotActive: 0x03,
    EffectNotFound: 0x04,
    NotUserDefined: 0x05,
    MaxEffectsReached: 0x06,
    InvalidConfiguration: 0x07,
});

const EffectOperationStateEnum = enumeration("EffectOperationStateEnum", "enum8", {
    Idle: 0x00,
    Executing: 0x01,
    Previewing: 0x02,
});

const LightTypeEnum = enumeration("LightTypeEnum", "enum8", {
    GenericLight: 0x00,
    CeilingLight: 0x01,
    Bulb: 0x02,
    EavesLight: 0x03,
    FloorLamp: 0x04,
    StringLight: 0x05,
    DimmingDriver: 0x06,
    LightStrip: 0x07,
    TrackLight: 0x08,
    PendantLight: 0x09,
});

const ActionTypeEnum = enumeration("ActionTypeEnum", "enum8", {
    StaticEffect: 0x00,
    DynamicEffect: 0x01,
    SequenceEffect: 0x02,
    SegmentStaticEffect: 0x03,
    SegmentDynamicEffect: 0x04,
    NaturalEffect: 0x05,
});

const DynamicEffectIdEnum = enumeration("DynamicEffectIdEnum", "enum8", {
    Undefined: 0x00,
    Breathe: 0x01,
    Candle: 0x02,
    Colorful: 0x03,
    Blink: 0x04,
    Gradient: 0x05,
    AlternateBreath: 0x06,
    ForwardFlow: 0x07,
    ReverseFlow: 0x08,
    Jump: 0x09,
    Celebration: 0x0a,
    BidirectionalCelebration: 0x0b,
    Chase: 0x0c,
    ReverseChase: 0x0d,
    Firefly: 0x0e,
    Starry: 0x0f,
    Bounce: 0x10,
    Meteor: 0x11,
    ReverseMeteor: 0x12,
    Stack: 0x13,
    Fireworks: 0x14,
    ColorBands: 0x15,
    Wave: 0x16,
    Morph: 0x17,
    CloudDrift: 0x18,
    Flame: 0x19,
    Diffusion: 0x1a,
});

const NaturalEffectIdEnum = enumeration("NaturalEffectIdEnum", "enum8", {
    NearThunder: 0x00,
    DistantThunder: 0x01,
    Meteor: 0x02,
    Firefly: 0x03,
    BlueSkyWhiteClouds: 0x04,
    Overcast: 0x05,
});

const MusicSyncEffectIdEnum = enumeration("MusicSyncEffectIdEnum", "enum8", {
    Undefined: 0x00,
    Stretch: 0x01,
    Pulse: 0x02,
    Running: 0x03,
    Blink: 0x04,
});

const SegmentPatternEnum = enumeration("SegmentPatternEnum", "enum8", {
    Whole: 0x00,
    UnitLoop: 0x01,
    Even: 0x02,
    Custom: 0x03,
    DIY: 0x04,
});

const LightStripModelEnum = enumeration("LightStripModelEnum", "enum8", {
    Undefined: 0x00,
    DCLBDD01LM: 0x01,
});

const ColorTemperatureModeEnum = enumeration("ColorTemperatureModeEnum", "enum8", {
    NaturalColorTemperature: 0x00,
    TraditionalColorTemperature: 0x01,
});

/** The extension's shared BuiltInEffectLabelID. 0x0059 is named WakeUp in the extension too, so it is renamed here. */
const BuiltInEffectLabelIdEnum = enumeration("BuiltInEffectLabelIdEnum", "enum16", {
    MindfulnessBreath: 0x0009,
    WakeUp: 0x000a,
    SleepCompanion: 0x000b,
    Security: 0x000c,
    Colorful: 0x000d,
    Candle: 0x000e,
    Work: 0x000f,
    GoodNight: 0x0010,
    Leisure: 0x0011,
    Reading: 0x0012,
    Breathe: 0x0013,
    Sunrise: 0x0014,
    ClearSky: 0x0015,
    Sunset: 0x0016,
    FlowerSea: 0x0018,
    Forest: 0x0019,
    Aurora: 0x001a,
    Christmas: 0x001b,
    Halloween: 0x001c,
    CandyCane: 0x001d,
    IndependenceDay: 0x001e,
    Thanksgiving: 0x001f,
    NewYearsEve: 0x0020,
    Cheer: 0x0021,
    Tipsy: 0x0022,
    Dopamine: 0x0023,
    Neon: 0x0024,
    SettingSun: 0x0025,
    Blues: 0x0026,
    Stream: 0x0027,
    Ripple: 0x0028,
    Firefly: 0x0029,
    SecretRealm: 0x002a,
    BlueSkyWhiteClouds: 0x002b,
    GoldenBeach: 0x002c,
    SunriseGlow: 0x002d,
    SunsetGlow: 0x002e,
    Beach: 0x002f,
    Clouds: 0x0030,
    Autumn: 0x0031,
    Dawn: 0x0032,
    EveningGlow: 0x0033,
    Manor: 0x0034,
    Welcome: 0x0035,
    Companion: 0x0036,
    Night: 0x0037,
    NewYear: 0x0038,
    Easter: 0x0039,
    ValentinesDay: 0x003a,
    FathersDay: 0x003b,
    MothersDay: 0x003c,
    Holiday: 0x003d,
    FourLeafClover: 0x003e,
    Highlight: 0x003f,
    Zen: 0x0040,
    Healing: 0x0041,
    Sweet: 0x0042,
    Joy: 0x0043,
    Dream: 0x0044,
    Dynamic: 0x0045,
    EarlySpring: 0x0046,
    Midsummer: 0x0047,
    WinterSnow: 0x0048,
    Twilight: 0x004a,
    Ocean: 0x004c,
    MorningMist: 0x004f,
    Nebula: 0x0051,
    DeepSpace: 0x0053,
    Glacier: 0x0054,
    SandDune: 0x0055,
    Lava: 0x0056,
    Warmth: 0x0057,
    Focus: 0x0058,
    WindowCoveringWakeUp: 0x0059,
    SunsetSleep: 0x005a,
});

/** Planar position for visualization only; the origin and scale are product-defined. X grows right, Y grows down. */
class AqaraLedLayoutPointStruct {
    @field(0x0, uint8, mandatory)
    x!: number;

    @field(0x1, uint8, mandatory)
    y!: number;
}

/** Only the fields of the current light type apply; the others are null or absent. */
class AqaraInstallationConfigurationStruct {
    @constraint("0 to 254")
    @field(0x0, uint8, nullable)
    eavesWhiteLightCount?: number | null;

    @constraint("0 to 254")
    @field(0x1, uint8, nullable)
    eavesBlueLightCount?: number | null;

    /** Meters. */
    @constraint("0 to 254")
    @field(0x2, uint8, nullable)
    stringLightLengthSelection?: number | null;

    /** Number of cut segments, not the strip length. */
    @constraint("0 to 254")
    @field(0x3, uint8, nullable)
    lightStripTrimSegmentCount?: number | null;
}

class AqaraCieXyStruct {
    @constraint("0 to 65279")
    @field(0x0, uint16, mandatory)
    x!: number;

    @constraint("0 to 65279")
    @field(0x1, uint16, mandatory)
    y!: number;
}

class AqaraBuiltInEffectStruct {
    @constraint("0 to 127")
    @field(0x0, uint8, mandatory)
    effectId!: number;

    @field(0x1, BuiltInEffectLabelIdEnum, mandatory)
    builtInEffectLabelId!: number;
}

class AqaraUserDefinedEffectStruct {
    @constraint("128 to 254")
    @field(0x0, uint8, mandatory)
    effectId!: number;

    /** UTF-8, at most {@link AqaraLightingCluster.maxEffectNameLength} bytes. */
    @constraint("max 32")
    @field(0x1, string, mandatory)
    effectName!: string;
}

class AqaraEffectStatusStruct {
    @field(0x0, LightingStatusCodeEnum, mandatory)
    status!: number;

    @field(0x1, uint8, mandatory)
    effectId!: number;
}

class AqaraStartEffectRequest {
    @constraint("0 to 254")
    @field(0x0, uint8, mandatory)
    effectId!: number;
}

class AqaraGetEffectDataRequest {
    @field(0x0, uint8, mandatory)
    effectId!: number;
}

class AqaraGetEffectDataResponse {
    @field(0x0, LightingStatusCodeEnum, mandatory)
    status!: number;

    @field(0x1, uint8, mandatory)
    effectId!: number;

    /** Encoded as {@link AqaraAddUserDefinedEffectRequest.effectData}. Present only on Success. */
    @field(0x2, octstr)
    effectData?: Bytes;
}

class AqaraAddUserDefinedEffectRequest {
    @constraint("max 32")
    @field(0x0, string, mandatory)
    effectName!: string;

    /**
     * ProtocolVersion byte ((version << 6) | 0x01), Flags byte, then PayloadLength and CRC-16/MODBUS (2 bytes each, big
     * endian) when Flags bit 0 and bit 1 are set, then a CBOR payload with integer keys: a map for one light, an array
     * of maps with a Channel key for several. Full layout: packages/custom-clusters/docs/aqara-lighting-effect-data.md.
     */
    @field(0x1, octstr, mandatory)
    effectData!: Bytes;
}

class AqaraAddUserDefinedEffectResponse {
    @field(0x0, LightingStatusCodeEnum, mandatory)
    status!: number;

    /** The id the server assigned. Present only on Success. */
    @field(0x1, uint8)
    effectId?: number;
}

class AqaraUpdateUserDefinedEffectRequest {
    @constraint("128 to 254")
    @field(0x0, uint8, mandatory)
    effectId!: number;

    @constraint("max 32")
    @field(0x1, string)
    effectName?: string;

    /** Encoded as {@link AqaraAddUserDefinedEffectRequest.effectData}. */
    @field(0x2, octstr)
    effectData?: Bytes;
}

class AqaraRemoveUserDefinedEffectRequest {
    @constraint("128 to 254")
    @field(0x0, uint8, mandatory)
    effectId!: number;
}

/** EffectID echoes the request and is meaningful only on Success. */
class AqaraEffectStatusResponse {
    @field(0x0, LightingStatusCodeEnum, mandatory)
    status!: number;

    @field(0x1, uint8, mandatory)
    effectId!: number;
}

class AqaraPreviewEffectRequest {
    /** Encoded as {@link AqaraAddUserDefinedEffectRequest.effectData}. */
    @field(0x0, octstr, mandatory)
    effectData!: Bytes;
}

class AqaraLightingStatusResponse {
    @field(0x0, LightingStatusCodeEnum, mandatory)
    status!: number;
}

class AqaraPreviewTransitionRequest {
    /** Tenths of a second. */
    @field(0x0, uint16, mandatory)
    onTransitionTime!: number;

    /** Tenths of a second. */
    @field(0x1, uint16, mandatory)
    offTransitionTime!: number;

    /** 0.1 to 10.0; see {@link AqaraLightingCluster.lightingCurvePower}. */
    @field(0x2, single, mandatory)
    lightingCurvePower!: number;

    @constraint("0 to 50")
    @field(0x3, uint8, mandatory)
    initialBrightness!: number;
}

class AqaraEnterConfigurationModeRequest {
    /** 0 ends configuration mode; 1 and up are product-defined stages. */
    @field(0x0, uint8, mandatory)
    stage!: number;
}

class AqaraRemoveUserDefinedEffectsRequest {
    @constraint("max 32")
    @field(0x0, listOf(uint8), mandatory)
    effectIds!: number[];
}

class AqaraRemoveUserDefinedEffectsResponse {
    /** One status per requested EffectID. MaxUserDefinedEffects is at most 32. */
    @constraint("max 32")
    @field(0x0, listOf(AqaraEffectStatusStruct), mandatory)
    results!: AqaraEffectStatusStruct[];
}

/**
 * Dynamic lighting effects and light configuration.
 * Cluster 0x115FFC0F. Built-in EffectIDs are 0x00-0x7F, user-defined EffectIDs 0x80-0xFE.
 */
@revision(10)
@withFeatures([
    { code: "DL", bit: 0, title: "DynamicLighting" },
    { code: "NL", bit: 1, title: "NaturalLight" },
    { code: "LSM", bit: 2, title: "LightStripModel" },
    { code: "LGC", bit: 3, title: "LedGridConfiguration" },
    { code: "MS", bit: 4, title: "MusicSync" },
    { code: "IC", bit: 5, title: "InstallationConfiguration" },
    { code: "SE", bit: 6, title: "ShortcutEffects" },
    { code: "DIM", bit: 7, title: "Dimming" },
    { code: "EO", bit: 8, title: "EffectOwner" },
    { code: "EC", bit: 9, title: "EffectCapability" },
    { code: "LL", bit: 10, title: "LedLayout" },
])
@cluster(0x115ffc0f)
export class AqaraLightingCluster {
    /** X code of the lighting device. 0 and 65535 mean no X code has been provisioned. */
    @attribute(0x0000, uint16)
    xCode?: number;

    /** Highest brightness the light dims to, in percent. */
    @constraint("minBrightness to 100")
    @attribute(0x0001, uint8, writable, manage)
    maxBrightness?: number;

    /** Lowest brightness the light dims to, in percent. */
    @constraint("1 to maxBrightness")
    @attribute(0x0002, uint8, writable, manage)
    minBrightness?: number;

    /** Brightness in percent the light starts from at power on or reset, before it transitions to the target brightness. */
    @constraint("0 to 50")
    @attribute(0x0003, uint8, writable, manage)
    initialBrightness?: number;

    /** Dimming curve exponent, 0.1 to 10.0. 1.0 is linear; above 1.0 dwells longer at low brightness. */
    @attribute(0x0004, single, writable)
    lightingCurvePower?: number;

    /** Factory-defined effects the device supports. An empty list means none. */
    @attribute(0x0005, listOf(AqaraBuiltInEffectStruct))
    builtInEffects?: AqaraBuiltInEffectStruct[];

    /** EffectID of the active effect. Null when no effect is active. */
    @attribute(0x0006, uint8, nullable)
    currentEffectId?: number | null;

    /** Maximum number of user-defined effects the device can store. */
    @constraint("1 to 32")
    @attribute(0x0007, uint8)
    maxUserDefinedEffects?: number;

    /** User-defined effects stored on the device. An empty list means none; null while the list is unavailable. */
    @attribute(0x0008, listOf(AqaraUserDefinedEffectStruct), nullable)
    userDefinedEffects?: AqaraUserDefinedEffectStruct[] | null;

    /** Maximum UTF-8 byte length of an EffectName. */
    @constraint("1 to 32")
    @attribute(0x0009, uint8)
    maxEffectNameLength?: number;

    /** Idle, executing an effect, or previewing one. */
    @attribute(0x000a, EffectOperationStateEnum)
    effectOperationState?: number;

    /** EffectData ActionTypes the device accepts. */
    @attribute(0x000b, listOf(ActionTypeEnum))
    supportedActionTypes?: number[];

    /** Dynamic effect engines the device accepts in EffectData. */
    @attribute(0x000c, listOf(DynamicEffectIdEnum))
    supportedDynamicEffectIds?: number[];

    /** Segment patterns the device accepts for a segmented static effect. */
    @attribute(0x000d, listOf(SegmentPatternEnum))
    supportedSegmentPatterns?: number[];

    /** Configured light strip model. Null when no model is configured. */
    @attribute(0x000e, LightStripModelEnum, writable, manage, nullable)
    lightStripModel?: number | null;

    /** Light strip models the device supports. An empty list means none. */
    @attribute(0x000f, listOf(LightStripModelEnum))
    supportedLightStripModels?: number[];

    /** Physical form of the light. */
    @attribute(0x0010, LightTypeEnum)
    lightType?: number;

    /** Bit n enables LED grid unit n. Only bits set in {@link supportedLedGridMask} can change. */
    @constraint("16")
    @attribute(0x0011, octstr, writable, manage)
    ledGridEnableMask?: Bytes;

    /** LED grid units clients can enable or disable. Bit n is LED grid unit n. */
    @constraint("16")
    @attribute(0x0012, octstr)
    supportedLedGridMask?: Bytes;

    /** Turns music sync on or off. */
    @attribute(0x0013, bool, writable, manage)
    enableMusicSync?: boolean;

    /** Music sync effect engines the device supports. */
    @attribute(0x0014, listOf(MusicSyncEffectIdEnum))
    supportedMusicSyncEffects?: number[];

    /** Selected music sync effect engine. */
    @attribute(0x0015, MusicSyncEffectIdEnum, writable, manage)
    musicSyncEffect?: number;

    /** Music sync sensitivity, in percent. */
    @constraint("1 to 100")
    @attribute(0x0016, uint8, writable, manage)
    musicSyncSensitivity?: number;

    /** Ordered colors music sync uses, at most {@link maxMusicSyncColors}. */
    @constraint("max maxMusicSyncColors")
    @attribute(0x0017, listOf(AqaraCieXyStruct), writable, manage)
    musicSyncColorList?: AqaraCieXyStruct[];

    /** Maximum number of entries in {@link musicSyncColorList}. */
    @constraint("1 to 32")
    @attribute(0x0018, uint8)
    maxMusicSyncColors?: number;

    /** Product layout parameters for the current light type. */
    @attribute(0x0019, AqaraInstallationConfigurationStruct, writable, manage)
    installationConfiguration?: AqaraInstallationConfigurationStruct;

    /** EffectIDs the shortcut button cycles through. An empty list disables the button. */
    @constraint("max maxShortcutEffects")
    @attribute(0x001a, listOf(uint8), writable, manage)
    shortcutEffects?: number[];

    /** Maximum number of entries in {@link shortcutEffects}. */
    @constraint("1 to 32")
    @attribute(0x001b, uint8)
    maxShortcutEffects?: number;

    /** Longest transition the device supports when turning on, in tenths of a second. */
    @attribute(0x001c, uint16)
    maxOnTransitionTime?: number;

    /** Longest transition the device supports when turning off, in tenths of a second. */
    @attribute(0x001d, uint16)
    maxOffTransitionTime?: number;

    /** True swaps the two output channels, e.g. reverse-wired warm-white and cool-white. */
    @attribute(0x001e, bool, writable, manage)
    wireReversed?: boolean;

    /** EO: the endpoints this instance owns effects for. EC: this endpoint and any others the light represents. */
    @attribute(0x001f, listOf(endpointNo))
    endpointList?: number[];

    /** Natural effect engines the device accepts in EffectData. */
    @attribute(0x0020, listOf(NaturalEffectIdEnum))
    supportedNaturalEffectIds?: number[];

    /** Entry i is LED grid unit i in wiring order. Null while the layout is not yet available. */
    @constraint("max 256")
    @attribute(0x0021, listOf(AqaraLedLayoutPointStruct), nullable)
    ledLayoutPositions?: AqaraLedLayoutPointStruct[] | null;

    /** Mixing mode for white light: natural (tracks the Planckian locus) or traditional cool/warm white. */
    @attribute(0x0022, ColorTemperatureModeEnum, writable, manage)
    colorTemperatureMode?: number;

    /** Starts an effect from {@link builtInEffects} or {@link userDefinedEffects}. */
    @command(0x00, AqaraStartEffectRequest, response(0x01, AqaraEffectStatusResponse))
    startEffect(_request: AqaraStartEffectRequest): AqaraEffectStatusResponse {
        return {} as AqaraEffectStatusResponse;
    }

    /** Returns the stored EffectData of one effect. */
    @command(0x02, AqaraGetEffectDataRequest, response(0x03, AqaraGetEffectDataResponse))
    getEffectData(_request: AqaraGetEffectDataRequest): AqaraGetEffectDataResponse {
        return {} as AqaraGetEffectDataResponse;
    }

    /** Stores a new user-defined effect. The server assigns its EffectID. */
    @command(0x04, AqaraAddUserDefinedEffectRequest, response(0x05, AqaraAddUserDefinedEffectResponse), manageCommand)
    addUserDefinedEffect(_request: AqaraAddUserDefinedEffectRequest): AqaraAddUserDefinedEffectResponse {
        return {} as AqaraAddUserDefinedEffectResponse;
    }

    /** Changes the name, the EffectData, or both of a user-defined effect. */
    @command(0x06, AqaraUpdateUserDefinedEffectRequest, response(0x07, AqaraEffectStatusResponse), manageCommand)
    updateUserDefinedEffect(_request: AqaraUpdateUserDefinedEffectRequest): AqaraEffectStatusResponse {
        return {} as AqaraEffectStatusResponse;
    }

    /** Removes one user-defined effect. Built-in effects cannot be removed. */
    @command(0x08, AqaraRemoveUserDefinedEffectRequest, response(0x09, AqaraEffectStatusResponse), manageCommand)
    removeUserDefinedEffect(_request: AqaraRemoveUserDefinedEffectRequest): AqaraEffectStatusResponse {
        return {} as AqaraEffectStatusResponse;
    }

    /** Plays EffectData without storing it. */
    @command(0x0a, AqaraPreviewEffectRequest, response(0x0b, AqaraLightingStatusResponse))
    previewEffect(_request: AqaraPreviewEffectRequest): AqaraLightingStatusResponse {
        return {} as AqaraLightingStatusResponse;
    }

    /** Ends the running preview. EffectNotActive when no preview is running. */
    @command(0x0c, response(0x0d, AqaraLightingStatusResponse))
    stopPreview(): AqaraLightingStatusResponse {
        return {} as AqaraLightingStatusResponse;
    }

    /** Plays an on/off transition with these timings and curve without storing them. */
    @command(0x0e, AqaraPreviewTransitionRequest, response(0x0f, AqaraLightingStatusResponse))
    previewTransition(_request: AqaraPreviewTransitionRequest): AqaraLightingStatusResponse {
        return {} as AqaraLightingStatusResponse;
    }

    /** Enters a configuration stage, or ends configuration mode with stage 0. The device may time out a stage. */
    @command(0x10, AqaraEnterConfigurationModeRequest, response(0x11, AqaraLightingStatusResponse))
    enterConfigurationMode(_request: AqaraEnterConfigurationModeRequest): AqaraLightingStatusResponse {
        return {} as AqaraLightingStatusResponse;
    }

    /** Removes several user-defined effects and returns one status per EffectID. */
    @command(
        0x12,
        AqaraRemoveUserDefinedEffectsRequest,
        response(0x13, AqaraRemoveUserDefinedEffectsResponse),
        manageCommand,
    )
    removeUserDefinedEffects(_request: AqaraRemoveUserDefinedEffectsRequest): AqaraRemoveUserDefinedEffectsResponse {
        return {} as AqaraRemoveUserDefinedEffectsResponse;
    }
}
