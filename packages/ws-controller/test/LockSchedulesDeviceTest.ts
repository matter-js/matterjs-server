/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ClientNode, Endpoint, EndpointNumber, NetworkClient, Seconds, ServerNode } from "@matter/main";
import { DoorLock } from "@matter/main/clusters/door-lock";
import { DoorLockClient, DoorLockServer } from "@matter/node/behaviors/door-lock";
import { DoorLockDevice } from "@matter/node/devices/door-lock";
import { FabricManager, SustainedSubscription } from "@matter/protocol";
import { CameraControllerEndpoint, ControllerCommandHandler } from "../src/controller/ControllerCommandHandler.js";
import { LockSchedules } from "../src/lock/lockSchedules.js";
import { MatterLockDeviceIo } from "../src/lock/MatterLockDeviceIo.js";
import { ServerError, ServerErrorCode } from "../src/types/WebSocketMessageTypes.js";
import { TestSite } from "./support/ControllerSite.js";

const LockServer = DoorLockServer.with("User", "PinCredential", "WeekDayAccessSchedules", "HolidaySchedules");

describe("LockSchedules against a simulated lock", () => {
    let site: TestSite;
    let controller: ServerNode;
    let schedules: LockSchedules;
    let peer: ClientNode;
    let target: { node_id: number; endpoint_id: number };
    let commandHandler: ControllerCommandHandler;

    beforeEach(async () => {
        MockTime.reset();
        site = new TestSite();
        let device: ServerNode;
        ({ controller, device } = await site.startPairWith(node =>
            node.add(DoorLockDevice.with(LockServer), {
                id: "lock",
                doorLock: {
                    lockState: DoorLock.LockState.Locked,
                    lockType: DoorLock.LockType.DeadBolt,
                    actuatorEnabled: true,
                    operatingMode: DoorLock.OperatingMode.Normal,
                    numberOfTotalUsersSupported: 4,
                    numberOfPinUsersSupported: 4,
                    numberOfCredentialsSupportedPerUser: 1,
                    numberOfWeekDaySchedulesSupportedPerUser: 2,
                    numberOfHolidaySchedulesSupported: 3,
                    minPinCodeLength: 4,
                    maxPinCodeLength: 8,
                    wrongCodeEntryLimit: 5,
                    userCodeTemporaryDisableTime: 10,
                },
            }),
        ));
        await site.commission(controller, device);
        peer = controller.peers.commissioned[0];
        expect(peer).not.undefined;

        commandHandler = new ControllerCommandHandler(
            {
                node: controller,
                fabricIndex: controller.env.get(FabricManager).fabrics[0].fabricIndex,
                otaProvider: undefined,
                webRtcRequestor: await controller.add(
                    new Endpoint(CameraControllerEndpoint, { id: "camera-controller" }),
                ),
            },
            { bleEnabled: false, bleProxyEnabled: false, otaEnabled: false },
        );
        await MockTime.resolve(commandHandler.initializeNodes(), { macrotasks: true });
        const subscription = peer.behaviors.internalsOf(NetworkClient).activeSubscription;
        expect(subscription).not.undefined;
        await MockTime.resolve((subscription as SustainedSubscription).active);

        schedules = new LockSchedules(new MatterLockDeviceIo(commandHandler));
        target = { node_id: Number(peer.peerAddress?.nodeId), endpoint_id: lockEndpoint() };
    });

    afterEach(async () => {
        await MockTime.resolve(commandHandler.close(), { macrotasks: true });
        await site.close();
    });

    function lockEndpoint(): number {
        for (const endpoint of peer.endpoints) {
            if (endpoint.behaviors.has(DoorLockClient)) return endpoint.number;
        }
        throw new Error("the peer exposes no Door Lock endpoint");
    }

    function run<T>(promise: Promise<T>): Promise<T> {
        return MockTime.resolve(promise, { macrotasks: true });
    }

    it("reports the lock's features and capacities", async () => {
        expect(await schedules.handle("lock_get_schedule_capabilities", target)).to.deep.equal({
            total_users: 4,
            week_day: { supported: true, per_user: 2 },
            year_day: { supported: false, per_user: null },
            holiday: { supported: true, total: 3 },
        });
    });

    it("refuses a year day schedule with error 107 from the real feature map", async () => {
        const error = await run(
            schedules.handle("lock_get_year_day_schedule", { ...target, user_index: 1, year_day_index: 1 }),
        ).then(
            () => undefined,
            (thrown: unknown) => thrown,
        );
        expect(error).instanceOf(ServerError);
        expect((error as ServerError).code).equal(ServerErrorCode.LockScheduleNotSupported);
    });

    it("sets, reads and clears a week day schedule", async () => {
        // SetUser is a timed command (§ 5.2.10.32).
        await run(
            commandHandler.invokeCommand(
                peer,
                {
                    endpoint: EndpointNumber(target.endpoint_id),
                    cluster: DoorLock,
                    command: "setUser",
                    fields: {
                        operationType: DoorLock.DataOperationType.Add,
                        userIndex: 1,
                        userName: null,
                        userUniqueId: null,
                        userStatus: null,
                        userType: null,
                        credentialRule: null,
                    },
                },
                { timed: true, timeout: Seconds(10) },
            ),
        );
        const key = { ...target, user_index: 1, week_day_index: 1 };
        await run(
            schedules.handle("lock_set_week_day_schedule", {
                ...key,
                days: ["saturday", "sunday"],
                start: "09:15",
                end: "18:00",
            }),
        );
        expect(await run(schedules.handle("lock_get_week_day_schedule", key))).deep.equal({
            user_index: 1,
            week_day_index: 1,
            days: ["saturday", "sunday"],
            start: "09:15",
            end: "18:00",
        });

        await run(schedules.handle("lock_clear_week_day_schedule", { ...key, week_day_index: "all" }));
        expect(await run(schedules.handle("lock_get_week_day_schedule", key))).equal(null);
    });

    it("sets and reads a holiday schedule in local time", async () => {
        const key = { ...target, holiday_index: 2 };
        await run(
            schedules.handle("lock_set_holiday_schedule", {
                ...key,
                start: "2026-12-24T00:00:00",
                end: "2027-01-01T23:30:00",
                operating_mode: "vacation",
            }),
        );
        expect(await run(schedules.handle("lock_get_holiday_schedule", key))).deep.equal({
            holiday_index: 2,
            start: "2026-12-24T00:00:00",
            end: "2027-01-01T23:30:00",
            operating_mode: "vacation",
        });
        expect(await run(schedules.handle("lock_get_holiday_schedule", { ...target, holiday_index: 1 }))).equal(null);
    });
});
