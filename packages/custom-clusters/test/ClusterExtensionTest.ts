/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Thermostat } from "@matter/main/clusters/thermostat";
import { WindowCovering } from "@matter/main/clusters/window-covering";
import { ClusterModel, CommandModel, Matter, SchemaImplementationError } from "@matter/main/model";
import { ClusterType, TlvOfModel } from "@matter/main/types";
import { clusterExtension, extendCluster, ExtensionAttribute, ExtensionCommand } from "../src/extensions/extension.js";
import "../src/register.js";

const VALID: ExtensionAttribute = { id: 0x15340101, name: "VendorValid", type: "uint32" };
const VALID_COMMAND: ExtensionCommand = { id: 0x15340010, name: "VendorCommandValid", direction: "request" };

// Extensions of the global model leak into every other test file of the run, so validation works on a local cluster
function testCluster() {
    return new ClusterModel({ id: 0xfff41234, name: "ExtensionTestCluster" });
}

function extensionAttributesOf(cluster: ClusterModel) {
    return cluster.attributes.filter(attribute => attribute.id > 0xffff).map(attribute => attribute.name);
}

function extensionCommandsOf(cluster: ClusterModel) {
    return cluster.commands.filter(command => command.id > 0xffff).map(command => command.name);
}

describe("clusterExtension", () => {
    describe("registered extensions", () => {
        it("adds the WAGO attributes to the Window Covering cluster as optional writable attributes", () => {
            const windowCovering = Matter.clusters(WindowCovering.id);

            const attributes = windowCovering?.attributes.filter(attribute => attribute.name.startsWith("Wago"));

            expect(
                attributes?.map(attribute => [
                    attribute.id,
                    attribute.name,
                    attribute.type,
                    `${attribute.conformance}`,
                    attribute.writable,
                ]),
            ).to.deep.equal([
                [0x15340001, "WagoTravelTimeUp", "uint32", "O", true],
                [0x15340002, "WagoTravelTimeDown", "uint32", "O", true],
                [0x15340003, "WagoSlatRotationTime", "uint32", "O", true],
                [0x15340004, "WagoManualMode", "bool", "O", true],
                [0x15340005, "WagoBlindType", "uint8", "O", true],
            ]);
        });

        it("adds the Apple Adaptive Temperature attributes to the Thermostat cluster as optional attributes", () => {
            const thermostat = Matter.clusters(Thermostat.id);

            const attributes = thermostat?.attributes.filter(attribute => attribute.name.startsWith("Apple"));

            expect(
                attributes?.map(attribute => [
                    attribute.id,
                    attribute.name,
                    attribute.type,
                    `${attribute.conformance}`,
                    attribute.writable,
                ]),
            ).to.deep.equal([
                [0x13490002, "AppleAdaptiveTemperatureEnabled", "bool", "O", true],
                [0x13490009, "AppleScheduledPresetHandle", "octstr", "O", false],
                [0x1349000a, "AppleNextScheduledPresetHandle", "octstr", "O", false],
                [0x1349000b, "AppleScheduledPresetHoldExpiry", "epoch-s", "O", false],
                [0x1349000c, "AppleManualHoldState", "epoch-s", "O", false],
                [0x1349000d, "AppleAdaptiveTemperatureVersion", "uint8", "O", false],
                [0x1349000e, "AppleAutoResumeToSchedule", "bool", "O", true],
                [0x1349000f, "AppleScheduledPresetScenario", "uint8", "O", false],
                [0x13490010, "ApplePresetParticipationList", "list", "O", true],
                [0x13490011, "AppleAdaptiveTemperatureState", "struct", "O", true],
                [0x13490012, "AppleAttr0012", "bool", "O", true],
                [0x13490013, "AppleAttr0013", "bool", "O", true],
            ]);
        });
    });

    describe("cluster lookup", () => {
        it("adds the attributes of an extension", () => {
            const cluster = testCluster();

            extendCluster(cluster, [VALID]);

            expect(extensionAttributesOf(cluster)).to.deep.equal(["VendorValid"]);
        });

        it("adds the commands of an extension", () => {
            const cluster = testCluster();

            extendCluster(cluster, [], [VALID_COMMAND]);

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid"]);
        });

        it("rejects an unknown cluster", () => {
            expect(() => clusterExtension("NoSuchCluster", [VALID])).to.throw(
                SchemaImplementationError,
                "Cannot extend unknown cluster",
            );
        });
    });

    describe("use by matter.js", () => {
        function extendedCluster() {
            const cluster = testCluster();
            extendCluster(
                cluster,
                [],
                [
                    {
                        id: 0x153400f3,
                        name: "VendorSetMode",
                        direction: "request",
                        response: "VendorSetModeResponse",
                        children: [{ tag: "field", id: 0, name: "Mode", type: "uint8", conformance: "M" }],
                    },
                    {
                        id: 0x153400f3,
                        name: "VendorSetModeResponse",
                        direction: "response",
                        children: [{ tag: "field", id: 0, name: "Accepted", type: "bool", conformance: "M" }],
                    },
                    { id: 0x153400f4, name: "VendorReset", direction: "request" },
                ],
            );
            return cluster;
        }

        it("offers the requests, and not the response, as invokable commands", () => {
            const commands = ClusterType.commands(extendedCluster());

            expect(Object.values(commands).map(command => [command.id, command.name])).to.deep.equal([
                [0x153400f3, "vendorSetMode"],
                [0x153400f4, "vendorReset"],
            ]);
        });

        it("resolves the response of a request, and none for a request answered with a status", () => {
            const cluster = extendedCluster();
            const command = (name: string) => cluster.commands.find(candidate => candidate.name === name);

            expect(command("VendorSetMode")?.responseModel?.name).to.equal("VendorSetModeResponse");
            expect(command("VendorReset")?.responseModel).to.equal(undefined);
        });

        it("encodes and decodes the request and response fields", () => {
            const cluster = extendedCluster();
            const tlvOf = (name: string) => {
                const model = cluster.commands.find(candidate => candidate.name === name);
                if (!(model instanceof CommandModel)) throw new Error(`${name} is missing`);
                return TlvOfModel(model);
            };

            const request = tlvOf("VendorSetMode");
            const response = tlvOf("VendorSetModeResponse");

            expect(request.decode(request.encode({ mode: 3 }))).to.deep.equal({ mode: 3 });
            expect(response.decode(response.encode({ accepted: true }))).to.deep.equal({ accepted: true });
        });
    });

    describe("validation", () => {
        it("rejects a cluster that is already in use", () => {
            const cluster = testCluster();
            Object.freeze(cluster.children);

            expect(() => extendCluster(cluster, [VALID])).to.throw(
                SchemaImplementationError,
                "Cluster is already in use",
            );
        });

        it("rejects an attribute ID without vendor prefix", () => {
            expect(() => extendCluster(testCluster(), [{ ...VALID, id: 0x0042 }])).to.throw(
                SchemaImplementationError,
                "must use a vendor prefixed ID",
            );
        });

        it("rejects an attribute ID with a vendor prefix above the test vendor range", () => {
            expect(() => extendCluster(testCluster(), [{ ...VALID, id: 0xfff50001 }])).to.throw(
                SchemaImplementationError,
                "must use a vendor prefixed ID",
            );
        });

        it("accepts the lowest and the highest vendor prefix", () => {
            const cluster = testCluster();

            extendCluster(cluster, [{ ...VALID, id: 0x00010000 }], [{ ...VALID_COMMAND, id: 0xfff40000 }]);

            expect(extensionAttributesOf(cluster)).to.deep.equal(["VendorValid"]);
            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid"]);
        });

        it("accepts the highest manufacturer attribute ID", () => {
            const cluster = testCluster();

            extendCluster(cluster, [{ ...VALID, id: 0x15344fff }]);

            expect(extensionAttributesOf(cluster)).to.deep.equal(["VendorValid"]);
        });

        it("rejects an attribute ID above the manufacturer range", () => {
            expect(() => extendCluster(testCluster(), [{ ...VALID, id: 0x15345000 }])).to.throw(
                SchemaImplementationError,
                "an ID suffix of 0x0000 - 0x4fff",
            );
        });

        it("rejects an attribute ID that is already defined", () => {
            expect(() =>
                clusterExtension(WindowCovering.id, [{ ...VALID, id: 0x15340001, name: "VendorOtherName" }]),
            ).to.throw(SchemaImplementationError, `conflicts with "WagoTravelTimeUp"`);
        });

        it("rejects an attribute name that only differs in case", () => {
            expect(() =>
                clusterExtension(WindowCovering.id, [{ ...VALID, id: 0x15340101, name: "wagoTravelTimeUp" }]),
            ).to.throw(SchemaImplementationError, `conflicts with "WagoTravelTimeUp"`);
        });

        it("rejects attributes that conflict within one extension", () => {
            expect(() => extendCluster(testCluster(), [VALID, { ...VALID, id: 0x15340102 }])).to.throw(
                SchemaImplementationError,
                `conflicts with "VendorValid"`,
            );
        });

        it("adds no attribute at all when one of them is invalid", () => {
            const cluster = testCluster();

            expect(() => extendCluster(cluster, [VALID, { ...VALID, id: 0x0042, name: "VendorInvalid" }])).to.throw(
                SchemaImplementationError,
            );

            expect(extensionAttributesOf(cluster)).to.deep.equal([]);
        });

        it("rejects a command ID without vendor prefix", () => {
            expect(() => extendCluster(testCluster(), [], [{ ...VALID_COMMAND, id: 0x0042 }])).to.throw(
                SchemaImplementationError,
                "must use a vendor prefixed ID",
            );
        });

        it("rejects a command ID with a vendor prefix above the test vendor range", () => {
            expect(() => extendCluster(testCluster(), [], [{ ...VALID_COMMAND, id: 0xfff50001 }])).to.throw(
                SchemaImplementationError,
                "must use a vendor prefixed ID",
            );
        });

        it("accepts the highest manufacturer command ID", () => {
            const cluster = testCluster();

            extendCluster(cluster, [], [{ ...VALID_COMMAND, id: 0x153400ff }]);

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid"]);
        });

        it("rejects a command ID above the 8 bit manufacturer range", () => {
            expect(() => extendCluster(testCluster(), [], [{ ...VALID_COMMAND, id: 0x15340100 }])).to.throw(
                SchemaImplementationError,
                "an ID suffix of 0x0000 - 0x00ff",
            );
        });

        it("rejects a command name that only differs in case", () => {
            expect(() =>
                clusterExtension(WindowCovering.id, [], [{ ...VALID_COMMAND, id: 0x15340011, name: "upOrOpen" }]),
            ).to.throw(SchemaImplementationError, `conflicts with "UpOrOpen"`);
        });

        it("rejects two requests with the same ID", () => {
            expect(() =>
                extendCluster(testCluster(), [], [VALID_COMMAND, { ...VALID_COMMAND, name: "VendorOtherCommand" }]),
            ).to.throw(SchemaImplementationError, `conflicts with "VendorCommandValid"`);
        });

        it("accepts a request and a response that share an ID", () => {
            const cluster = testCluster();

            extendCluster(
                cluster,
                [],
                [
                    { ...VALID_COMMAND, response: "VendorCommandValidResponse" },
                    { id: VALID_COMMAND.id, name: "VendorCommandValidResponse", direction: "response" },
                ],
            );

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid", "VendorCommandValidResponse"]);
        });

        it("rejects commands with the same name within one extension", () => {
            expect(() =>
                extendCluster(testCluster(), [], [VALID_COMMAND, { ...VALID_COMMAND, id: 0x15340011 }]),
            ).to.throw(SchemaImplementationError, `conflicts with "VendorCommandValid"`);
        });

        it("rejects a request whose response does not exist", () => {
            expect(() =>
                extendCluster(testCluster(), [], [{ ...VALID_COMMAND, response: "VendorMisspelledResponse" }]),
            ).to.throw(SchemaImplementationError, `names the response "VendorMisspelledResponse"`);
        });

        it("rejects a request whose response names a request", () => {
            expect(() =>
                extendCluster(
                    testCluster(),
                    [],
                    [
                        { ...VALID_COMMAND, response: "VendorOtherRequest" },
                        { id: 0x15340011, name: "VendorOtherRequest", direction: "request" },
                    ],
                ),
            ).to.throw(SchemaImplementationError, `names the response "VendorOtherRequest"`);
        });

        it("accepts a request answered with a status", () => {
            const cluster = testCluster();

            extendCluster(cluster, [], [{ ...VALID_COMMAND, response: "status" }]);

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid"]);
        });

        it("accepts a request whose response the cluster already has", () => {
            const cluster = testCluster();
            cluster.children.push(
                new CommandModel({ id: 0x15340020, name: "VendorExistingResponse", direction: "response" }),
            );

            extendCluster(cluster, [], [{ ...VALID_COMMAND, response: "VendorExistingResponse" }]);

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorExistingResponse", "VendorCommandValid"]);
        });

        it("adds nothing when the response of a request does not exist", () => {
            const cluster = testCluster();

            expect(() =>
                extendCluster(cluster, [VALID], [{ ...VALID_COMMAND, response: "VendorMisspelledResponse" }]),
            ).to.throw(SchemaImplementationError);

            expect(extensionAttributesOf(cluster)).to.deep.equal([]);
            expect(extensionCommandsOf(cluster)).to.deep.equal([]);
        });

        it("accepts the highest command field ID", () => {
            const cluster = testCluster();

            extendCluster(
                cluster,
                [],
                [{ ...VALID_COMMAND, children: [{ tag: "field", id: 0xdf, name: "Last", type: "uint8" }] }],
            );

            expect(extensionCommandsOf(cluster)).to.deep.equal(["VendorCommandValid"]);
        });

        it("rejects a command field ID in the global range", () => {
            expect(() =>
                extendCluster(
                    testCluster(),
                    [],
                    [{ ...VALID_COMMAND, children: [{ tag: "field", id: 0xe0, name: "Global", type: "uint8" }] }],
                ),
            ).to.throw(SchemaImplementationError, `Field "Global" of extension command "VendorCommandValid"`);
        });

        it("adds no command at all when one of them is invalid", () => {
            const cluster = testCluster();

            expect(() =>
                extendCluster(cluster, [], [VALID_COMMAND, { ...VALID_COMMAND, id: 0x0042, name: "VendorInvalid" }]),
            ).to.throw(SchemaImplementationError);

            expect(extensionCommandsOf(cluster)).to.deep.equal([]);
        });

        it("adds no attribute or command at all when a command is invalid", () => {
            const cluster = testCluster();

            expect(() =>
                extendCluster(cluster, [VALID], [{ ...VALID_COMMAND, id: 0x0042, name: "VendorInvalid" }]),
            ).to.throw(SchemaImplementationError);

            expect(extensionAttributesOf(cluster)).to.deep.equal([]);
            expect(extensionCommandsOf(cluster)).to.deep.equal([]);
        });
    });
});
