/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { PowerSource } from "@matter/main/clusters";
import { AttributeList } from "@matter/main/model";
import { PowerSourceBehavior } from "@matter/node/behaviors/power-source";
import { OnOffLightDevice } from "@matter/node/devices/on-off-light";
import { AttributeDataCache } from "../src/controller/AttributeDataCache.js";
import { nodeIdOf } from "../src/util/nodeIdOf.js";
import { TestSite } from "./support/ControllerSite.js";

const ENDPOINT_LIST_ID = PowerSource.attributes.endpointList.id;

const WiredPowerSource = PowerSourceBehavior.with(PowerSource.Feature.Wired);

/** A power source that treats the mandatory EndpointList as optional and does not implement it. */
function powerSourceWithoutEndpointList() {
    const schema = WiredPowerSource.schema.extend();
    schema.children.push(schema.attributes.require(ENDPOINT_LIST_ID).extend({ conformance: "O" }));
    return WiredPowerSource.for(WiredPowerSource.cluster, schema);
}

describe("attribute cache of a device without a mandatory attribute", () => {
    let site: TestSite;

    beforeEach(() => {
        MockTime.reset();
        site = new TestSite();
    });

    afterEach(() => site.close());

    it("leaves out the mandatory list the device does not report instead of serving it empty", async () => {
        const { controller, device } = await site.startPairWith(device =>
            device.add(OnOffLightDevice.with(powerSourceWithoutEndpointList()), {
                id: "light",
                powerSource: {
                    status: PowerSource.PowerSourceStatus.Active,
                    order: 1,
                    description: "mains",
                    wiredCurrentType: PowerSource.WiredCurrentType.Ac,
                },
            }),
        );
        await site.commission(controller, device);
        const [peer] = controller.peers.commissioned;
        const cache = new AttributeDataCache();

        await MockTime.resolve(cache.add(peer), { macrotasks: true });

        const attributes = cache.get(nodeIdOf(peer))!;
        const path = (id: number) => `1/${PowerSource.id}/${id}`;
        expect(attributes[path(AttributeList.id)]).not.include(ENDPOINT_LIST_ID);
        expect(attributes[path(PowerSource.attributes.description.id)]).equals("mains");
        expect(attributes).not.property(path(ENDPOINT_LIST_ID));
    });
});
