/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { attribute, bool, cluster, enum8, nullable, uint8, uint32, writable } from "@matter/main/model";

// Vendor clusters of the Zimi Smarter Switch (SMSW1/2/4/6) and Smarter Power Point (SMPP), vendor 0x1522 / 5410.
// Names and types follow the device firmware's cluster definitions; verified on an SMSW6 with firmware 1.0.1+93.
// Left out on purpose: statusIdleOff (0x0000) has no effect in current firmware; operatingHours (0x0005),
// commissionedHours (0x0006) and brightness (0x0011) are read-only diagnostics.

/** {@link ZimiSenoaCluster.ledMode} values. */
const enum ZimiLedMode {
    /** Follows the room light, between minBrightness and maxBrightness. */
    Ambient = 0,
    Fixed = 1,
}

/**
 * Device-wide button and keypad settings, on the root endpoint.
 */
@cluster(0x1522fc00)
export class ZimiSenoaCluster {
    /** Keypad dims to proxIdleBrightness while nothing is detected nearby. */
    @attribute(0x0001, bool, writable)
    proxEnable?: boolean;

    /** Percent. */
    @attribute(0x0002, uint8, writable)
    proxIdleBrightness?: number;

    /** See {@link ZimiLedMode}. */
    @attribute(0x0010, enum8, writable)
    ledMode?: ZimiLedMode;

    /** Button brightness in a dark room, percent. */
    @attribute(0x0012, uint8, writable)
    minBrightness?: number;

    /** Button brightness in a bright room, percent. */
    @attribute(0x0013, uint8, writable)
    maxBrightness?: number;

    /** Index into the device's color palette. */
    @attribute(0x0020, uint8, writable)
    onColor?: number;

    /** How much white is blended into the on color; 0 = none. */
    @attribute(0x0021, uint8, writable)
    onSoftTone?: number;

    /** Index into the device's color palette. */
    @attribute(0x0022, uint8, writable)
    offColor?: number;

    /** How much white is blended into the off color; 0 = none. */
    @attribute(0x0023, uint8, writable)
    offSoftTone?: number;
}

/**
 * Settings of one output or button, on its endpoint. A null color or soft tone uses the device-wide value of
 * {@link ZimiSenoaCluster}.
 */
@cluster(0x1522fc01)
export class ZimiSwitchCluster {
    /** Child lock: the button cannot switch the output on. Switching off and Matter commands still work. */
    @attribute(0x0010, bool, writable)
    powerLockEnable?: boolean;

    @attribute(0x0011, bool, writable)
    autoOffEnable?: boolean;

    /** Seconds after the output was switched on, 1 to 86400. */
    @attribute(0x0012, uint32, writable)
    autoOffTimeSecond?: number;

    @attribute(0x0020, uint8, writable, nullable)
    onColor?: number | null;

    @attribute(0x0021, uint8, writable, nullable)
    onSoftTone?: number | null;

    @attribute(0x0022, uint8, writable, nullable)
    offColor?: number | null;

    @attribute(0x0023, uint8, writable, nullable)
    offSoftTone?: number | null;
}
