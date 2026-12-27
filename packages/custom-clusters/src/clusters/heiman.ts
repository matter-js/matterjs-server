/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Bytes } from "@matter/main";
import {
    attribute,
    bool,
    cluster,
    command,
    field,
    int16,
    mandatory,
    nullable,
    octstr,
    percent,
    uint8,
    uint16,
    uint32,
    writable,
} from "@matter/main/model";
import {
    administerCommand,
    bitmap,
    constraint,
    enumeration,
    manage,
    revision,
    withFeatures,
} from "../model-helpers.js";

// Definitions follow https://github.com/HeimanTech/heiman-matter-custom-spec. Heiman keeps HeimanCluster
// for existing devices only and recommends the function-specific clusters for new development.

/**
 * Input to the {@link HeimanCluster.mutingSensor} command.
 */
class MutingSensorCommand {
    @field(0x0, uint16, mandatory)
    mutingTime!: number;
}

/**
 * Input to the {@link HeimanCluster.sirenActivate} command.
 */
class SirenActivateCommand {
    /** 0 default, 1 smoke, 2 CO, 3 gas, 4 doorbell, 5 heat alarm. */
    @field(0x0, uint8, mandatory)
    sirenType!: number;

    /** 0 to 100. Models without volume control ignore the value. */
    @field(0x1, uint8, mandatory)
    volume!: number;

    /** 0 stops the siren, 1 to 0xfffe sounds it for that duration, 0xffff sounds it until stopped. */
    @field(0x2, uint16, mandatory)
    duration!: number;
}

@cluster(0x120bfc01)
export class HeimanCluster {
    @attribute(0x0010, uint8)
    tamperAlarm?: number;

    @attribute(0x0011, uint8)
    preheatingState?: number;

    @attribute(0x0012, uint8)
    noDisturbingState?: number;

    @attribute(0x0013, uint8)
    sensorType?: number;

    @attribute(0x0014, uint8, writable)
    sirenActive?: number;

    @attribute(0x0015, uint8, writable)
    alarmMute?: number;

    @attribute(0x0016, uint8, writable)
    lowPowerMode?: number;

    @attribute(0x1004, uint8, writable)
    indicatorEnable?: number;

    /**
     * This command is used for muting sensor for a specific period if there is an alarm, like a fire alarm.
     */
    @command(0x00, MutingSensorCommand)
    mutingSensor(_request: MutingSensorCommand): void {}

    /**
     * Sounds or stops the sensor's siren.
     */
    @command(0x01, SirenActivateCommand)
    sirenActivate(_request: SirenActivateCommand): void {}
}

/**
 * Calibration offsets, dew point, temperature-humidity index (THI), heat index, vapor pressure deficit (VPD) and their
 * alarm thresholds. A threshold uses the unit of its measurement. The product defines the threshold ranges and steps.
 */
@revision(1)
@cluster(0x120bfe90)
export class HeimanTemperatureHumidityCluster {
    /** Hundredths of a degree Celsius. */
    @constraint("-1500 to 1500")
    @attribute(0x0000, int16, writable, manage)
    temperatureOffset?: number;

    /** Hundredths of a percent relative humidity. */
    @constraint("-1500 to 1500")
    @attribute(0x0001, int16, writable, manage)
    humidityOffset?: number;

    /** Hundredths of a degree Celsius. */
    @attribute(0x0002, int16, nullable)
    dewPointTemperature?: number | null;

    /** Hundredths of a degree Celsius. */
    @attribute(0x0003, int16, writable, manage)
    dewPointHighThreshold?: number;

    /** Hundredths of a degree Celsius. */
    @attribute(0x0004, int16, writable, manage)
    dewPointLowThreshold?: number;

    /** Unitless, in steps of 1. */
    @attribute(0x0005, int16, nullable)
    temperatureHumidityIndex?: number | null;

    /** Threshold for {@link temperatureHumidityIndex}. */
    @attribute(0x0006, int16, writable, manage)
    thiLowThreshold?: number;

    /** Threshold for {@link temperatureHumidityIndex}. */
    @attribute(0x0007, int16, writable, manage)
    thiHighThreshold?: number;

    /** Apparent temperature, in hundredths of a degree Celsius. */
    @attribute(0x0008, int16, nullable)
    heatIndex?: number | null;

    /** Hundredths of a degree Celsius. */
    @attribute(0x0009, int16, writable, manage)
    heatIndexHighThreshold?: number;

    /** Hundredths of a degree Celsius. */
    @attribute(0x000a, int16, writable, manage)
    heatIndexLowThreshold?: number;

    /** Hundredths of a degree Celsius. */
    @attribute(0x000b, int16, writable, manage)
    temperatureHighThreshold?: number;

    /** Hundredths of a percent relative humidity. */
    @constraint("0 to 10000")
    @attribute(0x000c, uint16, writable, manage)
    humidityHighThreshold?: number;

    /** Hundredths of a degree Celsius. */
    @attribute(0x000d, int16, writable, manage)
    temperatureLowThreshold?: number;

    /** Hundredths of a percent relative humidity. */
    @constraint("0 to 10000")
    @attribute(0x000e, uint16, writable, manage)
    humidityLowThreshold?: number;

    /** Hundredths of a kilopascal. 0 at 100% relative humidity. */
    @attribute(0x000f, uint16, nullable)
    vpd?: number | null;

    /** Hundredths of a kilopascal. */
    @attribute(0x0010, uint16, writable, manage)
    vpdHighThreshold?: number;

    /** Hundredths of a kilopascal. */
    @attribute(0x0011, uint16, writable, manage)
    vpdLowThreshold?: number;
}

const SmokeParticleTypeEnum = enumeration("SmokeParticleTypeEnum", "enum8", {
    Normal: 0,
    WaterMist: 1,
    CookingFumes: 2,
    Wood: 3,
    Foam: 4,
});

/** Smoke and carbon monoxide sensor details. */
@revision(1)
@withFeatures([
    { code: "SMOKE", bit: 0, title: "SmokeAlarm", conformance: "O.a+" },
    { code: "CO", bit: 1, title: "CoAlarm", conformance: "O.a+" },
])
@cluster(0x120bfe91)
export class HeimanSmokeCoCluster {
    /** Raw sensor data in a format the product defines. Null when no valid sample is available. */
    @constraint("max 512")
    @attribute(0x0000, octstr, nullable)
    smokeRawValue?: Bytes | null;

    /** Null when the sensor cannot determine the particle type. Does not change the smoke alarm state by itself. */
    @attribute(0x0001, SmokeParticleTypeEnum, nullable)
    smokeParticleType?: number | null;
}

/** Controls of the device's indicator lights. */
@revision(1)
@cluster(0x120bfe92)
export class HeimanVisualIndicatorCluster {
    /** Main switch of the routine indicator lights. Off keeps {@link indicatorLightLevelControl}. */
    @attribute(0x0000, bool, writable, manage)
    indicatorLightOnOffControl?: boolean;

    /** Brightness, 0 (off) to 255 (100%). Devices without dimming treat any other value than 0 as on. */
    @attribute(0x0001, uint8, writable, manage)
    indicatorLightLevelControl?: number;
}

const SoundBitmap = bitmap("SoundBitmap", "map8", {
    SmokeAlarm: 0,
    CoAlarm: 1,
    Doorbell: 2,
    Tone110: 3,
    Tone119: 4,
    Tone120: 5,
    Tone911: 6,
});

const VolumeLevelEnum = enumeration("VolumeLevelEnum", "enum8", {
    Low: 0,
    Medium: 1,
    High: 2,
});

/**
 * Input to the {@link HeimanSoundCluster.startSiren} command.
 */
class StartSirenRequest {
    /** Exactly one bit, for a sound the device supports (see {@link HeimanSoundCluster.supportedSounds}). */
    @field(0x0, SoundBitmap, mandatory)
    sound!: number;

    /** Seconds. */
    @constraint("min 1")
    @field(0x1, uint32, mandatory)
    duration!: number;
}

/**
 * Input to the {@link HeimanSoundCluster.mute} command.
 */
class MuteRequest {
    /** True mutes, false cancels muting. */
    @field(0x0, bool, mandatory)
    muted!: boolean;

    /** Seconds, at least 1 to mute. Must be 0 when {@link muted} is false. */
    @field(0x1, uint16, mandatory)
    duration!: number;
}

/** Controls of the device's sound output. */
@revision(1)
@cluster(0x120bfe93)
export class HeimanSoundCluster {
    /** Device-wide volume. 0 mutes. Changes together with {@link volumeLevel} on devices that have both. */
    @attribute(0x0000, percent, writable, manage)
    volumePercent?: number;

    /** Device-wide volume. Changes together with {@link volumePercent} on devices that have both. */
    @attribute(0x0001, VolumeLevelEnum, writable, manage)
    volumeLevel?: number;

    /** Sounds the device can play. */
    @attribute(0x0002, SoundBitmap)
    supportedSounds?: number;

    /** Plays a sound at the device-wide volume until the duration ends. Replaces a sound started earlier. */
    @command(0x00, StartSirenRequest)
    startSiren(_request: StartSirenRequest): void {}

    /** Stops a sound started by {@link startSiren}. */
    @command(0x01)
    stopSiren(): void {}

    /** Mutes the device for a duration or cancels muting. The device decides which alarms can be muted. */
    @command(0x02, MuteRequest)
    mute(_request: MuteRequest): void {}
}

/** Daily interval in minutes since local midnight. It ends the next day if the start is later than the end. */
class HeimanDoNotDisturbScheduleStruct {
    /** Inclusive. */
    @constraint("0 to 1439")
    @field(0x0, uint16, mandatory)
    startMinute!: number;

    /** Exclusive. Must differ from {@link startMinute}. */
    @constraint("0 to 1439")
    @field(0x1, uint16, mandatory)
    endMinute!: number;
}

/**
 * Input to the {@link HeimanSystemSettingsCluster.permitChildDeviceJoin} command.
 */
class PermitChildDeviceJoinRequest {
    /** Seconds the join window stays open, up to the product's maximum. 0 closes the window. */
    @constraint("max 254")
    @field(0x0, uint8, mandatory)
    duration!: number;
}

/** Settings that apply to the device as a whole. */
@revision(1)
@cluster(0x120bfeff)
export class HeimanSystemSettingsCluster {
    /** Whether Do Not Disturb applies, at the times of {@link doNotDisturbSchedule} if the device has it. */
    @attribute(0x0000, bool, writable, manage)
    doNotDisturbEnabled?: boolean;

    @attribute(0x0001, HeimanDoNotDisturbScheduleStruct, writable, manage)
    doNotDisturbSchedule?: HeimanDoNotDisturbScheduleStruct;

    /** Whether the device may upload diagnostic logs. */
    @attribute(0x0002, bool, writable, manage)
    diagnosticsEnable?: boolean;

    /** Opens or closes the window in which child devices can join a gateway. */
    @command(0x00, PermitChildDeviceJoinRequest, administerCommand)
    permitChildDeviceJoin(_request: PermitChildDeviceJoinRequest): void {}
}
