/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { redactCommandResult, redactIncomingMessage, redactSensitiveCommandFields } from "../src/logging-redaction.js";

/** The redacted message's `args.payload`, which is what every masking case asserts against. */
function redactedPayload(message: unknown): Record<string, unknown> {
    const { args } = redactSensitiveCommandFields(message) as { args: { payload: Record<string, unknown> } };
    return args.payload;
}

/** Distinctive enough that finding it in a logged line cannot be a coincidence. */
const SECRET = "s3cret-do-not-log";

const ICE_UFRAG = "uFr4g-do-not-log";
const ICE_PWD = "1cePwd-do-not-log-either";
const FINGERPRINT = "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89";

/** A minimal offer carrying both ICE credentials beside lines a reader needs. */
const OFFER = [
    "v=0",
    "o=- 1 1 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "m=video 9 UDP/TLS/RTP/SAVPF 96",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${ICE_UFRAG}`,
    `a=ice-pwd:${ICE_PWD}`,
    `a=fingerprint:sha-256 ${FINGERPRINT}`,
    "a=rtpmap:96 H264/90000",
    "a=fmtp:96 max-fs=8160",
    "a=sendrecv",
].join("\r\n");

/** Past the bulk bound, with a marker that cannot land in a logged line by coincidence. */
const BULK_STRING = `${"Zm9vYmFy".repeat(200)}ZnJhbWUtYnl0ZXMtZG8tbm90LWxvZw==`;

/** An offer past the bulk bound, which the SDP rule has to answer ahead of it. */
const LONG_OFFER = [
    OFFER,
    ...Array.from({ length: 60 }, (_unused, index) => `a=rtpmap:${100 + index} H264/90000`),
].join("\r\n");

describe("redactSensitiveCommandFields", () => {
    it("redacts credentialData in a device_command SetCredential payload", () => {
        const message = {
            message_id: "1",
            command: "device_command",
            args: { payload: { credentialData: "MTIzNA==", credential: { credentialType: 1, credentialIndex: 3 } } },
        };
        const payload = redactedPayload(message);
        expect(payload.credentialData).to.equal("[redacted]");
        expect(payload.credential).to.deep.equal({ credentialType: 1, credentialIndex: 3 });
    });

    it("redacts pinCode in a LockDoor/UnlockDoor payload", () => {
        const message = { message_id: "1", command: "device_command", args: { payload: { pinCode: "MTIzNA==" } } };
        expect(redactedPayload(message).pinCode).to.equal("[redacted]");
    });

    it("leaves the original message untouched", () => {
        const message = { message_id: "1", command: "device_command", args: { payload: { pinCode: "MTIzNA==" } } };
        redactSensitiveCommandFields(message);
        expect(message.args.payload.pinCode).to.equal("MTIzNA==");
    });

    it("redacts the PINCode spelling the Python Matter Server clients send", () => {
        const message = { message_id: "1", command: "device_command", args: { payload: { PINCode: "MTIzNA==" } } };
        expect(redactedPayload(message).PINCode).to.equal("[redacted]");
    });

    it("redacts CredentialData regardless of its casing", () => {
        const message = {
            message_id: "1",
            command: "device_command",
            args: { payload: { CredentialData: "MTIzNA==", userIndex: 3 } },
        };
        const payload = redactedPayload(message);
        expect(payload.CredentialData).to.equal("[redacted]");
        expect(payload.userIndex).to.equal(3);
    });

    /** One entry per masked field name, written out rather than read from the source list. */
    const SECRET_ARGUMENTS: Array<{ what: string; command: string; args: Record<string, unknown> }> = [
        { what: "commission_with_code's setup code", command: "commission_with_code", args: { code: SECRET } },
        {
            what: "commission_on_network's passcode",
            command: "commission_on_network",
            args: { setup_pin_code: SECRET },
        },
        {
            what: "an OpenCommissioningWindow verifier",
            command: "device_command",
            args: { payload: { pakePasscodeVerifier: SECRET } },
        },
        {
            what: "set_wifi_credentials' passphrase",
            command: "set_wifi_credentials",
            args: { ssid: "home-net", credentials: SECRET },
        },
        {
            what: "an AddOrUpdateWiFiNetwork passphrase",
            command: "device_command",
            args: { payload: { credentials: SECRET } },
        },
        { what: "set_thread_dataset's dataset", command: "set_thread_dataset", args: { dataset: SECRET } },
        {
            what: "an AddOrUpdateThreadNetwork dataset",
            command: "device_command",
            args: { payload: { operationalDataset: SECRET } },
        },
        {
            what: "a SetActiveDatasetRequest dataset",
            command: "device_command",
            args: { payload: { activeDataset: SECRET } },
        },
        {
            what: "a SetPendingDatasetRequest dataset",
            command: "device_command",
            args: { payload: { pendingDataset: SECRET } },
        },
        { what: "an ICD RegisterClient key", command: "device_command", args: { payload: { key: SECRET } } },
        {
            what: "an ICD RegisterClient verification key",
            command: "device_command",
            args: { payload: { verificationKey: SECRET } },
        },
        {
            what: "an Aliro signing key",
            command: "device_command",
            args: { payload: { signingKey: SECRET } },
        },
        {
            what: "an Aliro group resolving key",
            command: "device_command",
            args: { payload: { groupResolvingKey: SECRET } },
        },
        {
            what: "a TestEventTrigger enable key",
            command: "device_command",
            args: { payload: { enableKey: SECRET } },
        },
        {
            what: "a KeySetWrite epoch key",
            command: "device_command",
            args: { payload: { groupKeySet: { groupKeySetId: 1, epochKey0: SECRET } } },
        },
        {
            what: "a second KeySetWrite epoch key",
            command: "device_command",
            args: { payload: { groupKeySet: { epochKey1: SECRET } } },
        },
        {
            what: "a third KeySetWrite epoch key",
            command: "device_command",
            args: { payload: { groupKeySet: { epochKey2: SECRET } } },
        },
        { what: "a Content Control old PIN", command: "device_command", args: { payload: { oldPin: SECRET } } },
        { what: "a Content Control new PIN", command: "device_command", args: { payload: { newPin: SECRET } } },
        { what: "an Account Login setup PIN", command: "device_command", args: { payload: { setupPin: SECRET } } },
        {
            what: "an AddNOC identity protection key",
            command: "device_command",
            args: { payload: { ipkValue: SECRET } },
        },
    ];

    for (const { what, command, args } of SECRET_ARGUMENTS) {
        it(`masks ${what}`, () => {
            const message = { message_id: "1", command, args: { ...args, node_id: 5 } };
            const text = JSON.stringify(redactSensitiveCommandFields(message));
            expect(text).to.not.contain(SECRET);
            // Guards against a redactor that masks or drops everything.
            expect(text).to.contain('"node_id":5');
            expect(text).to.contain(`"command":"${command}"`);
        });
    }

    it("masks the same field under the snake_case spelling the wire uses", () => {
        const message = {
            message_id: "1",
            command: "device_command",
            args: { payload: { operational_dataset: SECRET, pin_code: SECRET } },
        };
        expect(JSON.stringify(redactSensitiveCommandFields(message))).to.not.contain(SECRET);
    });

    /** Names that look like the masked ones but carry nothing secret, such as the Door Lock `credential` struct. */
    it("leaves a lookalike that carries no secret in the log", () => {
        const message = {
            message_id: "1",
            command: "device_command",
            args: {
                node_id: 5,
                payload: {
                    keyCode: 13,
                    countryCode: "DE",
                    updateToken: "0xdeadbeef",
                    credentialType: 1,
                    credentialIndex: 3,
                },
            },
        };
        expect(redactSensitiveCommandFields(message)).to.equal(message);
    });

    it("redacts the TURN username and credential of a camera_start_stream ICE server", () => {
        const message = {
            message_id: "1",
            command: "camera_start_stream",
            args: {
                node_id: 5,
                ice_servers: [
                    { urls: "stun:stun.example.org:3478" },
                    { urls: "turn:turn.example.org:3478", username: "1758700000:user", credential: "turn-secret" },
                ],
            },
        };
        const { args } = redactSensitiveCommandFields(message) as {
            args: { node_id: number; ice_servers: Array<Record<string, unknown>> };
        };
        expect(args.ice_servers[1]).to.deep.equal({
            urls: "turn:turn.example.org:3478",
            username: "[redacted]",
            credential: "[redacted]",
        });
        expect(args.ice_servers[0]).to.deep.equal({ urls: "stun:stun.example.org:3478" });
        expect(args.node_id).to.equal(5);
    });

    it("redacts an ICE server entry that names its URL in the older singular spelling", () => {
        const message = {
            message_id: "1",
            command: "camera_start_stream",
            args: { ice_servers: [{ url: "turn:turn.example.org:3478", username: "u", credential: "turn-secret" }] },
        };
        const { args } = redactSensitiveCommandFields(message) as { args: { ice_servers: Array<object> } };
        expect(args.ice_servers[0]).to.deep.equal({
            url: "turn:turn.example.org:3478",
            username: "[redacted]",
            credential: "[redacted]",
        });
    });

    // The request is logged before `ice_servers` is validated.
    it("redacts an ice_servers entry that names no url at all", () => {
        const message = {
            message_id: "1",
            command: "camera_start_stream",
            args: { node_id: 5, ice_servers: [{ username: "1758700000:user", credential: "turn-secret" }] },
        };
        const redacted = redactSensitiveCommandFields(message) as {
            args: { ice_servers: Array<Record<string, unknown>> };
        };
        expect(JSON.stringify(redacted)).to.not.contain("turn-secret");
        expect(JSON.stringify(redacted)).to.not.contain("1758700000:user");
        expect(redacted.args.ice_servers[0]).to.deep.equal({ username: "[redacted]", credential: "[redacted]" });
    });

    it("redacts the ICE servers nested in a send_webrtc_provider_command payload", () => {
        const message = {
            message_id: "1",
            command: "send_webrtc_provider_command",
            args: {
                node_id: 5,
                endpoint_id: 1,
                command_name: "ProvideOffer",
                payload: { sdp: "v=0", ice_servers: [{ username: "raw-user", credential: "turn-secret" }] },
            },
        };
        expect(JSON.stringify(redactSensitiveCommandFields(message))).to.not.contain("turn-secret");
    });

    // The server matches a client's key to a field with every separator dropped, so the walk must too.
    for (const spelling of ["ice_servers", "iceServers", "ICEServers", "ice-servers", "ice.servers", "ICE Servers"]) {
        it(`redacts an ICE server list spelled ${spelling}`, () => {
            const message = {
                message_id: "1",
                command: "device_command",
                args: { payload: { [spelling]: [{ credential: "turn-secret", username: "turn-user" }] } },
            };
            const logged = JSON.stringify(redactSensitiveCommandFields(message));
            expect(logged).to.not.contain("turn-secret");
            expect(logged).to.not.contain("turn-user");
        });
    }

    // The Door Lock `credential` struct is why `credential` is not masked by name.
    it("keeps a credential struct nested below an ICE server entry readable", () => {
        const message = {
            message_id: "1",
            command: "camera_start_stream",
            args: {
                ice_servers: [{ urls: "turn:turn.example.org:3478", extra: { credential: { credentialType: 1 } } }],
            },
        };
        const { args } = redactSensitiveCommandFields(message) as {
            args: { ice_servers: Array<{ extra: Record<string, unknown> }> };
        };
        expect(args.ice_servers[0].extra).to.deep.equal({ credential: { credentialType: 1 } });
    });

    it("masks structure nested deeper than the walk goes", () => {
        let nested: Record<string, unknown> = { urls: "turn:turn.example.org:3478", credential: "turn-secret" };
        for (let level = 0; level < 10; level++) nested = { nested };
        const { args } = redactSensitiveCommandFields({
            message_id: "1",
            command: "camera_start_stream",
            args: nested,
        }) as { args: Record<string, unknown> };
        expect(JSON.stringify(args)).to.not.contain("turn-secret");
    });

    it("keeps a __proto__ member in the logged copy and off its prototype", () => {
        const message = JSON.parse(
            '{"command":"device_command","args":{"payload":{"pinCode":"AA","__proto__":{"a":1}}}}',
        );
        const { args } = redactSensitiveCommandFields(message) as { args: { payload: Record<string, unknown> } };
        expect(Object.keys(args.payload)).to.deep.equal(["pinCode", "__proto__"]);
        expect(Object.getPrototypeOf(args.payload)).to.equal(Object.prototype);
    });

    it("leaves the original ICE server entry untouched", () => {
        const entry = { urls: "turn:turn.example.org:3478", credential: "turn-secret" };
        redactSensitiveCommandFields({
            message_id: "1",
            command: "camera_start_stream",
            args: { ice_servers: [entry] },
        });
        expect(entry.credential).to.equal("turn-secret");
    });

    it("returns the same message when there is nothing sensitive to redact", () => {
        const message = { message_id: "1", command: "get_nodes", args: undefined };
        expect(redactSensitiveCommandFields(message)).to.equal(message);

        const withPayload = { message_id: "1", command: "device_command", args: { payload: { userIndex: 3 } } };
        expect(redactSensitiveCommandFields(withPayload)).to.equal(withPayload);
    });

    it("passes through a message whose shape is not a command payload", () => {
        for (const message of [null, undefined, "not an object", 42, { args: null }, { args: { payload: null } }]) {
            expect(redactSensitiveCommandFields(message)).to.equal(message);
        }
    });

    it("masks the ICE credentials inside an sdp and leaves every other line of it", () => {
        const { args } = redactSensitiveCommandFields({
            message_id: "1",
            command: "camera_start_stream",
            args: { node_id: 5, sdp: OFFER },
        }) as { args: { sdp: string } };
        expect(args.sdp).to.not.contain(ICE_UFRAG);
        expect(args.sdp).to.not.contain(ICE_PWD);
        expect(args.sdp).to.contain("a=ice-ufrag:[redacted]");
        expect(args.sdp).to.contain("a=ice-pwd:[redacted]");
        // A failed session is debugged from the rest of the offer.
        expect(args.sdp).to.contain("m=video 9 UDP/TLS/RTP/SAVPF 96");
        expect(args.sdp).to.contain(`a=fingerprint:sha-256 ${FINGERPRINT}`);
        expect(args.sdp).to.contain("a=fmtp:96 max-fs=8160");
    });

    it("masks an ICE credential line whatever case it is written in", () => {
        const { args } = redactSensitiveCommandFields({
            message_id: "1",
            command: "camera_start_stream",
            args: { sdp: `v=0\r\na=ICE-Ufrag:${ICE_UFRAG}\r\na=Ice-Pwd:${ICE_PWD}\r\n` },
        }) as { args: { sdp: string } };
        expect(args.sdp).to.not.contain(ICE_UFRAG);
        expect(args.sdp).to.not.contain(ICE_PWD);
    });

    it("logs a bulk argument in full, however long it is", () => {
        // The length rule applies only to the incoming path.
        const message = { message_id: "1", command: "import_test_node", args: { dump: BULK_STRING } };
        expect(redactSensitiveCommandFields(message)).to.equal(message);
    });
});

describe("redactCommandResult", () => {
    for (const [what, result, expected] of [
        ["a Thread Border Router dataset", { dataset: SECRET }, { dataset: "[redacted]" }],
        ["a Thread Network Directory dataset", { operationalDataset: SECRET }, { operationalDataset: "[redacted]" }],
        ["a Wi-Fi Network Management passphrase", { passphrase: SECRET }, { passphrase: "[redacted]" }],
        ["a Content Control PIN", { pinCode: SECRET }, { pinCode: "[redacted]" }],
        ["an Account Login setup PIN", { setupPin: SECRET }, { setupPin: "[redacted]" }],
        [
            "a group epoch key a device should not have sent",
            { groupKeySet: { groupKeySetId: 1, epochKey1: SECRET } },
            { groupKeySet: { groupKeySetId: 1, epochKey1: "[redacted]" } },
        ],
        [
            "a passcode verifier",
            { commissioningTimeout: 180, pakePasscodeVerifier: SECRET },
            { commissioningTimeout: 180, pakePasscodeVerifier: "[redacted]" },
        ],
    ] as const) {
        it(`masks ${what} and keeps the fields beside it`, () => {
            expect(redactCommandResult(result)).to.deep.equal(expected);
            expect(JSON.stringify(result)).to.contain(SECRET);
        });
    }

    it("masks a dataset under the snake_case spelling", () => {
        expect(redactCommandResult({ operational_dataset: SECRET })).to.deep.equal({
            operational_dataset: "[redacted]",
        });
    });

    it("masks the dataset in the response of a batched command", () => {
        const results = [
            { status: 0, response: { dataset: SECRET } },
            { status: 0, response: { status: 0 } },
        ];
        expect(redactCommandResult(results)).to.deep.equal([
            { status: 0, response: { dataset: "[redacted]" } },
            { status: 0, response: { status: 0 } },
        ]);
    });

    it("logs the null epoch keys the specification requires as null", () => {
        const result = { groupKeySet: { groupKeySetId: 1, epochKey0: null, epochKey1: null, epochKey2: null } };
        expect(redactCommandResult(result)).to.equal(result);
    });

    it("keeps a Door Lock user's credential list and an Aliro public key, which are no secrets", () => {
        const result = {
            userIndex: 1,
            credentials: [{ credentialType: 1, credentialIndex: 3 }],
            credentialExists: true,
            credentialData: "BIlZcxWfDXk=",
        };
        expect(redactCommandResult(result)).to.equal(result);
    });

    it("logs a long value in full", () => {
        const result = { data: BULK_STRING };
        expect(redactCommandResult(result)).to.equal(result);
    });

    it("masks the ICE credentials of an sdp in a result", () => {
        const logged = JSON.stringify(redactCommandResult({ sdp: OFFER }));
        expect(logged).to.not.contain(ICE_PWD);
        expect(logged).to.not.contain(ICE_UFRAG);
        expect(logged).to.contain(`a=fingerprint:sha-256 ${FINGERPRINT}`);
    });

    it("returns a result that is not an object unchanged", () => {
        expect(redactCommandResult(null)).to.equal(null);
        expect(redactCommandResult("ok")).to.equal("ok");
    });
});

describe("redactIncomingMessage", () => {
    it("masks the dataset of a device_command response", () => {
        const message = { message_id: "1", result: { dataset: SECRET } };
        expect(redactIncomingMessage(message)).to.deep.equal({ message_id: "1", result: { dataset: "[redacted]" } });
        expect(message.result.dataset).to.equal(SECRET);
    });

    it("masks the ICE credentials in a webrtc_callback offer and keeps the rest of the event", () => {
        const event = {
            event: "webrtc_callback",
            data: { type: "offer", node_id: 5, session_id: 7, sdp: OFFER },
        };
        const redacted = redactIncomingMessage(event) as { event: string; data: { session_id: number; sdp: string } };
        expect(redacted.data.sdp).to.not.contain(ICE_UFRAG);
        expect(redacted.data.sdp).to.contain(`a=fingerprint:sha-256 ${FINGERPRINT}`);
        expect(redacted.event).to.equal("webrtc_callback");
        expect(redacted.data.session_id).to.equal(7);
        expect(event.data.sdp).to.equal(OFFER);
    });

    it("masks the camera's own TURN credentials in a webrtc_callback offer", () => {
        const event = {
            event: "webrtc_callback",
            data: {
                type: "offer",
                sdp: OFFER,
                ice_servers: [{ urls: ["turn:turn.example.org:3478"], username: "camera", credential: SECRET }],
            },
        };
        const { data } = redactIncomingMessage(event) as { data: { ice_servers: Array<Record<string, unknown>> } };
        expect(data.ice_servers[0]).to.deep.equal({
            urls: ["turn:turn.example.org:3478"],
            username: "[redacted]",
            credential: "[redacted]",
        });
    });

    it("masks a webrtc_callback ICE server that names no url", () => {
        const event = {
            event: "webrtc_callback",
            data: { type: "offer", ice_servers: [{ username: "camera", credential: SECRET }] },
        };
        expect(JSON.stringify(redactIncomingMessage(event))).to.not.contain(SECRET);
    });

    it("keeps a response's own field names, which are not a request's", () => {
        // The name list is judged against request arguments; a response's `credentials` is a
        // `{ credentialType, credentialIndex }` list and is worth reading in the log.
        const message = { message_id: "1", result: { credentials: [{ credentialType: 1, credentialIndex: 3 }] } };
        expect(redactIncomingMessage(message)).to.equal(message);
    });

    it("states a snapshot frame by its length and keeps every field beside it", () => {
        const message = {
            message_id: "1",
            result: {
                data: BULK_STRING,
                codec: "JPEG",
                resolution: { width: 640, height: 480 },
                stream_id: 3,
                degraded: false,
                provenance: "allocated",
            },
        };
        const { result } = redactIncomingMessage(message) as { result: Record<string, unknown> };
        expect(result.data).to.equal(`[${BULK_STRING.length} chars omitted]`);
        expect(JSON.stringify(result)).to.not.contain("ZnJhbWUtYnl0ZXMtZG8tbm90LWxvZw");
        expect(result.codec).to.equal("JPEG");
        expect(result.resolution).to.deep.equal({ width: 640, height: 480 });
        expect(result.stream_id).to.equal(3);
        expect(result.degraded).to.equal(false);
        expect(message.result.data).to.equal(BULK_STRING);
    });

    it("keeps a data field that is not bulk, whichever command answered with it", () => {
        // A guard against over-redaction; green on the unmodified baseline too.
        const message = { message_id: "1", result: { data: "1/6/0", node_id: 5 } };
        expect(redactIncomingMessage(message)).to.equal(message);
    });

    it("states a bulk array entry by its length, where no field name names it", () => {
        // `attribute_updated` reports `[node_id, path, value]`, so the value has no field name.
        const event = { event: "attribute_updated", data: [5, "1/1111/0", BULK_STRING] };
        const { data } = redactIncomingMessage(event) as { data: [number, string, string] };
        expect(data[2]).to.equal(`[${BULK_STRING.length} chars omitted]`);
        expect(data[1]).to.equal("1/1111/0");
        expect(event.data[2]).to.equal(BULK_STRING);
    });

    it("keeps an offer past the bulk bound whole but for its credentials", () => {
        expect(LONG_OFFER.length).to.be.greaterThan(1024);
        const event = { event: "webrtc_callback", data: { type: "offer", sdp: LONG_OFFER } };
        const { data } = redactIncomingMessage(event) as { data: { sdp: string } };
        expect(data.sdp).to.not.contain(ICE_UFRAG);
        expect(data.sdp).to.contain("m=video 9 UDP/TLS/RTP/SAVPF 96");
        expect(data.sdp).to.contain(`a=fingerprint:sha-256 ${FINGERPRINT}`);
        expect(data.sdp).to.contain("a=rtpmap:159 H264/90000");
    });

    it("returns a message carrying no sdp unchanged, however deep it is", () => {
        let nested: Record<string, unknown> = { value: 1 };
        for (let level = 0; level < 12; level++) nested = { nested };
        const message = { message_id: "1", result: nested };
        expect(redactIncomingMessage(message)).to.equal(message);
        expect(JSON.stringify(redactIncomingMessage(message))).to.not.contain("[redacted]");
    });
});
