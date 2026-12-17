/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { pingIp } from "../src/util/network.js";

/** Not a valid IPv4 address, so no ping to it succeeds. */
const SILENT_ADDRESS = "256.0.0.1";

class PingStopped extends Error {}

describe("pingIp", function () {
    this.timeout(10_000);

    it("sends no further attempt once the check before it throws", async () => {
        let checks = 0;
        const error = await pingIp(SILENT_ADDRESS, {
            timeout: 1,
            attempts: 3,
            retryDelayMs: 0,
            beforeAttempt: () => {
                checks++;
                if (checks === 2) {
                    throw new PingStopped();
                }
            },
        }).then(
            () => undefined,
            (error: unknown) => error,
        );

        expect(error).instanceOf(PingStopped);
        expect(checks).equals(2);
    });
});
