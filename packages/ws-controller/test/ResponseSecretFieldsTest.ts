/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * ws-client cannot read `@matter/model`, so its response field list is written out; this keeps it equal to the
 * fields the model marks secret in a command response.
 */

import { redactCommandResult } from "@matter-server/ws-client";
import { Matter, type ValueModel } from "@matter/main/model";

/** Field names of every response command, split by whether the model marks the field secret. */
function responseFieldNames() {
    const secret = new Set<string>();
    const plain = new Set<string>();
    const visit = (model: ValueModel, depth: number) => {
        if (depth > 6) return;
        for (const field of model.members) {
            (field.effectiveIsSecret ? secret : plain).add(field.name);
            visit(field, depth + 1);
            const entry = field.listEntry;
            if (entry !== undefined) visit(entry, depth + 1);
        }
    };
    for (const cluster of Matter.clusters) {
        for (const command of cluster.commands) {
            if (command.isResponse) visit(command, 0);
        }
    }
    return { secret, plain };
}

describe("response secret fields of the debug log", () => {
    const { secret, plain } = responseFieldNames();

    it("finds the secret response fields of the model", () => {
        expect(secret.size).to.be.greaterThan(5);
    });

    it("masks every response field the model marks secret", () => {
        for (const name of secret) {
            expect(redactCommandResult({ [name]: "s3cret" }), name).to.deep.equal({ [name]: "[redacted]" });
        }
    });

    it("keeps every response field the model does not mark secret", () => {
        for (const name of plain) {
            if (secret.has(name)) continue;
            const result = { [name]: "readable" };
            expect(redactCommandResult(result), name).to.equal(result);
        }
    });
});
