/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Groups } from "@matter/main/clusters/groups";
import { ClusterMap } from "../src/model/ModelMapper.js";

describe("ClusterMap", () => {
    describe("commands", () => {
        const commands = ClusterMap[Groups.id]?.commands ?? {};

        it("resolves an ID that a request shares with its response to the request", () => {
            expect(commands[Groups.commands.addGroup.id]?.name).to.equal("AddGroup");
        });

        it("does not list a response by name", () => {
            expect(commands["addgroupresponse"]).to.equal(undefined);
        });

        it("reaches the response through the request (characterization)", () => {
            expect(commands["addgroup"]?.responseModel?.name).to.equal("AddGroupResponse");
        });
    });
});
