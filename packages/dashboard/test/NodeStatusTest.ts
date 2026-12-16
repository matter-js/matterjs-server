/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { canChangeEnablement, offlineStatus } from "../src/util/node-status.js";

describe("offlineStatus", () => {
    it("tells a disabled node from an offline one, and has no text for a node that is online", () => {
        expect(offlineStatus({ available: true, disabled: false })).to.equal(undefined);
        expect(offlineStatus({ available: false, disabled: false })).to.equal("Offline");
        expect(offlineStatus({ available: false, disabled: true })).to.equal("Disabled");
    });

    it("treats a node of a server that does not send the disabled state as enabled", () => {
        expect(offlineStatus({ available: false })).to.equal("Offline");
        expect(offlineStatus({ available: true })).to.equal(undefined);
    });
});

describe("canChangeEnablement", () => {
    it("needs schema 16", () => {
        expect(canChangeEnablement({ node_id: 1 }, 16)).to.equal(true);
        expect(canChangeEnablement({ node_id: 1 }, 15)).to.equal(false);
        expect(canChangeEnablement({ node_id: 1 }, undefined)).to.equal(false);
    });

    it("leaves out test nodes", () => {
        expect(canChangeEnablement({ node_id: 0xffff_fffe_0000_0000n }, 16)).to.equal(false);
    });
});
