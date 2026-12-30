/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import {
    attribute,
    bool,
    cluster,
    command,
    elapsedS,
    field,
    int32,
    mandatory,
    uint8,
    uint32,
    writable,
} from "@matter/main/model";
import { constraint } from "../model-helpers.js";

@cluster(0x130dfc02)
export class ThirdRealityMeteringCluster {
    @attribute(0x0000, uint32)
    currentSummationDelivered?: number;

    @attribute(0x0400, int32)
    instantaneousDemand?: number;

    @attribute(0x0301, uint32)
    multiplier?: number;

    @attribute(0x0302, uint32)
    divisor?: number;
}

// ThirdReality product clusters (vendor 0x1407 / 5127). Attribute and command names follow the devices' firmware
// definitions. Used by the Smart Plug PW10 (0x1407fc21, 0x1407fc22) and the Smart Timer Light TL2 (0x1407fc05,
// 0x1407fc06, 0x1407fc07).

/**
 * Clears the plug's cumulative imported energy counters.
 */
@cluster(0x1407fc21)
export class ThirdRealityElectricalPowerResetCluster {
    /** Sets the accumulated imported electrical energy measurement to zero. */
    @command(0x00)
    reset(): void {}
}

/**
 * Overload protection of the plug: it switches the load off when the current stays above 16 A for two minutes.
 */
@cluster(0x1407fc22)
export class ThirdRealityProtectSwitchCluster {
    /** False while the overload protection rule is suspended. */
    @attribute(0x0000, bool, writable)
    protectSwitch?: boolean;

    /** Suspends the overload protection rule. */
    @command(0x00)
    off(): void {}

    /** Enables the overload protection rule again. */
    @command(0x01)
    on(): void {}

    /** Toggles the overload protection rule. */
    @command(0x02)
    toggle(): void {}
}

/**
 * Time zone and network time settings of the display.
 */
@cluster(0x1407fc05)
export class ThirdRealityTimerZoneCluster {
    /** 0 to 23 for UTC-12 to UTC+11, 24 for Auto (set from the phone app or the network). */
    @constraint("0 to 24")
    @attribute(0x0000, uint8, writable)
    timeZone?: number;

    /** True while the display follows network time; false while it counts the local clock. */
    @attribute(0x0001, bool, writable)
    syncEnabled?: boolean;

    /** Whether the daylight saving time adjustment of the selected time zone is applied. */
    @attribute(0x0002, bool, writable)
    dstEnabled?: boolean;
}

/**
 * Radar presence detection settings.
 */
@cluster(0x1407fc06)
export class ThirdRealityRadarSensitivityCluster {
    /** Overall sensitivity preset, 1 (low) to 6 (high). Changed values override it. */
    @constraint("1 to 6")
    @attribute(0xf002, uint8, writable)
    sensitivityLevel?: number;

    /** Motion detection sensitivity, 0 (least sensitive) to 20 (most sensitive). */
    @constraint("0 to 20")
    @attribute(0xf004, uint8, writable)
    motionSensitivity?: number;

    /** Presence detection sensitivity, 0 (least sensitive) to 20 (most sensitive). */
    @constraint("0 to 20")
    @attribute(0xf005, uint8, writable)
    presenceSensitivity?: number;

    /** Absence confirmation level, 1 (fastest) to 4. */
    @constraint("1 to 4")
    @attribute(0xf006, uint8, writable)
    exitPresence?: number;
}

/**
 * Input to the {@link ThirdRealityTimerCluster.setTimer} command.
 */
class SetTimerRequest {
    @field(0x0, elapsedS, mandatory)
    newTime!: number;
}

/**
 * Input to the {@link ThirdRealityTimerCluster.addTime} command.
 */
class AddTimeRequest {
    @field(0x0, elapsedS, mandatory)
    additionalTime!: number;
}

/**
 * Countdown timer of the device.
 */
@cluster(0x1407fc07)
export class ThirdRealityTimerCluster {
    /** Timer duration of the last setTimer or addTime command, in seconds. */
    @attribute(0x0000, elapsedS)
    setTime?: number;

    /** Remaining time in seconds. */
    @attribute(0x0001, elapsedS)
    timeRemaining?: number;

    /** Enum8: 0 Running, 1 Paused, 2 Expired, 3 Ready. */
    @attribute(0x0002, uint8)
    timerState?: number;

    /** Sets the timer to a new duration, in seconds. */
    @command(0x00, SetTimerRequest)
    setTimer(_request: SetTimerRequest): void {}

    /** Adds time to the set or running timer, in seconds. */
    @command(0x02, AddTimeRequest)
    addTime(_request: AddTimeRequest): void {}
}
