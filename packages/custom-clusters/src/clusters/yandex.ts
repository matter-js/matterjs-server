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
    field,
    listOf,
    mandatory,
    string,
    uint8,
    uint16,
    uint32,
    writable,
} from "@matter/main/model";
import { constraint } from "../model-helpers.js";

// Field names are descriptive; verified on YNDX-00556 (firmware 39).
class YandexSequenceHs {
    @field(0x0, uint8, mandatory)
    hue!: number;

    @field(0x1, uint8, mandatory)
    saturation!: number;
}

class YandexSequenceStep {
    @field(0x0, uint32, mandatory)
    transitionMs!: number;

    @field(0x1, uint32, mandatory)
    holdMs!: number;

    @field(0x2, uint8, mandatory)
    brightness!: number;

    @field(0x3, uint16)
    colorTemperatureMireds?: number;

    @field(0x4, YandexSequenceHs)
    hs?: YandexSequenceHs;
}

class YandexSequence {
    // The tested firmware accepts 16 steps but rejects 17.
    @field(0x0, listOf(YandexSequenceStep), mandatory, constraint("1 to 16"))
    steps!: YandexSequenceStep[];
}

class YandexStartSequenceRequest {
    @field(0x0, string, mandatory)
    sequenceId!: string;

    @field(0x1, YandexSequence, mandatory)
    sequence!: YandexSequence;
}

class YandexStopSequenceRequest {
    @field(0x0, string, mandatory)
    sequenceId!: string;
}

@cluster(0x140afc04)
export class YandexLightSequenceCluster {
    @attribute(0x140a0000, string, writable)
    sequenceId?: string;

    // Attribute 0x140a0001 is listed by the device but its type is unknown.
    @attribute(0x140a0002, bool)
    sequenceEnabled?: boolean;

    @attribute(0x140a0003, bool)
    sequencePlaying?: boolean;

    @command(0x140a0001, YandexStartSequenceRequest)
    startSequence(_request: YandexStartSequenceRequest): void {}

    @command(0x140a0002, YandexStopSequenceRequest)
    stopSequence(_request: YandexStopSequenceRequest): void {}
}
