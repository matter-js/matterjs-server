/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { Bytes } from "@matter/main";
import { Matter } from "@matter/main/model";
import { Invoke, type Specifier } from "@matter/main/protocol";
import { ClusterType, EndpointNumber, TlvAny, TlvOfModel } from "@matter/main/types";
import "../src/register.js";

const clusterId = 0x140afc04;
const step = { transitionMs: 1500, holdMs: 1000, brightness: 100, hs: { hue: 0, saturation: 254 } };

function cluster() {
    const model = Matter.clusters.find(cluster => cluster.id === clusterId);
    expect(model).to.exist;
    return model!;
}

function schema(name: string) {
    const model = cluster().commands.find(command => command.name === name);
    expect(model).to.exist;
    return TlvOfModel(model!);
}

function start(steps: unknown[]) {
    return { sequenceId: "seq-a", sequence: { steps } };
}

describe("Yandex Light Sequence cluster", () => {
    it("registers the three known attributes and both request commands", () => {
        expect(
            [...cluster().attributes]
                .filter(attribute => !attribute.isGlobal)
                .map(attribute => [attribute.id, attribute.name, attribute.effectiveMetatype, attribute.writable]),
        ).to.deep.equal([
            [0x140a0000, "sequenceId", "string", true],
            [0x140a0002, "sequenceEnabled", "boolean", false],
            [0x140a0003, "sequencePlaying", "boolean", false],
        ]);
        expect([...cluster().commands].map(command => [command.id, command.name, command.isResponse])).to.deep.equal([
            [0x140a0001, "startSequence", false],
            [0x140a0002, "stopSequence", false],
        ]);
    });

    it("serializes the known two-step HSV sequence with the recovered TLV tags", () => {
        const payload = start([step, { ...step, hs: { hue: 169, saturation: 254 } }]);
        const tlv = schema("startSequence").encode(payload);
        expect(Bytes.toHex(tlv)).to.equal(
            "152c00057365712d6135013600" +
                "152500dc052501e80324026435042400002401fe1818" +
                "152500dc052501e80324026435042400a92401fe1818" +
                "181818",
        );
        expect(schema("startSequence").decode(tlv)).to.deep.equal(payload);
    });

    it("encodes temperature in mireds, omitting the optional HS structure", () => {
        const payload = start([{ transitionMs: 1000, holdMs: 0, brightness: 100, colorTemperatureMireds: 370 }]);
        const tlv = schema("startSequence").encode(payload);
        expect(Bytes.toHex(tlv)).to.equal("152c00057365712d6135013600152500e8032401002402642503720118181818");
        expect(schema("startSequence").decode(tlv)).to.deep.equal(payload);
    });

    it("encodes the string argument used by the stock StopSequence serializer", () => {
        const payload = { sequenceId: "seq-a" };
        const tlv = schema("stopSequence").encode(payload);
        expect(Bytes.toHex(tlv)).to.equal("152c00057365712d6118");
        expect(schema("stopSequence").decode(tlv)).to.deep.equal(payload);
    });

    it("builds the actual Matter invoke paths and command fields", () => {
        const clusterType = ClusterType(cluster()) as Specifier.ClusterLike;
        const cases = [
            { name: "startSequence", commandId: 0x140a0001, fields: start([step]) },
            { name: "stopSequence", commandId: 0x140a0002, fields: { sequenceId: "seq-a" } },
        ];
        for (const { name, commandId, fields } of cases) {
            const invoke = Invoke.Command({ endpoint: EndpointNumber(1), cluster: clusterType, command: name, fields });
            expect(invoke.commandPath).to.deep.equal({ endpointId: 1, clusterId, commandId });
            expect(invoke.timed).to.equal(false);
            expect(Bytes.toHex(TlvAny.encode(invoke.commandFields!))).to.equal(
                Bytes.toHex(schema(name).encode(fields)),
            );
        }
    });

    it("rejects empty and oversized sequences before transmission", () => {
        const encode = (count: number) =>
            schema("startSequence").encode(start(Array.from({ length: count }, () => step)));
        expect(() => encode(1)).not.to.throw();
        expect(() => encode(16)).not.to.throw();
        expect(() => encode(0)).to.throw(/too short/);
        expect(() => encode(17)).to.throw(/too long/);
    });

    it("rejects missing mandatory fields and unsigned integer overflow", () => {
        const encode = (value: unknown) => schema("startSequence").encode(value);
        expect(() => encode({ sequenceId: "seq-a" })).to.throw();
        expect(() => encode(start([{ holdMs: 1000, brightness: 100 }]))).to.throw();
        expect(() => encode(start([{ ...step, transitionMs: -1 }]))).to.throw();
        expect(() => encode(start([{ ...step, transitionMs: 0x100000000 }]))).to.throw();
        expect(() => encode(start([{ ...step, hs: { hue: 256, saturation: 254 } }]))).to.throw();
        expect(() => schema("stopSequence").encode({})).to.throw();
    });
});
