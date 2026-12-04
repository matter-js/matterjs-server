/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Seconds } from "@matter/general";
import { ClientNode, ClusterBehavior, NetworkClient, NodeId, ObserverGroup, ServerNode, Timestamp } from "@matter/main";
import { BooleanState, OnOff } from "@matter/main/clusters";
import { FeatureMap, Matter } from "@matter/main/model";
import { EndpointNumber, EventNumber } from "@matter/main/types";
import { ChangeNotificationService } from "@matter/node";
import { BooleanStateServer } from "@matter/node/behaviors/boolean-state";
import { DescriptorServer } from "@matter/node/behaviors/descriptor";
import { OnOffServer } from "@matter/node/behaviors/on-off";
import { OnOffLightDevice } from "@matter/node/devices/on-off-light";
import { SustainedSubscription } from "@matter/protocol";
import { AttributeChange, attributeIdOf, EventChange, PeerChangeBus } from "../src/controller/PeerChangeBus.js";
import { applyAutoSubscribe, PeerSettingsRepairMarker, repairRestoredPeers } from "../src/controller/restoredPeers.js";
import { TestSite } from "./support/ControllerSite.js";

describe("PeerChangeBus", () => {
    let site: TestSite;
    let controller: ServerNode;
    let device: ServerNode;
    let light: Awaited<ReturnType<TestSite["startPair"]>>["light"];
    let bus: PeerChangeBus;
    let attributes: Array<[NodeId, AttributeChange]>;
    let events: Array<[NodeId, EventChange]>;
    let removedEndpoints: Array<[NodeId, number]>;
    let reportingStarted: NodeId[];

    beforeEach(async () => {
        MockTime.reset();
        attributes = [];
        events = [];
        removedEndpoints = [];
        reportingStarted = [];

        site = new TestSite();
        ({ controller, device, light } = await site.startPair());

        bus = new PeerChangeBus(controller);
        bus.events.attributeChanged.on((nodeId, change) => {
            attributes.push([nodeId, change]);
        });
        bus.events.eventTriggered.on((nodeId, change) => {
            events.push([nodeId, change]);
        });
        bus.events.endpointRemoved.on((nodeId, endpointId) => {
            removedEndpoints.push([nodeId, endpointId]);
        });
        bus.events.reportingStarted.on(nodeId => {
            reportingStarted.push(nodeId);
        });
    });

    afterEach(async () => {
        bus.close();
        await site.close();
    });

    function peer(): ClientNode {
        const commissioned = controller.peers.commissioned[0];
        expect(commissioned).not.undefined;
        return commissioned;
    }

    async function awaitSubscribed() {
        const subscription = peer().behaviors.internalsOf(NetworkClient).activeSubscription;
        expect(subscription).not.undefined;
        await MockTime.resolve((subscription as SustainedSubscription).active);
    }

    /**
     * Turns the light on and resolves once the resulting report has travelled to the controller.
     * Switching on also reports `globalSceneControl`, so the wanted attribute is selected explicitly
     * rather than by report order.
     */
    async function turnLightOnAndAwaitReport() {
        const observers = new ObserverGroup();
        const reported = new Promise<[NodeId, AttributeChange]>(resolve => {
            observers.on(bus.events.attributeChanged, (nodeId, change) => {
                if (change.path.clusterId === OnOff.id && change.path.attributeId === OnOff.attributes.onOff.id) {
                    resolve([nodeId, change]);
                }
            });
        });
        try {
            await light.act(agent => agent.get(OnOffServer).on());
            return await MockTime.resolve(reported, { macrotasks: true });
        } finally {
            observers.close();
        }
    }

    it("reports nothing for the seeding read that commissioning triggers", async () => {
        await site.commission(controller, device);

        expect(attributes.length).equals(0);
        expect(events.length).equals(0);
    });

    it("routes a peer's attribute change to that peer's node id once subscribed", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        attributes.length = 0;

        const [nodeId, change] = await turnLightOnAndAwaitReport();

        expect(nodeId).equals(peer().peerAddress?.nodeId);
        expect(change.path.endpointId).equals(light.number);
        expect(change.path.attributeId).equals(OnOff.attributes.onOff.id);
        expect(change.value).equals(true);
    });

    it("reports a FeatureMap change, which matter.js keeps out of the cluster's attribute map", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        attributes.length = 0;

        const observers = new ObserverGroup();
        const reported = new Promise<AttributeChange>(resolve => {
            observers.on(bus.events.attributeChanged, (_nodeId, change) => {
                if (change.path.clusterId === OnOff.id && change.path.attributeId === FeatureMap.id) {
                    resolve(change);
                }
            });
        });
        try {
            // OnOffLightDevice defaults to OnOff with the Lighting feature; plain OnOffServer has none.
            const { endpoints } = await site.restartDevice(device, restarted =>
                restarted.add(OnOffLightDevice.with(BooleanStateServer, OnOffServer), { id: "light" }),
            );
            const change = await MockTime.resolve(reported, { macrotasks: true });
            expect(change.path.endpointId).equals(endpoints.number);
            expect(change.value).deep.equals({ lighting: false, deadFrontBehavior: false, offOnly: false });
        } finally {
            observers.close();
        }
    });

    it("routes a change on an endpoint that reports the Root Node device type to its peer", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();

        const observers = new ObserverGroup();
        const reported = new Promise<[NodeId, AttributeChange]>(resolve => {
            observers.on(bus.events.attributeChanged, (nodeId, change) => {
                if (
                    change.path.clusterId === OnOff.id &&
                    change.path.attributeId === OnOff.attributes.onOff.id &&
                    change.value === true
                ) {
                    resolve([nodeId, change]);
                }
            });
        });
        try {
            // A new endpoint number: matter.js keeps a type it already knows, so endpoint 1 would stay a light.
            const { endpoints: rootTypedLight } = await site.restartDevice(device, async restarted => {
                await restarted.add(OnOffLightDevice.with(BooleanStateServer, OnOffServer), { id: "light" });
                return restarted.add(OnOffLightDevice.with(BooleanStateServer, OnOffServer, DescriptorServer), {
                    id: "root-typed-light",
                    descriptor: { deviceTypeList: [{ deviceType: ServerNode.RootEndpoint.deviceType, revision: 3 }] },
                });
            });
            await rootTypedLight.act(agent => agent.get(OnOffServer).on());
            const [nodeId, change] = await MockTime.resolve(reported, { macrotasks: true });
            expect(nodeId).equals(peer().peerAddress?.nodeId);
            expect(change.path.endpointId).equals(rootTypedLight.number);
            const peerLight = [...peer().parts].find(part => part.number === rootTypedLight.number);
            expect(peerLight?.type.deviceType).equals(ServerNode.RootEndpoint.deviceType);
        } finally {
            observers.close();
        }
    });

    it("still delivers a change to later observers when a consumer of the bus throws", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        let threw = false;
        bus.events.attributeChanged.on(() => {
            threw = true;
            throw new Error("consumer failed");
        });

        const observers = new ObserverGroup();
        const seen = new Promise<void>(resolve => {
            observers.on(controller.env.get(ChangeNotificationService).change, change => {
                if (change.kind === "update" && change.endpoint.number === light.number) {
                    resolve();
                }
            });
        });
        try {
            await light.act(agent => agent.get(OnOffServer).on());
            await MockTime.resolve(seen, { macrotasks: true });
        } finally {
            observers.close();
        }
        expect(threw).true;
    });

    it("ignores changes on the controller's own endpoints", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        attributes.length = 0;

        await controller.set({ basicInformation: { nodeLabel: "renamed" } });

        // The peer report is a barrier: once it has arrived, any controller-owned change would have too.
        await turnLightOnAndAwaitReport();

        const peerNodeId = peer().peerAddress?.nodeId;
        expect(attributes.length).greaterThan(0);
        expect(attributes.every(([nodeId]) => nodeId === peerNodeId)).true;
    });

    it("reports an event from a peer with the path the wire format needs", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();

        const reported = new Promise<[NodeId, EventChange]>(resolve => {
            bus.events.eventTriggered.on((nodeId, change) => {
                if (change.path.clusterId === BooleanState.id) {
                    resolve([nodeId, change]);
                }
            });
        });
        await light.set({ booleanState: { stateValue: true } });

        const [nodeId, change] = await MockTime.resolve(reported, { macrotasks: true });
        expect(nodeId).equals(peer().peerAddress?.nodeId);
        expect(change.path.endpointId).equals(light.number);
        expect(change.path.eventId).equals(BooleanState.events.stateChange.id);
        expect(change.events.length).equals(1);
        expect(change.events[0].eventNumber).not.undefined;
        expect(change.events[0].epochTimestamp).not.undefined;
        expect(change.events[0].data).deep.equals({ stateValue: true });
    });

    it("forwards the timestamp matter.js resolved, on the clock the device used", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        const endpoint = peer().endpoints.for(EndpointNumber(light.number));
        const behavior = endpoint.behaviors.supported.booleanState;
        expect(ClusterBehavior.is(behavior)).equals(true);
        const event = Matter.clusters(BooleanState.id)?.events(BooleanState.events.stateChange.id);
        expect(event).not.undefined;
        if (behavior === undefined || event === undefined) {
            return;
        }
        const notifications = controller.env.get(ChangeNotificationService);
        const broadcast = (
            number: number,
            timestamp: number,
            timestampKind: ChangeNotificationService.TimestampKind,
            resolvedTimestamp: number | undefined,
        ) =>
            notifications.broadcastEvent(endpoint, behavior, event, {
                number: EventNumber(number),
                timestamp: Timestamp(timestamp),
                timestampKind,
                resolvedTimestamp,
                priority: 1,
                payload: { stateValue: true },
            });
        events.length = 0;

        broadcast(100, 1_000, "epoch", 1_000);
        broadcast(101, 4, "epoch-delta", 1_004);
        broadcast(102, 5_000, "system", 5_000);
        broadcast(103, 4, "system-delta", 5_004);
        broadcast(104, 4, "system-delta", undefined);

        expect(
            events.map(([, change]) => {
                const { epochTimestamp, systemTimestamp } = change.events[0];
                return { epochTimestamp, systemTimestamp };
            }),
        ).deep.equals([
            { epochTimestamp: 1_000, systemTimestamp: undefined },
            { epochTimestamp: 1_004, systemTimestamp: undefined },
            { epochTimestamp: undefined, systemTimestamp: 5_000 },
            { epochTimestamp: undefined, systemTimestamp: 5_004 },
            { epochTimestamp: undefined, systemTimestamp: undefined },
        ]);
    });

    it("reports one endpoint going away without latching the whole peer as torn down", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        const endpointId = EndpointNumber(light.number);
        expect(peer().endpoints.has(endpointId)).equals(true);
        removedEndpoints.length = 0;

        // `lifecycle.changed` bubbles, so a child endpoint going away reaches the peer's own observer.
        // Treating that as the peer tearing down swallows this removal and every later one.
        await MockTime.resolve(peer().endpoints.for(endpointId).close(), { macrotasks: true });

        expect(removedEndpoints.map(([, removed]) => removed)).deep.equals([light.number]);
    });

    it("announces once that a peer's changes are forwarded, not again when it resubscribes", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        expect(reportingStarted).deep.equals([peer().peerAddress?.nodeId]);

        const observers = new ObserverGroup();
        const statuses = new Array<boolean>();
        const resubscribed = new Promise<void>(resolve =>
            observers.on(peer().eventsOf(NetworkClient).subscriptionStatusChanged, isActive => {
                statuses.push(isActive);
                if (isActive) {
                    resolve();
                }
            }),
        );
        try {
            await MockTime.resolve(peer().set({ network: { autoSubscribe: false } }), { macrotasks: true });
            await MockTime.resolve(peer().set({ network: { autoSubscribe: true } }), { macrotasks: true });
            await MockTime.resolve(resubscribed, { macrotasks: true });
        } finally {
            observers.close();
        }
        expect(statuses).include(false);
        await turnLightOnAndAwaitReport();

        expect(reportingStarted.length).equals(1);
    });

    it("does not announce reporting for a peer already connected when it is watched", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        const lateBus = new PeerChangeBus(controller);
        const announced = new Array<NodeId>();
        lateBus.events.reportingStarted.on(nodeId => {
            announced.push(nodeId);
        });
        try {
            await turnLightOnAndAwaitReport();
            expect(announced).deep.equals([]);
        } finally {
            lateBus.close();
        }
    });

    it("does not report a removed node's endpoints as individual endpoint removals", async () => {
        await site.commission(controller, device);
        await awaitSubscribed();
        removedEndpoints.length = 0;

        await MockTime.resolve(peer().close(), { macrotasks: true });

        expect(removedEndpoints).deep.equals([]);
    });
});

describe("attributeIdOf", () => {
    const attributes = OnOff.Cluster.attributes;

    it("maps a schema property name to its attribute id", () => {
        expect(attributeIdOf(attributes, "onOff")).equals(OnOff.attributes.onOff.id);
    });

    it("maps a global attribute name, which the cluster's attribute map leaves out", () => {
        expect(attributeIdOf(attributes, "featureMap")).equals(FeatureMap.id);
    });

    it("maps the decimal key of an attribute the schema does not know", () => {
        expect(attributeIdOf(attributes, "4660")).equals(4660);
    });

    it("maps nothing for a name that only starts with digits", () => {
        expect(attributeIdOf(attributes, "2foo")).undefined;
    });

    it("maps nothing for digits with a leading zero, which matter.js never writes as an id key", () => {
        expect(attributeIdOf(attributes, "007")).undefined;
    });

    it("maps nothing for a name the schema does not know", () => {
        expect(attributeIdOf(attributes, "__version__")).undefined;
    });
});

describe("repairRestoredPeers", () => {
    let site: TestSite;
    let controller: ServerNode;
    let device: ServerNode;
    let marker: PeerSettingsRepairMarker & { repaired: string[]; markedFor: string[] };

    beforeEach(async () => {
        MockTime.reset();
        site = new TestSite();
        ({ controller, device } = await site.startPair());
        marker = {
            repaired: new Array<string>(),
            markedFor: new Array<string>(),
            hasRepairedPeerSettings(scope: string) {
                return this.repaired.includes(scope);
            },
            async markPeerSettingsRepaired(scope: string) {
                this.repaired.push(scope);
                this.markedFor.push(scope);
            },
        };
        await site.commission(controller, device);
    });

    afterEach(async () => {
        await site.close();
    });

    function peer(): ClientNode {
        const commissioned = controller.peers.commissioned[0];
        expect(commissioned).not.undefined;
        return commissioned;
    }

    it("re-enables a peer stored disabled and unsubscribed by an earlier version", async () => {
        await peer().set({ network: { autoSubscribe: false, isDisabled: true } });

        expect(await repairRestoredPeers(controller, "scope", marker)).equals(1);

        expect(peer().stateOf(NetworkClient).autoSubscribe).equals(true);
        expect(peer().stateOf(NetworkClient).isDisabled).equals(false);
        expect(marker.markedFor).deep.equals(["scope"]);
    });

    it("subscribes a peer that was stored enabled but unsubscribed", async () => {
        await peer().set({ network: { autoSubscribe: false } });

        expect(await repairRestoredPeers(controller, "scope", marker)).equals(1);

        expect(peer().stateOf(NetworkClient).autoSubscribe).equals(true);
    });

    it("clears subscription parameters pinned by an earlier version", async () => {
        await peer().set({ network: { defaultSubscription: { minIntervalFloor: Seconds(5) } } });

        expect(await repairRestoredPeers(controller, "scope", marker)).equals(1);

        expect(peer().stateOf(NetworkClient).defaultSubscription).equals(undefined);
    });

    it("leaves a peer stored by the current version alone", async () => {
        expect(await repairRestoredPeers(controller, "scope", marker)).equals(0);
        expect(marker.markedFor).deep.equals(["scope"]);
    });

    it("remembers every scope it repaired, so switching back does not repeat one", async () => {
        await peer().set({ network: { autoSubscribe: false, isDisabled: true } });

        expect(await repairRestoredPeers(controller, "scope-a", marker)).equals(1);
        await repairRestoredPeers(controller, "scope-b", marker);

        // Back to the first scope: a single-slot marker would have forgotten it and repaired again,
        // overwriting whatever the peer was set to since.
        await peer().set({ network: { isDisabled: true } });
        expect(await repairRestoredPeers(controller, "scope-a", marker)).equals(0);
        expect(peer().stateOf(NetworkClient).isDisabled).equals(true);
    });

    it("leaves a peer that is not commissioned alone", async () => {
        const uncommissioned = await controller.peers.forDescriptor({
            addresses: [{ type: "udp", ip: "10.10.10.99", port: 5540 }],
        });
        await uncommissioned.set({ network: { autoSubscribe: false } });

        expect(await repairRestoredPeers(controller, "scope", marker)).equals(0);

        expect(uncommissioned.stateOf(NetworkClient).autoSubscribe).equals(false);
    });

    it("does not run again for a scope it already repaired", async () => {
        await peer().set({ network: { autoSubscribe: false, isDisabled: true } });
        marker.repaired.push("scope");

        expect(await repairRestoredPeers(controller, "scope", marker)).equals(0);

        expect(peer().stateOf(NetworkClient).autoSubscribe).equals(false);
        expect(peer().stateOf(NetworkClient).isDisabled).equals(true);
        expect(marker.markedFor).deep.equals([]);
    });
});

describe("applyAutoSubscribe", () => {
    let site: TestSite;
    let controller: ServerNode;

    beforeEach(async () => {
        MockTime.reset();
        site = new TestSite();
        let device: ServerNode;
        ({ controller, device } = await site.startPair());
        await site.commission(controller, device);
    });

    afterEach(async () => {
        await site.close();
    });

    it("rewrites only the peers whose setting differs, and counts them", async () => {
        const [peer] = controller.peers.commissioned;
        expect(peer.stateOf(NetworkClient).autoSubscribe).equals(true);

        expect(await applyAutoSubscribe(controller, false)).equals(1);
        expect(peer.stateOf(NetworkClient).autoSubscribe).equals(false);

        expect(await applyAutoSubscribe(controller, false)).equals(0);
        expect(await applyAutoSubscribe(controller, true)).equals(1);
        expect(peer.stateOf(NetworkClient).autoSubscribe).equals(true);
    });

    it("leaves a peer that is not commissioned alone", async () => {
        const uncommissioned = await controller.peers.forDescriptor({
            addresses: [{ type: "udp", ip: "10.10.10.99", port: 5540 }],
        });
        await uncommissioned.set({ network: { autoSubscribe: true } });

        expect(await applyAutoSubscribe(controller, false)).equals(1);

        expect(uncommissioned.stateOf(NetworkClient).autoSubscribe).equals(true);
    });
});
