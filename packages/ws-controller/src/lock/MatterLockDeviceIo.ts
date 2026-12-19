/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EndpointNumber, NodeId } from "@matter/main";
import { DoorLock } from "@matter/main/clusters/door-lock";
import type { Specifier } from "@matter/main/protocol";
import { DoorLockClient } from "@matter/node/behaviors/door-lock";
import type { ControllerCommandHandler } from "../controller/ControllerCommandHandler.js";
import type { DoorLockScheduleCommand, LockDeviceIo, LockState } from "./lockSchedules.js";

function countOf(value: unknown): number | undefined {
    return typeof value === "number" ? value : undefined;
}

export class MatterLockDeviceIo implements LockDeviceIo {
    readonly #handler: ControllerCommandHandler;

    constructor(handler: ControllerCommandHandler) {
        this.#handler = handler;
    }

    readLockState(nodeId: NodeId, endpointId: EndpointNumber): LockState | undefined {
        const { endpoints } = this.#handler.getNode(nodeId);
        if (!endpoints.has(endpointId)) return undefined;
        const endpoint = endpoints.for(endpointId);
        if (!endpoint.behaviors.has(DoorLockClient)) return undefined;
        // `stateOf` does not carry global attributes such as the feature map.
        const features = endpoint.globalsOf(DoorLockClient).featureMap;
        // Feature-gated attributes are not in the client state type of the base cluster.
        const state = endpoint.stateOf(DoorLockClient) as Record<string, unknown>;
        return {
            features: {
                weekDayAccessSchedules: features.weekDayAccessSchedules === true,
                yearDayAccessSchedules: features.yearDayAccessSchedules === true,
                holidaySchedules: features.holidaySchedules === true,
            },
            numberOfTotalUsersSupported: countOf(state.numberOfTotalUsersSupported),
            numberOfWeekDaySchedulesSupportedPerUser: countOf(state.numberOfWeekDaySchedulesSupportedPerUser),
            numberOfYearDaySchedulesSupportedPerUser: countOf(state.numberOfYearDaySchedulesSupportedPerUser),
            numberOfHolidaySchedulesSupported: countOf(state.numberOfHolidaySchedulesSupported),
        };
    }

    async invoke(
        nodeId: NodeId,
        endpointId: EndpointNumber,
        command: DoorLockScheduleCommand,
        fields: Record<string, unknown>,
    ): Promise<unknown> {
        // Widened: the command name is a runtime string validated by LockSchedules.
        const cluster: Specifier.ClusterLike = DoorLock;
        return this.#handler.invokeCommand(this.#handler.getNode(nodeId), {
            endpoint: endpointId,
            cluster,
            command,
            fields,
        });
    }
}
