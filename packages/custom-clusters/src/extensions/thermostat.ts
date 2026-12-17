/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Thermostat } from "@matter/main/clusters/thermostat";
import { FieldModel } from "@matter/main/model";
import { clusterExtension } from "./extension.js";

/**
 * Manufacturer-specific extensions of all vendors to the standard Thermostat cluster.
 *
 * Apple (vendor ID 0x1349/4937): attributes backing Apple Home's Adaptive Temperature feature (iOS 26+), as exposed
 * by HomeKit-bridged thermostats (for example via home-assistant-matter-hub). Apple has not published these
 * attributes; names and the "inferred"/"unobserved" notes below follow a community reverse-engineering write-up,
 * not a specification, so treat anything marked that way as a best guess rather than a documented contract. A few
 * names were since confirmed by watching a tested thermostat live while driving it from Apple Home; those have an
 * attribute-level comment saying so.
 */
clusterExtension(
    Thermostat.id,
    [
        {
            id: 0x13490002,
            name: "AppleAdaptiveTemperatureEnabled",
            type: "bool",
            access: "RW VO",
            quality: "N",
            default: true,
            details: "Master enable/disable toggle for Adaptive Temperature; persisted across restarts.",
        },
        {
            id: 0x13490009,
            name: "AppleScheduledPresetHandle",
            type: "octstr",
            access: "R V",
            quality: "X N",
            default: null,
            details:
                "Handle of the preset Adaptive Temperature is currently scheduling toward. Stays set during a manual hold, unlike the standard ActivePresetHandle.",
        },
        {
            id: 0x1349000a,
            name: "AppleNextScheduledPresetHandle",
            type: "octstr",
            access: "R V",
            quality: "X",
            default: null,
            // Inferred, not observed: never seen populated, so its role in pre-conditioning/lookahead is unconfirmed.
            details: "Handle of a next/secondary scheduled preset (inferred; unconfirmed on the wire).",
        },
        {
            id: 0x1349000b,
            name: "AppleScheduledPresetHoldExpiry",
            type: "epoch-s",
            access: "R V",
            quality: "X N",
            default: null,
            details:
                "Expiry of the current scheduled-preset hold, as set by the device's preset-activation command (0x134900f3).",
        },
        {
            id: 0x1349000c,
            name: "AppleManualHoldState",
            type: "uint8",
            access: "R V",
            quality: "X",
            default: null,
            // Confirmed live on a tested thermostat: 2 alongside TemperatureSetpointHold (0x0023) on, null once it ends;
            // a timed hold's expiry is in the standard SetpointHoldExpiryTimestamp (0x0052), not here.
            details: "Null while following the schedule; observed as 2 while a manual hold is active.",
        },
        {
            id: 0x1349000d,
            name: "AppleAdaptiveTemperatureVersion",
            type: "uint8",
            access: "R V",
            quality: "X",
            default: null,
            details: "Adaptive Temperature feature/capability version; observed as 1 or null.",
        },
        {
            id: 0x1349000e,
            name: "AppleAutoResumeToSchedule",
            type: "bool",
            access: "RW VO",
            quality: "N",
            default: true,
            details:
                'True while following the schedule or in a "resume at next event" hold; false during a timed or indefinite hold. Write access is unconfirmed.',
        },
        {
            id: 0x1349000f,
            name: "AppleLastPresetChangeReason",
            type: "uint8",
            access: "R V",
            quality: "X",
            default: null,
            details:
                "Reason code of the last preset change, or null; the next Apple event 0x13490000 reports the same value in field 0. Observed values are 1, 3 and 5; their meanings are unconfirmed.",
        },
        {
            id: 0x13490010,
            name: "ApplePresetParticipationList",
            type: "list",
            access: "RW VO",
            quality: "T N",
            details:
                "Per-preset Adaptive Temperature participation; written as one atomic replace (AtomicRequest BeginWrite/Write/CommitWrite). An entry's enabled field is true while its preset takes part, e.g. Apple Home's Sleep mode toggle.",
            children: [new FieldModel({ name: "entry", type: "ApplePresetParticipationStruct" })],
        },
        {
            id: 0x13490011,
            name: "AppleAdaptiveTemperatureState",
            type: "AppleAdaptiveTemperatureStateStruct",
            access: "RW VO",
            quality: "N",
            details:
                "Readiness/state struct written right after ApplePresetParticipationList when enabling the feature; subfield semantics and write access are unconfirmed.",
        },
        {
            id: 0x13490012,
            name: "AppleAllowSystemModeChange",
            type: "bool",
            access: "RW VO",
            quality: "N",
            default: false,
            // Confirmed live on a tested thermostat by toggling the Apple Home option.
            details: 'Apple Home\'s "Change thermostat mode" Adaptive Temperature option: true while it is enabled.',
        },
        {
            id: 0x13490013,
            name: "AppleArrivalPredictionDisabled",
            type: "bool",
            access: "RW VO",
            quality: "N",
            default: false,
            // Confirmed live on a tested thermostat by toggling the Apple Home option.
            details: 'Apple Home\'s "Arrival prediction" Adaptive Temperature option: true while it is disabled.',
        },
    ],
    [],
    [
        {
            name: "ApplePresetParticipationStruct",
            type: "struct",
            children: [
                new FieldModel({ id: 0, name: "presetHandle", type: "octstr", conformance: "M" }),
                // Same values as the standard SystemMode; only 1 (Auto), 3 (Cool) and 4 (Heat) observed.
                new FieldModel({ id: 1, name: "systemMode", type: "uint8", conformance: "M" }),
                new FieldModel({ id: 2, name: "enabled", type: "bool", conformance: "M" }),
            ],
        },
        {
            name: "AppleAdaptiveTemperatureStateStruct",
            type: "struct",
            children: [
                new FieldModel({ id: 0, name: "field0", type: "bool", conformance: "M" }),
                new FieldModel({ id: 1, name: "field1", type: "uint8", conformance: "O", quality: "X" }),
            ],
        },
    ],
);
