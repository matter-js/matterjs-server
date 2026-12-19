/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { NodeId, SoftwareUpdateInfo, SoftwareUpdateManager } from "@matter/main";
import { PeerAddress } from "@matter/main/protocol";
import { VendorId } from "@matter/main/types";
import { ServerError, ServerErrorCode } from "../src/types/WebSocketMessageTypes.js";
import { HandlerSite, NODE_ID } from "./support/HandlerSite.js";

const UPDATE: SoftwareUpdateInfo = {
    vendorId: VendorId(0xfff1),
    productId: 0x8000,
    softwareVersion: 2,
    softwareVersionString: "2.0",
    source: "local",
};

const OTHER_NODE_ID = NodeId(999n);

describe("OTA update events", () => {
    let site: HandlerSite;
    let offered: SoftwareUpdateInfo[];
    let queries: number;
    let restoreQueryUpdates: () => void;

    beforeEach(async () => {
        site = new HandlerSite();
        offered = [UPDATE];
        queries = 0;
        const queryUpdates = SoftwareUpdateManager.prototype.queryUpdates;
        SoftwareUpdateManager.prototype.queryUpdates = async ({ peerToCheck } = {}) => {
            queries++;
            return offered.map(info => ({ peerAddress: peerToCheck!.peerAddress!, info }));
        };
        restoreQueryUpdates = () => {
            SoftwareUpdateManager.prototype.queryUpdates = queryUpdates;
        };
        await site.startDevice();
        await site.startController(true, { otaEnabled: true });
        await site.commission();
    });

    afterEach(async () => {
        restoreQueryUpdates();
        await site.close();
    });

    async function checkNodeUpdate(nodeId = NODE_ID) {
        return MockTime.resolve(site.handler.checkNodeUpdate(nodeId), { macrotasks: true });
    }

    async function updateEvents() {
        return site.controller.otaProvider!.act(agent => agent.get(SoftwareUpdateManager).events);
    }

    it("forgets the cached update of a node whose update failed", async () => {
        expect((await checkNodeUpdate())?.software_version).equals(2);
        offered = [];
        expect((await checkNodeUpdate())?.software_version).equals(2);
        expect(queries).equals(1);

        (await updateEvents()).updateFailed.emit(site.peer.peerAddress!);

        expect(await checkNodeUpdate()).equals(null);
        expect(queries).equals(2);
    });

    it("keeps the cached update of other nodes", async () => {
        const events = await updateEvents();
        const { fabricIndex } = site.peer.peerAddress!;
        events.updateAvailable.emit(PeerAddress({ fabricIndex, nodeId: OTHER_NODE_ID }), UPDATE);

        events.updateFailed.emit(site.peer.peerAddress!);

        expect((await checkNodeUpdate(OTHER_NODE_ID))?.software_version).equals(2);
        expect(queries).equals(0);
    });

    async function updateError(update: Promise<unknown>) {
        const error = await MockTime.resolve(
            update.then(
                () => undefined,
                (error: unknown) => error,
            ),
            { macrotasks: true },
        );
        expect(error).instanceOf(ServerError);
        expect(error instanceof ServerError && error.code).equals(ServerErrorCode.UpdateError);
        return error instanceof ServerError ? error.message : "";
    }

    describe("when the node is disabled", () => {
        const { hasConsent, removeConsent, forceUpdate } = SoftwareUpdateManager.prototype;
        let forced: PeerAddress[];

        beforeEach(() => {
            forced = new Array<PeerAddress>();
            SoftwareUpdateManager.prototype.forceUpdate = async peerAddress => {
                forced.push(peerAddress);
            };
        });

        afterEach(() => {
            SoftwareUpdateManager.prototype.hasConsent = hasConsent;
            SoftwareUpdateManager.prototype.removeConsent = removeConsent;
            SoftwareUpdateManager.prototype.forceUpdate = forceUpdate;
        });

        async function disable() {
            await MockTime.resolve(site.handler.setNodeEnabled(NODE_ID, false), { macrotasks: true });
            expect(site.handler.getNodeDetails(NODE_ID).disabled).equals(true);
        }

        it("cancels its pending update", async () => {
            const cancelled = new Array<{ peer: PeerAddress; disabled?: boolean }>();
            SoftwareUpdateManager.prototype.hasConsent = () => true;
            SoftwareUpdateManager.prototype.removeConsent = async peer => {
                cancelled.push({ peer, disabled: site.handler.getNodeDetails(NODE_ID).disabled });
            };

            await disable();

            expect(cancelled.map(({ peer, disabled }) => [peer.nodeId, disabled])).deep.equals([[NODE_ID, true]]);
        });

        it("refuses an update and says that the node is disabled", async () => {
            await checkNodeUpdate();
            await disable();

            const message = await updateError(site.handler.updateNode(NODE_ID, UPDATE.softwareVersion));

            expect(message).contains("is disabled");
            expect(forced).deep.equals([]);
        });

        it("refuses an update when the node is being disabled during the update lookup", async () => {
            let release = () => {};
            const released = new Promise<void>(resolve => (release = resolve));
            let disabling: Promise<void> | undefined;
            SoftwareUpdateManager.prototype.queryUpdates = async ({ peerToCheck } = {}) => {
                await new Promise<void>(entered => {
                    disabling = site.handler.setNodeEnabled(NODE_ID, false, async () => {
                        entered();
                        await released;
                    });
                });
                return [{ peerAddress: peerToCheck!.peerAddress!, info: UPDATE }];
            };

            const message = await updateError(site.handler.updateNode(NODE_ID, UPDATE.softwareVersion));
            release();
            await MockTime.resolve(disabling ?? Promise.resolve(), { macrotasks: true });

            expect(message).contains("is being disabled");
            expect(forced).deep.equals([]);
        });

        it("disables it although the update cannot be cancelled", async () => {
            SoftwareUpdateManager.prototype.hasConsent = () => true;
            SoftwareUpdateManager.prototype.removeConsent = async () => {
                throw new Error("cancel failed");
            };

            await disable();
        });
    });

    it("reports an update the node cannot take as an update error", async () => {
        await checkNodeUpdate();

        await updateError(site.handler.updateNode(NODE_ID, UPDATE.softwareVersion));
    });
});
