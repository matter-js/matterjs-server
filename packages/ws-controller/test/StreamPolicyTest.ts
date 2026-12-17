/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { StreamUsage } from "@matter/main/types";
import type {
    AllocatedSnapshotStream,
    AllocatedVideoStream,
    AudioEnvelope,
    VideoEnvelope,
} from "../src/camera/cameraTypes.js";
import type { OverlayBounds } from "../src/camera/overlayPolicy.js";
import { parseSdpVideoConstraints, videoCodecLimits } from "../src/camera/sdpConstraints.js";
import {
    encodedPixelRate,
    freeEncodedPixelRate,
    chooseEvictionVictim,
    computeAudioEnvelope,
    computeVideoEnvelope,
    encodersPinned,
    requestVideoLimits,
    findDegradedVideoStream,
    findReusableVideoStream,
    planBitRateFloor,
    planFrameRate,
    satisfiesAudioCallerBounds,
    satisfiesVideoCallerBounds,
    videoCallerBounds,
} from "../src/camera/streamPolicy.js";
import type {
    AudioSelection,
    VideoEnvelopeArgs,
    VideoHints,
    VideoPlan,
    VideoSelection,
} from "../src/camera/streamPolicy.js";
import { NO_OVERLAYS } from "./cameraFixtures.js";

/** `computeVideoEnvelope` with no overlay asked for, which is what most cases are about. */
function videoSelection(args: Omit<VideoEnvelopeArgs, "overlays"> & { overlays?: OverlayBounds }): VideoSelection {
    return computeVideoEnvelope({ overlays: {}, ...args });
}

/** The plan a video selection carries, failing the test when the caller's bounds were unsatisfiable. */
function videoPlan(args: Omit<VideoEnvelopeArgs, "overlays"> & { overlays?: OverlayBounds }): VideoPlan {
    const selection = videoSelection(args);
    if ("unsatisfiable" in selection) {
        throw new Error(`unsatisfiable: ${selection.field} ${selection.requested} against ${selection.limit}`);
    }
    return selection.plan;
}

/** The first window a video selection asks for. */
function videoEnvelope(args: Omit<VideoEnvelopeArgs, "overlays"> & { overlays?: OverlayBounds }): VideoEnvelope {
    return videoPlan(args).envelope;
}

/** The envelope a selection carries, failing the test when the selection was unsatisfiable instead. */
function audioEnvelope(selection: AudioSelection): AudioEnvelope | undefined {
    if ("unsatisfiable" in selection) throw new Error(`unsatisfiable on ${selection.unsatisfiable}`);
    return selection.envelope;
}

/** H.264 = 0, H.265 = 1 in VideoCodecEnum. */
const H264 = 0;
const H265 = 1;

const LIVE_VIEW = 3;
const RECORDING_USAGE = 1;

const CAPABILITIES = {
    sensor: { width: 2560, height: 1440 },
    maxFrameRate: 30,
    minViewport: { width: 640, height: 360 },
    rateDistortionPoints: [
        { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 800000 },
        { codec: H265, resolution: { width: 1280, height: 720 }, minBitRate: 400000 },
        { codec: H264, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 },
    ],
    maxNetworkBandwidth: 8000000,
};

/** What a camera running the reference camera app reports. */
const REFERENCE_CAMERA = {
    sensor: { width: 1920, height: 1080 },
    maxFrameRate: 120,
    minViewport: { width: 640, height: 480 },
    rateDistortionPoints: [{ codec: H264, resolution: { width: 640, height: 480 }, minBitRate: 10000 }],
    maxNetworkBandwidth: 128000000,
};

/**
 * A browser-shaped offer: both codecs in one m-line, each with its own frame-size cap, written in
 * the parameter and the unit its own payload format defines.
 */
const OFFER_H265_8160_H264_3600 = [
    "v=0",
    "o=- 1 1 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "m=video 9 UDP/TLS/RTP/SAVPF 100 102",
    "c=IN IP4 0.0.0.0",
    "a=recvonly",
    "a=rtpmap:100 H265/90000",
    "a=fmtp:100 max-lps=2088960",
    "a=rtpmap:102 H264/90000",
    "a=fmtp:102 max-fs=3600",
    "",
].join("\r\n");

/**
 * An offer that states its ceiling through the H.264 level alone: level 3.1 (`level_idc` 0x1f) is MaxFS
 * 3600 macroblocks in H.264 Table A-1, so 1920x1080 is past what this peer can decode.
 */
const OFFER_H264_LEVEL_3_1_ONLY = [
    "v=0",
    "o=- 1 1 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "m=video 9 UDP/TLS/RTP/SAVPF 102",
    "c=IN IP4 0.0.0.0",
    "a=recvonly",
    "a=rtpmap:102 H264/90000",
    "a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
    "",
].join("\r\n");

const FIREFOX_LIMITS = videoCodecLimits(parseSdpVideoConstraints(OFFER_H264_LEVEL_3_1_ONLY), H264);

/** A receiving video section offering one codec, with `params` as its only `a=fmtp` line. */
function offerWithFmtp(codec: string, params: string): string {
    return [
        "v=0",
        "o=- 1 1 IN IP4 127.0.0.1",
        "s=-",
        "t=0 0",
        "m=video 9 UDP/TLS/RTP/SAVPF 102",
        "c=IN IP4 0.0.0.0",
        "a=recvonly",
        `a=rtpmap:102 ${codec}/90000`,
        `a=fmtp:102 ${params}`,
        "",
    ].join("\r\n");
}

describe("streamPolicy", () => {
    describe("computeVideoEnvelope", () => {
        it("narrows by the selected codec's own level cap, not by another codec's", () => {
            const sdp = parseSdpVideoConstraints(OFFER_H265_8160_H264_3600);
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: videoCodecLimits(sdp, H265),
                hints: undefined,
            });
            const area = envelope.maxResolution.width * envelope.maxResolution.height;
            expect(area).to.be.at.most(8160 * 256);
            expect(area).to.be.above(3600 * 256);
        });

        it("applies the tighter cap when that is the codec selected", () => {
            const sdp = parseSdpVideoConstraints(OFFER_H265_8160_H264_3600);
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: videoCodecLimits(sdp, H264),
                hints: undefined,
            });
            const area = envelope.maxResolution.width * envelope.maxResolution.height;
            expect(area).to.be.at.most(3600 * 256);
        });

        it("narrows by a level the offer states with no max-fs beside it", () => {
            const sdp = parseSdpVideoConstraints(OFFER_H264_LEVEL_3_1_ONLY);
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: videoCodecLimits(sdp, H264),
                hints: undefined,
            });
            const area = envelope.maxResolution.width * envelope.maxResolution.height;
            expect(area).to.be.at.most(3600 * 256);
            expect(envelope.maxResolution).to.deep.equal({ width: 1280, height: 720 });
        });

        describe("a stated max_resolution against the offer's level", () => {
            const PROFILES_4K = {
                sensor: { width: 3840, height: 2160 },
                maxFrameRate: 20,
                minViewport: { width: 640, height: 360 },
                rateDistortionPoints: [
                    { codec: H264, resolution: { width: 640, height: 360 }, minBitRate: 512000 },
                    { codec: H264, resolution: { width: 1920, height: 1080 }, minBitRate: 1280000 },
                    { codec: H264, resolution: { width: 3840, height: 2160 }, minBitRate: 5120000 },
                ],
                maxNetworkBandwidth: 128000000,
            };

            it("asks for a stated max_resolution past the offer's level, at the full frame rate", () => {
                const hints = { maxResolution: { width: 1920, height: 1080 } };
                const envelope = videoEnvelope({
                    capabilities: PROFILES_4K,
                    limits: requestVideoLimits(FIREFOX_LIMITS, hints),
                    hints,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1080 });
                expect(envelope.maxFrameRate).to.equal(20);
                expect(envelope.minBitRate).to.equal(1280000);
            });
        });

        describe("requestVideoLimits", () => {
            const LIMITS = {
                codec: H264,
                maxPixels: 3600 * 256,
                maxPixelsPerSecond: 108000 * 256,
                maxFrameRate: 60,
                maxBitRate: 4,
            };

            it("keeps the offer's limits without a stated max_resolution, or one within them", () => {
                expect(requestVideoLimits(LIMITS, undefined)).to.equal(LIMITS);
                expect(requestVideoLimits(LIMITS, { minResolution: { width: 1920, height: 1080 } })).to.equal(LIMITS);
                expect(requestVideoLimits(LIMITS, { maxResolution: { width: 1280, height: 720 } })).to.equal(LIMITS);
            });

            it("raises the frame size to the coded stated size and the pixel rate in proportion", () => {
                // 1920x1080 codes as 1920x1088; level 3.1 decodes 30 fps at its frame size.
                expect(requestVideoLimits(LIMITS, { maxResolution: { width: 1920, height: 1080 } })).to.deep.equal({
                    codec: H264,
                    maxPixels: 1920 * 1088,
                    maxPixelsPerSecond: 1920 * 1088 * 30,
                    maxFrameRate: 60,
                    maxBitRate: 4,
                });
            });

            it("keeps an offer that states a frame size of 0", () => {
                const zero = { ...LIMITS, maxPixels: 0 };
                expect(requestVideoLimits(zero, { maxResolution: { width: 1920, height: 1080 } })).to.equal(zero);
            });

            it("raises the frame size of an offer without a pixel rate limit", () => {
                const { maxPixelsPerSecond: _, ...frameSizeOnly } = LIMITS;
                expect(
                    requestVideoLimits(frameSizeOnly, { maxResolution: { width: 1920, height: 1080 } }),
                ).to.deep.equal({ ...frameSizeOnly, maxPixels: 1920 * 1088 });
            });

            it("keeps an offer without a frame size limit", () => {
                const pixelRateOnly = { codec: H264, maxPixelsPerSecond: 1 };
                expect(requestVideoLimits(pixelRateOnly, { maxResolution: { width: 1920, height: 1080 } })).to.equal(
                    pixelRateOnly,
                );
            });
        });

        describe("the ceiling before the offer's limits", () => {
            const SENSOR_4K = { ...CAPABILITIES, sensor: { width: 3840, height: 2160 }, maxFrameRate: 20 };

            const SENSOR_60_FPS = { ...CAPABILITIES, maxFrameRate: 60 };

            function beforeOffer(args: Omit<VideoEnvelopeArgs, "overlays">) {
                const selection = videoSelection(args);
                if ("unsatisfiable" in selection) throw new Error(`unsatisfiable: ${selection.field}`);
                return selection.beforeOffer;
            }

            it("states the camera's ceiling when H.264 level 3.1 lowers the frame size", () => {
                const args = {
                    capabilities: SENSOR_4K,
                    limits: videoCodecLimits(parseSdpVideoConstraints(OFFER_H264_LEVEL_3_1_ONLY), H264),
                    hints: undefined,
                };
                expect(beforeOffer(args)).to.deep.equal({
                    maxResolution: { width: 3840, height: 2160 },
                    maxFrameRate: 20,
                });
                const envelope = videoEnvelope(args);
                expect(envelope.maxResolution).to.deep.equal({ width: 1280, height: 720 });
                expect(envelope.maxFrameRate).to.equal(20);
            });

            it("is absent when only the default frame rate cap is below the offer's frame rate", () => {
                expect(
                    beforeOffer({
                        capabilities: SENSOR_60_FPS,
                        limits: { codec: H264, maxFrameRate: 40 },
                        hints: undefined,
                    }),
                ).to.equal(undefined);
            });

            it("states the default frame rate cap when the offer's frame rate is below it", () => {
                expect(
                    beforeOffer({
                        capabilities: SENSOR_60_FPS,
                        limits: { codec: H264, maxFrameRate: 25 },
                        hints: undefined,
                    }),
                ).to.deep.equal({ maxResolution: { width: 2560, height: 1440 }, maxFrameRate: 30 });
            });

            it("states the caller's ceiling when only the offer's frame rate is lower", () => {
                expect(
                    beforeOffer({
                        capabilities: SENSOR_4K,
                        limits: { codec: H264, maxFrameRate: 10 },
                        hints: { maxResolution: { width: 1920, height: 1080 } },
                    }),
                ).to.deep.equal({ maxResolution: { width: 1920, height: 1080 }, maxFrameRate: 20 });
            });

            it("is absent when the caller's ceiling is already within the offer's limits", () => {
                expect(
                    beforeOffer({
                        capabilities: SENSOR_4K,
                        limits: videoCodecLimits(parseSdpVideoConstraints(OFFER_H264_LEVEL_3_1_ONLY), H264),
                        hints: { maxResolution: { width: 1280, height: 720 } },
                    }),
                ).to.equal(undefined);
            });
        });

        describe("the coded frame against the offer's limits", () => {
            const SENSOR_4_3 = { ...CAPABILITIES, sensor: { width: 2560, height: 1920 } };
            const SENSOR_1080P = { ...CAPABILITIES, sensor: { width: 1920, height: 1080 } };

            it("lowers a 4:3 frame under H.264 level 3.1 until its macroblocks fit MaxFS", () => {
                // Area scaling gives 1108x830: 3600 * 256 pixels or less, but 70 x 52 = 3640 macroblocks.
                const envelope = videoEnvelope({
                    capabilities: SENSOR_4_3,
                    limits: videoCodecLimits(parseSdpVideoConstraints(OFFER_H264_LEVEL_3_1_ONLY), H264),
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1104, height: 830 });
            });

            it("lowers a 4:3 frame the same way under a pixel rate that allows one frame a second", () => {
                const envelope = videoEnvelope({
                    capabilities: SENSOR_4_3,
                    limits: { codec: H264, maxPixelsPerSecond: 3600 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1104, height: 830 });
                expect(envelope.maxFrameRate).to.equal(1);
            });

            it("lowers only the side whose step keeps the larger frame", () => {
                // 1920x1080 is exactly 8100 * 256 pixels, but H.264 codes 1088 rows: 120 x 68 = 8160 macroblocks.
                const envelope = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H264, maxPixels: 8100 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1072 });
            });

            it("takes the step that fits over a step that keeps more pixels but does not fit", () => {
                // 1922x1086 codes as 121 x 68 = 8228 macroblocks. Lowering the width keeps more pixels but leaves
                // 120 x 68 = 8160, over 8154; lowering the height leaves 121 x 67 = 8107.
                const envelope = videoEnvelope({
                    capabilities: { ...CAPABILITIES, sensor: { width: 1922, height: 1086 } },
                    limits: { codec: H264, maxPixels: 8154 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1922, height: 1072 });
            });

            it("lowers the side the caller's minimum leaves room on", () => {
                // 1904x1080 codes as 119 x 68 = 8092 macroblocks and keeps the minimum height.
                const envelope = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H264, maxPixels: 8100 * 256 },
                    hints: { minResolution: { width: 1904, height: 1080 } },
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1904, height: 1080 });
            });

            it("keeps the caller's minimum over a step that fits at once", () => {
                // Lowering the height to 1072 fits (121 x 67 = 8107) but breaks the minimum; lowering the width
                // twice keeps it: 1920 codes as 120 x 68 = 8160, 1904 as 119 x 68 = 8092.
                const hints = { minResolution: { width: 1900, height: 1080 } };
                const sensor = { ...CAPABILITIES, sensor: { width: 1922, height: 1080 } };
                const bySize = videoEnvelope({
                    capabilities: sensor,
                    limits: { codec: H264, maxPixels: 8109 * 256 },
                    hints,
                });
                expect(bySize.maxResolution).to.deep.equal({ width: 1904, height: 1080 });
                const byRate = videoEnvelope({
                    capabilities: sensor,
                    limits: { codec: H264, maxPixelsPerSecond: 8109 * 256 },
                    hints,
                });
                expect(byRate.maxResolution).to.deep.equal({ width: 1904, height: 1080 });
            });

            it("keeps the caller's minimum when the frame size and the pixel rate both bound the frame", () => {
                // 816x462 codes as 51 x 29 = 1479 macroblocks: within both limits at 1 fps.
                const envelope = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H264, maxPixels: 8100 * 256, maxPixelsPerSecond: 1485 * 256 },
                    hints: { minResolution: { width: 816, height: 462 } },
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 816, height: 462 });
            });

            it("keeps a frame whose coded size fits exactly", () => {
                const envelope = videoEnvelope({
                    capabilities: { ...CAPABILITIES, sensor: { width: 1280, height: 720 } },
                    limits: { codec: H264, maxPixels: 3600 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1280, height: 720 });
            });

            it("rounds H.265 to 8 samples a side, so 1080 rows fit as they are", () => {
                const envelope = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H265, maxPixels: 8100 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1080 });
            });

            it("lowers a 4:3 frame under H.265 until its coded picture fits", () => {
                // 1108x830 codes as 1112x832 = 925184 samples, over 3600 * 256.
                const envelope = videoEnvelope({
                    capabilities: SENSOR_4_3,
                    limits: { codec: H265, maxPixels: 3600 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1104, height: 830 });
            });

            it("steps a very wide frame down on its long side only", () => {
                // 2528x10 after area scaling; the 10 rows code as one macroblock row and cannot be lowered further.
                // Checks the loop only: H.264's per-side limit of Sqrt(8 * MaxFS) macroblocks is not applied.
                const envelope = videoEnvelope({
                    capabilities: { ...CAPABILITIES, minViewport: undefined, sensor: { width: 4000, height: 16 } },
                    limits: { codec: H264, maxPixels: 100 * 256 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 1600, height: 10 });
            });

            it("stops when no side has a block left to give up", () => {
                const envelope = videoEnvelope({
                    capabilities: { ...CAPABILITIES, minViewport: undefined, sensor: SENSOR_1080P.sensor },
                    limits: { codec: H264, maxPixels: 100 },
                    hints: undefined,
                });
                expect(envelope.maxResolution).to.deep.equal({ width: 12, height: 6 });
            });

            it("allocates the frame rate MaxMBPS allows for the coded frame", () => {
                // 1920x1080 * 14 pixels a second: 14 plain frames, but 13 coded 1920x1088 frames.
                const rate = 1920 * 1080 * 14;
                const h264 = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H264, maxPixelsPerSecond: rate },
                    hints: undefined,
                });
                const h265 = videoEnvelope({
                    capabilities: SENSOR_1080P,
                    limits: { codec: H265, maxPixelsPerSecond: rate },
                    hints: undefined,
                });
                expect(h264.maxFrameRate).to.equal(13);
                expect(h265.maxFrameRate).to.equal(14);
            });

            it("gives a smaller frame size the frame rate MaxMBPS allows for its coded frame", () => {
                // 1920x1080 * 14 pixels a second: 13 coded H.264 frames of 1920x1088.
                const plan = videoPlan({
                    capabilities: SENSOR_4_3,
                    limits: { codec: H264, maxPixelsPerSecond: 1920 * 1080 * 14 },
                    hints: undefined,
                });
                expect(planFrameRate(plan, { width: 1920, height: 1080 })).to.equal(13);
            });
        });

        it("spends the peer's pixel-rate budget on frame size rather than allocating past it", () => {
            // Level 1 (level_idc 0x0a) with max-fs raised to 8160 (RFC 6184 §8.1): the frame size allows
            // 1920x1080, but the level's MaxMBPS of 380160 pixels a second is under one frame per second there.
            const sdp = parseSdpVideoConstraints(offerWithFmtp("H264", "profile-level-id=42e00a;max-fs=8160"));
            const limits = videoCodecLimits(sdp, H264);
            expect(limits.maxPixels).to.equal(8160 * 256);
            expect(limits.maxPixelsPerSecond).to.equal(1485 * 256);
            const envelope = videoEnvelope({ capabilities: CAPABILITIES, limits, hints: undefined });
            const area = envelope.maxResolution.width * envelope.maxResolution.height;
            expect(envelope.maxFrameRate).to.be.at.least(1);
            expect(area * envelope.maxFrameRate).to.be.at.most(1485 * 256);
        });

        it("defaults to the widest resolution the camera reports, at its top frame rate alone", () => {
            const plan = videoPlan({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(plan.envelope.maxResolution).to.deep.equal({ width: 2560, height: 1440 });
            expect(plan.envelope.minResolution).to.deep.equal({ width: 640, height: 360 });
            expect(plan.envelope.minFrameRate).to.equal(30);
            expect(plan.envelope.maxFrameRate).to.equal(30);
            expect(plan.frameRateFloor).to.equal(1);
        });

        it("keeps a caller's minimum frame rate as the floor, not as the window's minimum", () => {
            const plan = videoPlan({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { minFrameRate: 10 },
            });
            expect(plan.envelope.minFrameRate).to.equal(30);
            expect(plan.envelope.maxFrameRate).to.equal(30);
            expect(plan.frameRateFloor).to.equal(10);
        });

        it("ignores a trade-off point that fits the ceiling by pixel count but not by dimension", () => {
            // 1440x1440 has the same pixel count as 1920x1080, so an area test would take its minBitRate.
            const square = {
                ...CAPABILITIES,
                sensor: { width: 1920, height: 1080 },
                rateDistortionPoints: [
                    { codec: H265, resolution: { width: 1440, height: 1440 }, minBitRate: 5000000 },
                    { codec: H265, resolution: { width: 1280, height: 720 }, minBitRate: 400000 },
                ],
            };
            const envelope = videoEnvelope({
                capabilities: square,
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(envelope.minBitRate).to.equal(400000);
        });

        it("takes minBitRate from the trade-off point for the chosen codec", () => {
            expect(
                videoEnvelope({
                    capabilities: CAPABILITIES,
                    limits: { codec: H265 },
                    hints: undefined,
                }).minBitRate,
            ).to.equal(800000);
        });

        it("ignores another codec's trade-off point when it derives the bit-rate floor", () => {
            // Over-reserved bandwidth is taken from every other viewer on the camera (§11.2.1.2.2).
            const mixed = {
                ...CAPABILITIES,
                rateDistortionPoints: [
                    { codec: H264, resolution: { width: 2560, height: 1440 }, minBitRate: 6000000 },
                    { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 800000 },
                ],
            };
            expect(
                videoEnvelope({
                    capabilities: mixed,
                    limits: { codec: H265 },
                    hints: undefined,
                }).minBitRate,
            ).to.equal(800000);
        });

        it("clamps a caller maxBitRate above the camera's network bandwidth to the camera's value", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { maxBitRate: 50000000 },
            });
            expect(envelope.maxBitRate).to.equal(CAPABILITIES.maxNetworkBandwidth);
        });

        it("clamps a caller maxBitRate above the SDP's maxBitRate to the SDP's value", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxBitRate: 3000000 },
                hints: { maxBitRate: 50000000 },
            });
            expect(envelope.maxBitRate).to.equal(3000000);
        });

        it("fails a caller minBitRate above every stated ceiling instead of lowering it", () => {
            expect(
                videoSelection({
                    capabilities: CAPABILITIES,
                    limits: { codec: H265 },
                    hints: { minBitRate: 50000000 },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "min_bit_rate",
                requested: "50000000",
                limit: "8000000",
            });
        });

        it("fails a caller minResolution the sensor cannot reach instead of lowering it", () => {
            expect(
                videoSelection({
                    capabilities: { ...CAPABILITIES, sensor: { width: 1280, height: 720 } },
                    limits: { codec: H265 },
                    hints: { minResolution: { width: 1920, height: 1080 } },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "min_resolution",
                requested: "1920x1080",
                limit: "1280x720",
            });
        });

        it("fails a caller minFrameRate above the sensor's maximum instead of lowering it", () => {
            expect(
                videoSelection({
                    capabilities: CAPABILITIES,
                    limits: { codec: H265 },
                    hints: { minFrameRate: 60 },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "min_frame_rate",
                requested: "60",
                limit: "30",
            });
        });

        it("fails a caller floor the caller's own ceiling excludes", () => {
            const selection = videoSelection({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { minFrameRate: 25, maxFrameRate: 15 },
            });
            expect("unsatisfiable" in selection && selection.unsatisfiable).to.equal("bounds");
        });

        it("keeps the caller's ceiling out of the offer's pixel budget", () => {
            // A 4:3 sensor scaled to a 1920x1080 pixel budget is narrower than 1920 and would fail a 1080p floor.
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, sensor: { width: 2592, height: 1944 } },
                limits: { codec: H265, maxPixels: 1920 * 1080 },
                hints: { minResolution: { width: 1920, height: 1080 }, maxResolution: { width: 1920, height: 1080 } },
            });
            expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1080 });
            expect(envelope.minResolution).to.deep.equal({ width: 1920, height: 1080 });
        });

        it("drops a trade-off floor the camera's own bandwidth cannot carry, instead of pinning min to max", () => {
            // Pinning min == max would take capacity from every other viewer (§11.2.1.2.2).
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, maxNetworkBandwidth: 500000 },
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(envelope.maxBitRate).to.equal(500000);
            expect(envelope.minBitRate).to.equal(1);
        });

        it("keeps a caller floor the camera can reach", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { minFrameRate: 15, minBitRate: 1000000, minResolution: { width: 1280, height: 720 } },
            });
            expect(envelope.minFrameRate).to.equal(30);
            expect(envelope.minBitRate).to.equal(1000000);
            expect(envelope.minResolution).to.deep.equal({ width: 1280, height: 720 });
        });

        it("still clamps a server-derived floor down to the ceiling", () => {
            // The viewport minimum is the camera's statement, not the caller's, so it may give.
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { maxResolution: { width: 320, height: 180 } },
            });
            expect(envelope.minResolution).to.deep.equal({ width: 320, height: 180 });
        });

        it("falls back to the default maxBitRate when no ceiling is stated anywhere", () => {
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, maxNetworkBandwidth: undefined },
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(envelope.maxBitRate).to.equal(8000000);
        });

        it("starts at the default when the camera's network bandwidth is higher", () => {
            // MaxNetworkBandwidth is a link capacity, not what the encoder serves.
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, maxNetworkBandwidth: 128000000 },
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(envelope.maxBitRate).to.equal(8000000);
        });

        it("starts at the default when the offer's bit-rate ceiling is higher", () => {
            const envelope = videoEnvelope({
                capabilities: REFERENCE_CAMERA,
                limits: FIREFOX_LIMITS,
                hints: undefined,
            });
            expect(envelope.maxBitRate).to.equal(8000000);
        });

        it("starts at a caller's ceiling above the default, within the camera's network bandwidth", () => {
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, maxNetworkBandwidth: 20000000 },
                limits: { codec: H265 },
                hints: { maxBitRate: 30000000 },
            });
            expect(envelope.maxBitRate).to.equal(20000000);
        });

        it("starts at a caller's floor above the default", () => {
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, maxNetworkBandwidth: 128000000 },
                limits: { codec: H265 },
                hints: { minBitRate: 10000000 },
            });
            expect(envelope.minBitRate).to.equal(10000000);
            expect(envelope.maxBitRate).to.equal(10000000);
        });

        it("uses the smallest advertised point as the floor when no viewport minimum is reported", () => {
            const envelope = videoEnvelope({
                capabilities: { ...CAPABILITIES, minViewport: undefined },
                limits: { codec: H265 },
                hints: undefined,
            });
            expect(envelope.minResolution).to.deep.equal({ width: 1280, height: 720 });
        });

        it("falls back to the maximum as the floor when the camera reports nothing smaller", () => {
            const envelope = videoEnvelope({
                capabilities: {
                    sensor: { width: 1920, height: 1080 },
                    maxFrameRate: 30,
                    minViewport: undefined,
                    rateDistortionPoints: [],
                    maxNetworkBandwidth: undefined,
                },
                limits: { codec: H264 },
                hints: undefined,
            });
            expect(envelope.minResolution).to.deep.equal({ width: 1920, height: 1080 });
            expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1080 });
        });

        it("narrows the ceiling to the SDP's pixel cap", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxPixels: 1920 * 1080 },
                hints: undefined,
            });
            // 2560x1440 exceeds the cap; scaled down on the same aspect ratio.
            expect(envelope.maxResolution.width * envelope.maxResolution.height).to.be.at.most(1920 * 1080);
        });

        it("rounds a scaled resolution down to even dimensions", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxPixels: 1000000 },
                hints: undefined,
            });
            // Area scaling gives 1332x750, coded as 1336x752; lowering the width to 1328 keeps the larger frame.
            expect(envelope.maxResolution).to.deep.equal({ width: 1328, height: 750 });
        });

        it("narrows the frame rate to the SDP's pixel-rate cap", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxPixelsPerSecond: 2560 * 1440 * 10 },
                hints: undefined,
            });
            expect(envelope.maxFrameRate).to.equal(10);
        });

        it("clamps the floor to the ceiling when the SDP narrows below the viewport minimum", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxPixels: 320 * 180 },
                hints: undefined,
            });
            // H.265 codes 180 rows as 184, so the ceiling is 176 rows.
            expect(envelope.maxResolution).to.deep.equal({ width: 320, height: 176 });
            expect(envelope.minResolution).to.deep.equal({ width: 320, height: 176 });
        });

        it("narrows to explicit caller hints", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: {
                    minResolution: { width: 1280, height: 720 },
                    maxResolution: { width: 1920, height: 1080 },
                    maxFrameRate: 15,
                },
            });
            expect(envelope.minResolution).to.deep.equal({ width: 1280, height: 720 });
            expect(envelope.maxResolution).to.deep.equal({ width: 1920, height: 1080 });
            expect(envelope.maxFrameRate).to.equal(15);
        });

        it("fails a floor that exceeds the ceiling on one dimension while fitting it on pixel count", () => {
            expect(
                videoSelection({
                    capabilities: CAPABILITIES,
                    limits: { codec: H265 },
                    hints: {
                        minResolution: { width: 1440, height: 1440 },
                        maxResolution: { width: 1920, height: 1080 },
                    },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "min_resolution",
                requested: "1440x1440",
                limit: "1920x1080",
            });
        });

        it("clamps a caller ceiling that binds on one dimension only", () => {
            // 2560x1440 against a 3840x1080 ceiling: an area comparison would keep a height the caller ruled out.
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { maxResolution: { width: 3840, height: 1080 } },
            });
            expect(envelope.maxResolution).to.deep.equal({ width: 2560, height: 1080 });
        });

        it("clamps the frame rate to the offer's own max-fr", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265, maxFrameRate: 10 },
                hints: undefined,
            });
            expect(envelope.maxFrameRate).to.equal(10);
        });

        it("never widens past the camera's own bounds when a hint asks for more", () => {
            const envelope = videoEnvelope({
                capabilities: CAPABILITIES,
                limits: { codec: H265 },
                hints: { maxResolution: { width: 7680, height: 4320 }, maxFrameRate: 120 },
            });
            expect(envelope.maxResolution).to.deep.equal({ width: 2560, height: 1440 });
            expect(envelope.maxFrameRate).to.equal(30);
        });

        it("asks first for one frame rate, the best the offer decodes, with a 4000 ms key frame interval", () => {
            const envelope = videoEnvelope({
                capabilities: REFERENCE_CAMERA,
                limits: FIREFOX_LIMITS,
                hints: undefined,
            });
            expect(envelope).to.deep.include({
                minResolution: { width: 640, height: 480 },
                maxResolution: { width: 1280, height: 720 },
                minFrameRate: 30,
                maxFrameRate: 30,
                minBitRate: 10000,
                maxBitRate: 8000000,
                keyFrameInterval: 4000,
            });
        });

        it("asks for one frame rate inside a caller's range, the highest it allows", () => {
            const plan = videoPlan({
                capabilities: REFERENCE_CAMERA,
                limits: FIREFOX_LIMITS,
                hints: { minFrameRate: 15, maxFrameRate: 60 },
            });
            expect(plan.envelope.minFrameRate).to.equal(30);
            expect(plan.envelope.maxFrameRate).to.equal(30);
            expect(plan.frameRateFloor).to.equal(15);
        });
    });

    describe("the bit rate floor of each window", () => {
        const SMALL = { codec: H265, resolution: { width: 640, height: 360 }, minBitRate: 500000 };
        const LARGE = { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 };
        const capabilities = (points: (typeof SMALL)[]) => ({
            sensor: { width: 1920, height: 1080 },
            maxFrameRate: 30,
            minViewport: { width: 640, height: 360 },
            rateDistortionPoints: points,
        });

        for (const [order, points] of [
            ["smallest first", [SMALL, LARGE]],
            ["largest first", [LARGE, SMALL]],
        ] as const) {
            describe(`with trade-off points listed ${order}`, () => {
                const plan = videoPlan({
                    capabilities: capabilities([...points]),
                    limits: { codec: H265 },
                    hints: undefined,
                });

                it("is the trade-off point for the window's own frame size", () => {
                    expect(planBitRateFloor(plan, { width: 1920, height: 1080 })).to.equal(2000000);
                    expect(planBitRateFloor(plan, { width: 960, height: 540 })).to.equal(500000);
                    expect(planBitRateFloor(plan, { width: 640, height: 360 })).to.equal(500000);
                });

                it("asks the first trade-off point's bit rate in the certification window", () => {
                    expect(plan.certificationWindow).to.deep.include({
                        minBitRate: points[0].minBitRate,
                        maxBitRate: points[0].minBitRate,
                    });
                });
            });
        }

        describe("with trade-off points at 1080p and 720p", () => {
            const HD = { codec: H265, resolution: { width: 1280, height: 720 }, minBitRate: 1000000 };
            const plan = videoPlan({
                capabilities: capabilities([LARGE, HD]),
                limits: { codec: H265 },
                hints: undefined,
            });

            it("is the point just below a frame size between two points", () => {
                expect(planBitRateFloor(plan, { width: 1600, height: 900 })).to.equal(1000000);
            });

            it("is the lowest point's bit rate for a frame size below every point", () => {
                expect(planBitRateFloor(plan, { width: 960, height: 540 })).to.equal(1000000);
            });

            it("is the lowest point's bit rate for a plan whose size is below every point", () => {
                const small = videoPlan({
                    capabilities: capabilities([LARGE, HD]),
                    limits: { codec: H265, maxPixels: 960 * 540 },
                    hints: undefined,
                });
                expect(small.envelope.maxResolution).to.deep.equal({ width: 960, height: 536 });
                expect(small.envelope.minBitRate).to.equal(1000000);
            });
        });

        it("is 1 below every trade-off point when the lowest point's bit rate is above the start", () => {
            const plan = videoPlan({
                capabilities: capabilities([LARGE]),
                limits: { codec: H265, maxBitRate: 1500000 },
                hints: undefined,
            });
            expect(planBitRateFloor(plan, { width: 640, height: 360 })).to.equal(1);
        });

        it("is the caller's min_bit_rate at every frame size", () => {
            const plan = videoPlan({
                capabilities: capabilities([SMALL, LARGE]),
                limits: { codec: H265 },
                hints: { minBitRate: 3000000 },
            });
            expect(planBitRateFloor(plan, { width: 640, height: 360 })).to.equal(3000000);
        });
    });

    describe("the certification window", () => {
        const SMALL = { codec: H265, resolution: { width: 640, height: 360 }, minBitRate: 500000 };
        const LARGE = { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 };
        const certification = (
            points: (typeof SMALL)[],
            args: { hints?: VideoHints; maxBitRate?: number; maxNetworkBandwidth?: number } = {},
        ) =>
            videoPlan({
                capabilities: {
                    sensor: { width: 1920, height: 1080 },
                    maxFrameRate: 30,
                    minViewport: { width: 640, height: 360 },
                    rateDistortionPoints: points,
                    maxNetworkBandwidth: args.maxNetworkBandwidth,
                },
                limits: { codec: H265, maxBitRate: args.maxBitRate },
                hints: args.hints,
            }).certificationWindow;

        it("is left out when the caller's min_bit_rate is above the first point", () => {
            expect(certification([SMALL, LARGE], { hints: { minBitRate: 1000000 } })).to.equal(undefined);
        });

        it("is left out when the caller's max_bit_rate is below the first point", () => {
            expect(certification([LARGE, SMALL], { hints: { maxBitRate: 1500000 } })).to.equal(undefined);
        });

        it("is left out when the offer's bit rate ceiling is below the first point", () => {
            expect(certification([LARGE, SMALL], { maxBitRate: 1500000 })).to.equal(undefined);
        });

        it("is kept when the first point is above the default start", () => {
            expect(certification([{ ...LARGE, minBitRate: 10000000 }])).to.deep.include({
                minBitRate: 10000000,
                maxBitRate: 10000000,
            });
        });

        it("is kept when only the camera's network bandwidth is below the first point", () => {
            expect(certification([LARGE, SMALL], { maxNetworkBandwidth: 1500000 })).to.deep.include({
                minBitRate: 2000000,
                maxBitRate: 2000000,
            });
        });
    });

    describe("encodersPinned", () => {
        const video = (videoStreamId: number): AllocatedVideoStream => ({
            videoStreamId,
            overlays: NO_OVERLAYS,
            streamUsage: 3,
            videoCodec: H265,
            minResolution: { width: 640, height: 360 },
            maxResolution: { width: 640, height: 360 },
            minFrameRate: 30,
            maxFrameRate: 30,
            minBitRate: 512000,
            maxBitRate: 512000,
            keyFrameInterval: 4000,
            referenceCount: 1,
        });
        const snapshot = (encodedPixels: boolean, hardwareEncoder: boolean): AllocatedSnapshotStream => ({
            overlays: NO_OVERLAYS,
            snapshotStreamId: 1,
            imageCodec: 0,
            minResolution: { width: 640, height: 360 },
            maxResolution: { width: 640, height: 360 },
            quality: 90,
            referenceCount: 0,
            frameRate: 1,
            encodedPixels,
            hardwareEncoder,
        });
        const pinned = (
            maxConcurrentEncoders: number | undefined,
            videoStreams: AllocatedVideoStream[],
            snapshotStreams = new Array<AllocatedSnapshotStream>(),
            canFree = (): boolean => false,
        ): boolean =>
            encodersPinned({
                maxConcurrentEncoders,
                videoStreams,
                snapshotStreams,
                canFreeVideo: canFree,
                canFreeSnapshot: canFree,
            });

        it("is true when streams that cannot be freed fill every encoder", () => {
            expect(pinned(1, [video(1)])).to.equal(true);
        });

        it("is false while an encoder is left", () => {
            expect(pinned(2, [video(1)])).to.equal(false);
        });

        it("does not count a stream the request can free", () => {
            expect(pinned(1, [video(1)], [], () => true)).to.equal(false);
        });

        it("is false when the camera states no encoder count", () => {
            expect(pinned(undefined, [video(1)])).to.equal(false);
        });

        it("counts a snapshot stream with encoded pixels and a hardware encoder", () => {
            expect(pinned(2, [video(1)], [snapshot(true, true)])).to.equal(true);
        });

        it("does not count a snapshot stream without encoded pixels", () => {
            expect(pinned(2, [video(1)], [snapshot(false, true)])).to.equal(false);
        });

        it("does not count a snapshot stream without a hardware encoder", () => {
            expect(pinned(2, [video(1)], [snapshot(true, false)])).to.equal(false);
        });
    });

    describe("findReusableVideoStream", () => {
        const LIVE_VIEW_H265 = videoCallerBounds({ codec: H265 }, undefined);

        function planOf(envelope: VideoEnvelope, frameRateFloor = envelope.minFrameRate): VideoPlan {
            return {
                envelope,
                frameRateFloor,
                frameRateCeiling: envelope.maxFrameRate,
                allowedFrameRate: envelope.maxFrameRate,
                limits: {},
                bitRatePoints: [],
                frameSizes: [],
                certificationWindow: undefined,
            };
        }

        /** A plan whose frame rate floor is the envelope's own minimum, and a free encoder budget. */
        function reusable(
            streams: AllocatedVideoStream[],
            envelope: VideoEnvelope,
            bounds: ReturnType<typeof videoCallerBounds>,
        ): AllocatedVideoStream | undefined {
            return findReusableVideoStream(streams, planOf(envelope), bounds, () => envelope);
        }

        const REQUEST = {
            codec: H265,
            minResolution: { width: 1920, height: 1080 },
            maxResolution: { width: 1920, height: 1080 },
            minFrameRate: 1,
            maxFrameRate: 30,
            minBitRate: 800000,
            maxBitRate: 4000000,
            keyFrameInterval: 2000,
            overlays: {},
        };

        /** A first window at `maxFrameRate`, the size the request's own. */
        const atRate = (maxFrameRate: number): VideoEnvelope => ({ ...REQUEST, maxFrameRate });

        function stream(
            overrides: Partial<{
                videoStreamId: number;
                streamUsage: number;
                videoCodec: number;
                minResolution: { width: number; height: number };
                maxResolution: { width: number; height: number };
                minFrameRate: number;
                maxFrameRate: number;
                minBitRate: number;
                maxBitRate: number;
                keyFrameInterval: 4000;
                referenceCount: number;
                overlays: Required<OverlayBounds>;
            }> = {},
        ) {
            return {
                videoStreamId: 1,
                overlays: NO_OVERLAYS,
                streamUsage: LIVE_VIEW,
                videoCodec: H265,
                minResolution: { width: 1920, height: 1080 },
                maxResolution: { width: 1920, height: 1080 },
                minFrameRate: 1,
                maxFrameRate: 30,
                minBitRate: 800000,
                maxBitRate: 4000000,
                keyFrameInterval: 4000,
                referenceCount: 0,
                ...overrides,
            };
        }

        describe("with a bit rate floor per frame size", () => {
            const plan = videoPlan({
                capabilities: {
                    sensor: { width: 1920, height: 1080 },
                    maxFrameRate: 30,
                    minViewport: { width: 640, height: 360 },
                    rateDistortionPoints: [
                        { codec: H265, resolution: { width: 640, height: 360 }, minBitRate: 500000 },
                        { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 },
                    ],
                },
                limits: { codec: H265 },
                hints: undefined,
            });
            const smaller = (minBitRate: number) =>
                stream({
                    minResolution: { width: 640, height: 360 },
                    maxResolution: { width: 960, height: 540 },
                    minFrameRate: 30,
                    minBitRate,
                    maxBitRate: 1000000,
                });
            const reused = (candidate: AllocatedVideoStream) =>
                findReusableVideoStream([candidate], plan, LIVE_VIEW_H265, () => atRate(30))?.videoStreamId;

            it("reuses a smaller stream down to the floor of its own frame size", () => {
                expect(reused(smaller(500000))).to.equal(1);
                expect(reused(smaller(400000))).to.equal(undefined);
            });

            it("reuses a stream allocated with the certification window", () => {
                const certified = stream({
                    minResolution: { width: 640, height: 360 },
                    minFrameRate: 30,
                    minBitRate: 500000,
                    maxBitRate: 500000,
                });
                expect(reused(certified)).to.equal(1);
            });

            it("reuses a stream below every trade-off point down to the lowest point's bit rate", () => {
                const hdPlan = videoPlan({
                    capabilities: {
                        sensor: { width: 1920, height: 1080 },
                        maxFrameRate: 30,
                        minViewport: { width: 640, height: 360 },
                        rateDistortionPoints: [
                            { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 },
                            { codec: H265, resolution: { width: 1280, height: 720 }, minBitRate: 1000000 },
                        ],
                    },
                    limits: { codec: H265 },
                    hints: undefined,
                });
                const reusedBy = (minBitRate: number) =>
                    findReusableVideoStream([smaller(minBitRate)], hdPlan, LIVE_VIEW_H265, () => atRate(30))
                        ?.videoStreamId;
                expect(reusedBy(1000000)).to.equal(1);
                expect(reusedBy(900000)).to.equal(undefined);
            });
        });

        it("reuses a stream whose envelope sits inside the request", () => {
            expect(reusable([stream()], REQUEST, LIVE_VIEW_H265)?.videoStreamId).to.equal(1);
        });

        it("reuses a stream above the default frame rate cap, up to the rate the plan allows", () => {
            const fast = stream({ minFrameRate: 30, maxFrameRate: 120 });
            const plan = (allowedFrameRate: number) => ({ ...planOf(REQUEST, 1), allowedFrameRate });
            expect(
                findReusableVideoStream([fast], plan(120), LIVE_VIEW_H265, () => atRate(30))?.videoStreamId,
            ).to.equal(1);
            expect(findReusableVideoStream([fast], plan(60), LIVE_VIEW_H265, () => atRate(30))).to.equal(undefined);
        });

        it("refuses a stream whose floor is below the requested floor", () => {
            // [720p..1080p] may deliver 720p, so it does not satisfy a 1080p floor.
            const candidate = stream({ minResolution: { width: 1280, height: 720 } });
            expect(reusable([candidate], REQUEST, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("refuses a stream whose ceiling is above the requested ceiling", () => {
            const candidate = stream({ maxResolution: { width: 2560, height: 1440 } });
            expect(reusable([candidate], REQUEST, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("refuses a stream using a different codec", () => {
            expect(reusable([stream({ videoCodec: H264 })], REQUEST, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("reuses a stream allocated for another usage", () => {
            const recording = stream({ streamUsage: RECORDING_USAGE });
            expect(reusable([recording], REQUEST, LIVE_VIEW_H265)).to.equal(recording);
        });

        it("reuses a stream the device allocated for its own use", () => {
            const internal = stream({ streamUsage: StreamUsage.Internal });
            expect(reusable([internal], REQUEST, LIVE_VIEW_H265)).to.equal(internal);
        });

        describe("a stated max_resolution", () => {
            const WIDE = { ...REQUEST, minResolution: { width: 640, height: 360 } };
            const SMALL = stream({
                minResolution: { width: 640, height: 360 },
                maxResolution: { width: 640, height: 360 },
            });
            const STATED = videoCallerBounds({ codec: H265 }, { maxResolution: { width: 1920, height: 1080 } });

            it("refuses a running stream smaller than the first window an allocate would ask", () => {
                expect(findReusableVideoStream([SMALL], planOf(WIDE), STATED, () => WIDE)).to.equal(undefined);
            });

            it("reuses a stream that reaches the first window's size", () => {
                expect(findReusableVideoStream([stream()], planOf(WIDE), STATED, () => WIDE)?.videoStreamId).to.equal(
                    1,
                );
            });

            it("reuses the smaller stream when the caller states no size", () => {
                expect(findReusableVideoStream([SMALL], planOf(WIDE), LIVE_VIEW_H265, () => WIDE)).to.equal(SMALL);
            });

            it("reuses the smaller stream when no window fits the encoder budget", () => {
                expect(findReusableVideoStream([SMALL], planOf(WIDE), STATED, () => undefined)).to.equal(SMALL);
            });
        });

        it("prefers a stream of the session's usage among equal candidates", () => {
            const recording = stream({ videoStreamId: 1, streamUsage: RECORDING_USAGE });
            const liveView = stream({ videoStreamId: 2 });
            const found = findReusableVideoStream(
                [recording, liveView],
                planOf(REQUEST),
                LIVE_VIEW_H265,
                () => REQUEST,
                LIVE_VIEW,
            );
            expect(found?.videoStreamId).to.equal(2);
        });

        it("prefers an idle stream of the session's usage over a running stream of another usage", () => {
            const runningRecording = stream({ videoStreamId: 1, streamUsage: RECORDING_USAGE, referenceCount: 1 });
            const idleLiveView = stream({ videoStreamId: 2 });
            const found = findReusableVideoStream(
                [runningRecording, idleLiveView],
                planOf(REQUEST),
                LIVE_VIEW_H265,
                () => REQUEST,
                LIVE_VIEW,
            );
            expect(found?.videoStreamId).to.equal(2);
        });

        it("refuses a stream whose bit-rate ceiling is above the one the caller stated", () => {
            // The envelope admits the stream, so only the caller's own bound refuses it.
            const wide = { ...REQUEST, maxBitRate: 8000000 };
            const bounds = videoCallerBounds({ codec: H265 }, { maxBitRate: 500000 });
            expect(reusable([stream({ maxBitRate: 8000000 })], wide, bounds)).to.equal(undefined);
        });

        it("refuses a stream below the bit-rate floor the caller stated", () => {
            const bounds = videoCallerBounds({ codec: H265 }, { minBitRate: 1000000 });
            expect(reusable([stream()], REQUEST, bounds)).to.equal(undefined);
        });

        it("refuses a stream outside the bit-rate range the server computed", () => {
            // Not a caller bound, so this stream is still available to the degraded rung — flagged.
            const request = { ...REQUEST, maxBitRate: 2000000 };
            expect(reusable([stream()], request, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("prefers a stream whose encoder is already running", () => {
            const idle = stream({ videoStreamId: 1, referenceCount: 0 });
            const running = stream({ videoStreamId: 2, referenceCount: 1 });
            expect(reusable([idle, running], REQUEST, LIVE_VIEW_H265)?.videoStreamId).to.equal(2);
        });

        it("refuses a stream whose frame-rate floor is below the requested floor", () => {
            const request = { ...REQUEST, minFrameRate: 15 };
            expect(reusable([stream({ minFrameRate: 1 })], request, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("measures the frame rate range from the plan's floor, not from its target rate", () => {
            const target = { ...REQUEST, minFrameRate: 30 };
            expect(
                findReusableVideoStream([stream({ minFrameRate: 15 })], planOf(target, 1), LIVE_VIEW_H265, () =>
                    atRate(30),
                )?.videoStreamId,
            ).to.equal(1);
        });

        it("reuses a stream at the frame rate the request would ask for first, below the plan's", () => {
            // The encoder budget leaves room for 15 fps only, so that is what an allocate would ask for.
            const target = { ...REQUEST, minFrameRate: 30 };
            const slower = stream({ minFrameRate: 15, maxFrameRate: 15 });
            expect(
                findReusableVideoStream([slower], planOf(target, 1), LIVE_VIEW_H265, () => atRate(15))?.videoStreamId,
            ).to.equal(1);
            expect(findReusableVideoStream([slower], planOf(target, 1), LIVE_VIEW_H265, () => atRate(30))).to.equal(
                undefined,
            );
        });

        it("reuses a slower stream when no window fits the encoder budget", () => {
            // An allocate could only succeed by freeing room; the stream costs nothing.
            const target = { ...REQUEST, minFrameRate: 30 };
            const slower = stream({ minFrameRate: 15, maxFrameRate: 15 });
            expect(
                findReusableVideoStream([slower], planOf(target, 1), LIVE_VIEW_H265, () => undefined)?.videoStreamId,
            ).to.equal(1);
        });

        it("refuses a stream that does not reach the plan's frame rate", () => {
            expect(reusable([stream({ minFrameRate: 1, maxFrameRate: 5 })], REQUEST, LIVE_VIEW_H265)).to.equal(
                undefined,
            );
        });

        it("refuses a stream whose overlays are not the ones the envelope asked for", () => {
            // An unstated overlay resolves to false, not to "either will do".
            const watermarked = stream({ overlays: { watermarkEnabled: true, osdEnabled: false } });
            const asked = { ...REQUEST, overlays: { watermarkEnabled: false, osdEnabled: false } };
            expect(reusable([watermarked], asked, LIVE_VIEW_H265)).to.equal(undefined);
        });

        it("reuses a stream carrying exactly the overlays the envelope asked for", () => {
            const watermarked = stream({ overlays: { watermarkEnabled: true, osdEnabled: false } });
            const asked = { ...REQUEST, overlays: { watermarkEnabled: true, osdEnabled: false } };
            expect(reusable([watermarked], asked, LIVE_VIEW_H265)?.videoStreamId).to.equal(1);
        });

        it("refuses a stream with the same pixel count but a different aspect ratio", () => {
            // 1440x1440 has the same area as 1920x1080 but is square.
            const square = stream({
                minResolution: { width: 1440, height: 1440 },
                maxResolution: { width: 1440, height: 1440 },
            });
            expect(reusable([square], REQUEST, LIVE_VIEW_H265)).to.equal(undefined);
        });
    });

    describe("satisfiesVideoCallerBounds", () => {
        const STREAM = {
            videoStreamId: 4,
            overlays: NO_OVERLAYS,
            streamUsage: LIVE_VIEW,
            videoCodec: H265,
            minResolution: { width: 1280, height: 720 },
            maxResolution: { width: 2560, height: 1440 },
            minFrameRate: 1,
            maxFrameRate: 30,
            minBitRate: 800000,
            maxBitRate: 4000000,
            keyFrameInterval: 4000,
            referenceCount: 1,
        };

        it("refuses a stream past the pixel budget the offer stated for the selected codec", () => {
            const bounds = videoCallerBounds({ codec: H265, maxPixels: 1280 * 720 }, undefined);
            expect(satisfiesVideoCallerBounds(STREAM, bounds)).to.equal(false);
        });

        describe("the coded frame of a running stream", () => {
            const sized = (width: number, height: number, videoCodec: number) => ({
                ...STREAM,
                videoCodec,
                maxResolution: { width, height },
            });

            it("refuses 1108x830 under H.264 MaxFS 3600, as it is coded as 70 x 52 = 3640 macroblocks", () => {
                const bounds = videoCallerBounds({ codec: H264, maxPixels: 3600 * 256 }, undefined);
                expect(satisfiesVideoCallerBounds(sized(1108, 830, H264), bounds)).to.equal(false);
                expect(satisfiesVideoCallerBounds(sized(1104, 830, H264), bounds)).to.equal(true);
            });

            it("accepts 1112x824 under the same limit for H.265, which rounds to 8 samples a side", () => {
                expect(
                    satisfiesVideoCallerBounds(
                        sized(1112, 824, H265),
                        videoCallerBounds({ codec: H265, maxPixels: 3600 * 256 }, undefined),
                    ),
                ).to.equal(true);
                expect(
                    satisfiesVideoCallerBounds(
                        sized(1112, 824, H264),
                        videoCallerBounds({ codec: H264, maxPixels: 3600 * 256 }, undefined),
                    ),
                ).to.equal(false);
            });

            it("refuses 1920x1080 at 14 fps under H.264 MaxMBPS that decodes 13 coded 1920x1088 frames", () => {
                const rate = 1920 * 1080 * 14;
                const at14 = (videoCodec: number) => ({ ...sized(1920, 1080, videoCodec), maxFrameRate: 14 });
                expect(
                    satisfiesVideoCallerBounds(
                        at14(H264),
                        videoCallerBounds({ codec: H264, maxPixelsPerSecond: rate }, undefined),
                    ),
                ).to.equal(false);
                expect(
                    satisfiesVideoCallerBounds(
                        at14(H265),
                        videoCallerBounds({ codec: H265, maxPixelsPerSecond: rate }, undefined),
                    ),
                ).to.equal(true);
            });
        });

        it("refuses a stream past the frame rate the offer stated", () => {
            const bounds = videoCallerBounds({ codec: H265, maxFrameRate: 15 }, undefined);
            expect(satisfiesVideoCallerBounds(STREAM, bounds)).to.equal(false);
        });

        it("refuses a stream whose size leaves the offer's pixel rate no whole frame per second", () => {
            // 2560x1440 at 380160 pixels a second is 0.10 frames a second; the stream runs at 1.
            const slowest = { ...STREAM, minFrameRate: 1, maxFrameRate: 1 };
            const bounds = videoCallerBounds({ codec: H265, maxPixelsPerSecond: 380160 }, undefined);
            expect(satisfiesVideoCallerBounds(slowest, bounds)).to.equal(false);
        });

        it("refuses a stream past the bit rate the offer stated", () => {
            const bounds = videoCallerBounds({ codec: H265, maxBitRate: 1000000 }, undefined);
            expect(satisfiesVideoCallerBounds(STREAM, bounds)).to.equal(false);
        });

        it("refuses a stream whose overlays differ from the ones the caller stated", () => {
            const watermarked = { ...STREAM, overlays: { watermarkEnabled: true, osdEnabled: false } };
            expect(
                satisfiesVideoCallerBounds(
                    watermarked,
                    videoCallerBounds({ codec: H265 }, { watermarkEnabled: false }),
                ),
            ).to.equal(false);
            expect(
                satisfiesVideoCallerBounds(STREAM, videoCallerBounds({ codec: H265 }, { osdEnabled: true })),
            ).to.equal(false);
        });

        it("accepts any overlays for a caller that stated none, which is the envelope's business", () => {
            const watermarked = { ...STREAM, overlays: { watermarkEnabled: true, osdEnabled: true } };
            expect(satisfiesVideoCallerBounds(watermarked, videoCallerBounds({ codec: H265 }, {}))).to.equal(true);
        });

        it("accepts a stream inside every limit the offer stated", () => {
            const bounds = videoCallerBounds(
                { codec: H265, maxPixels: 2560 * 1440, maxFrameRate: 30, maxBitRate: 4000000 },
                undefined,
            );
            expect(satisfiesVideoCallerBounds(STREAM, bounds)).to.equal(true);
        });
    });

    describe("findDegradedVideoStream", () => {
        /** The bounds of a caller that stated nothing beyond the codec. */
        function bounds(hints?: Parameters<typeof videoCallerBounds>[1], codec = H265) {
            return videoCallerBounds({ codec }, hints);
        }

        const IN_USE_WIDE = {
            videoStreamId: 4,
            overlays: NO_OVERLAYS,
            streamUsage: LIVE_VIEW,
            videoCodec: H265,
            minResolution: { width: 1280, height: 720 },
            maxResolution: { width: 1920, height: 1080 },
            minFrameRate: 1,
            maxFrameRate: 30,
            minBitRate: 800000,
            maxBitRate: 4000000,
            keyFrameInterval: 4000,
            referenceCount: 1,
        };

        it("hands out a wider in-use stream when the caller stated no bounds", () => {
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds())?.videoStreamId).to.equal(4);
        });

        it("refuses a stream below a floor the caller stated", () => {
            // The caller pinned 1080p, so [720p..1080p] may deliver less than asked.
            expect(
                findDegradedVideoStream(
                    [IN_USE_WIDE],
                    bounds({
                        minResolution: { width: 1920, height: 1080 },
                    }),
                ),
            ).to.equal(undefined);
        });

        it("refuses a stream whose width alone is below the floor the caller stated", () => {
            expect(
                findDegradedVideoStream(
                    [IN_USE_WIDE],
                    bounds({
                        minResolution: { width: 1400, height: 700 },
                    }),
                ),
            ).to.equal(undefined);
        });

        it("refuses a stream whose height alone is below the floor the caller stated", () => {
            expect(
                findDegradedVideoStream(
                    [IN_USE_WIDE],
                    bounds({
                        minResolution: { width: 1200, height: 900 },
                    }),
                ),
            ).to.equal(undefined);
        });

        it("refuses a stream above a ceiling the caller stated", () => {
            expect(
                findDegradedVideoStream(
                    [IN_USE_WIDE],
                    bounds({
                        maxResolution: { width: 1280, height: 720 },
                    }),
                ),
            ).to.equal(undefined);
        });

        it("refuses a stream whose width alone is above the ceiling the caller stated", () => {
            expect(
                findDegradedVideoStream(
                    [IN_USE_WIDE],
                    bounds({
                        maxResolution: { width: 1800, height: 1200 },
                    }),
                ),
            ).to.equal(undefined);
        });

        it("refuses a stream below a frame-rate floor the caller stated", () => {
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds({ minFrameRate: 15 }))).to.equal(undefined);
        });

        it("refuses a stream above a frame-rate ceiling the caller stated", () => {
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds({ maxFrameRate: 15 }))).to.equal(undefined);
        });

        it("refuses a stream using a different codec", () => {
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds(undefined, H264))).to.equal(undefined);
        });

        it("refuses a stream below a bit-rate floor the caller stated", () => {
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds({ minBitRate: 1000000 }))).to.equal(undefined);
        });

        it("refuses a stream above a bit-rate ceiling the caller stated", () => {
            // The caller's ceiling is what its link can carry; a 4 Mbit/s stream overruns it.
            expect(findDegradedVideoStream([IN_USE_WIDE], bounds({ maxBitRate: 2000000 }))).to.equal(undefined);
        });

        it("accepts a stream inside the bit-rate bounds the caller stated", () => {
            expect(
                findDegradedVideoStream([IN_USE_WIDE], bounds({ minBitRate: 500000, maxBitRate: 4000000 }))
                    ?.videoStreamId,
            ).to.equal(4);
        });

        it("hands out a stream allocated for another usage", () => {
            const recording = { ...IN_USE_WIDE, streamUsage: RECORDING_USAGE };
            expect(findDegradedVideoStream([recording], bounds())).to.equal(recording);
        });

        it("prefers a stream of the session's usage among equally large ones", () => {
            const recording = { ...IN_USE_WIDE, videoStreamId: 5, streamUsage: RECORDING_USAGE };
            expect(findDegradedVideoStream([recording, IN_USE_WIDE], bounds(), LIVE_VIEW)?.videoStreamId).to.equal(4);
        });

        it("prefers a smaller stream of the session's usage over a larger one of another usage", () => {
            const largerRecording = {
                ...IN_USE_WIDE,
                videoStreamId: 5,
                streamUsage: RECORDING_USAGE,
                maxResolution: { width: 2560, height: 1440 },
            };
            expect(
                findDegradedVideoStream([largerRecording, IN_USE_WIDE], bounds(), LIVE_VIEW)?.videoStreamId,
            ).to.equal(4);
        });

        it("accepts a stream that matches pinned bounds exactly", () => {
            // Matching the pins exactly is not a degradation of anything the caller stated.
            const pinned = {
                ...IN_USE_WIDE,
                minResolution: { width: 1920, height: 1080 },
                maxResolution: { width: 1920, height: 1080 },
            };
            expect(
                findDegradedVideoStream(
                    [pinned],
                    bounds({
                        minResolution: { width: 1920, height: 1080 },
                        maxResolution: { width: 1920, height: 1080 },
                    }),
                )?.videoStreamId,
            ).to.equal(4);
        });

        it("prefers the most capable stream when several degraded candidates qualify", () => {
            const narrow = { ...IN_USE_WIDE, videoStreamId: 5, maxResolution: { width: 1280, height: 720 } };
            const wide = { ...IN_USE_WIDE, videoStreamId: 6, maxResolution: { width: 1920, height: 1080 } };
            expect(findDegradedVideoStream([narrow, wide], bounds())?.videoStreamId).to.equal(6);
        });

        it("refuses a stream with the same pixel count but a different aspect ratio than the pinned bounds", () => {
            // 1440x1440 has the same area as 1920x1080 but is square.
            const square = {
                ...IN_USE_WIDE,
                minResolution: { width: 1440, height: 1440 },
                maxResolution: { width: 1440, height: 1440 },
            };
            expect(
                findDegradedVideoStream(
                    [square],
                    bounds({
                        minResolution: { width: 1920, height: 1080 },
                        maxResolution: { width: 1920, height: 1080 },
                    }),
                ),
            ).to.equal(undefined);
        });
    });

    describe("freeEncodedPixelRate", () => {
        const SENSOR = {
            codec: H265,
            minResolution: { width: 640, height: 360 },
            maxResolution: { width: 2560, height: 1440 },
            minFrameRate: 30,
            maxFrameRate: 30,
            minBitRate: 800000,
            maxBitRate: 4000000,
            keyFrameInterval: 4000,
            overlays: {},
        };
        /** 2560x1440 at 30 fps, i.e. what the envelope above asks the camera to reserve. */
        const SENSOR_RATE = 2560 * 1440 * 30;

        const NO_STREAMS = {
            videoStreams: new Array<AllocatedVideoStream>(),
            snapshotStreams: new Array<AllocatedSnapshotStream>(),
        };

        function videoStream(id: number, width: number, height: number, maxFrameRate: number): AllocatedVideoStream {
            return {
                videoStreamId: id,
                overlays: NO_OVERLAYS,
                streamUsage: LIVE_VIEW,
                videoCodec: H265,
                minResolution: { width, height },
                maxResolution: { width, height },
                minFrameRate: 1,
                maxFrameRate,
                minBitRate: 800000,
                maxBitRate: 4000000,
                keyFrameInterval: 4000,
                referenceCount: 0,
            };
        }

        function snapshotStream(
            width: number,
            height: number,
            frameRate: number,
            encodedPixels: boolean,
        ): AllocatedSnapshotStream {
            return {
                snapshotStreamId: 1,
                overlays: NO_OVERLAYS,
                imageCodec: 0,
                minResolution: { width, height },
                maxResolution: { width, height },
                quality: 90,
                referenceCount: 0,
                frameRate,
                encodedPixels,
                hardwareEncoder: false,
            };
        }

        it("states nothing for a camera that states no budget", () => {
            expect(freeEncodedPixelRate({ maxEncodedPixelRate: undefined, ...NO_STREAMS })).to.equal(undefined);
        });

        it("charges a window its frame size times its frame rate", () => {
            expect(encodedPixelRate(SENSOR)).to.equal(SENSOR_RATE);
        });

        it("subtracts what the camera's video streams reserve", () => {
            const free = freeEncodedPixelRate({
                maxEncodedPixelRate: SENSOR_RATE,
                videoStreams: [videoStream(7, 1280, 720, 30)],
                snapshotStreams: new Array<AllocatedSnapshotStream>(),
            });
            expect(free).to.equal(SENSOR_RATE - 1280 * 720 * 30);
        });

        it("subtracts a snapshot stream the camera counts in its encoded pixel rate, and no other", () => {
            // EncodedPixels false means the stream draws nothing from that budget (§11.2.6.13.8).
            const free = freeEncodedPixelRate({
                maxEncodedPixelRate: SENSOR_RATE,
                videoStreams: new Array<AllocatedVideoStream>(),
                snapshotStreams: [snapshotStream(2560, 1440, 15, true), snapshotStream(2560, 1440, 15, false)],
            });
            expect(free).to.equal(SENSOR_RATE / 2);
        });

        it("can be negative once the camera's streams reserve more than the budget", () => {
            const free = freeEncodedPixelRate({
                maxEncodedPixelRate: 1000,
                videoStreams: [videoStream(7, 640, 360, 30)],
                snapshotStreams: new Array<AllocatedSnapshotStream>(),
            });
            expect(free).to.be.below(0);
        });
    });

    describe("satisfiesAudioCallerBounds", () => {
        const LIVE_VIEW_AUDIO = {
            audioStreamId: 4,
            streamUsage: LIVE_VIEW,
            audioCodec: 0,
            channelCount: 1,
            sampleRate: 48000,
            bitRate: 64000,
            bitDepth: 16,
            referenceCount: 1,
        };

        it("accepts a stream allocated for another usage", () => {
            const recording = { ...LIVE_VIEW_AUDIO, streamUsage: RECORDING_USAGE };
            expect(satisfiesAudioCallerBounds(recording, {})).to.equal(true);
        });

        it("refuses a stream whose sample rate is not the one the caller stated", () => {
            expect(satisfiesAudioCallerBounds(LIVE_VIEW_AUDIO, { sampleRate: 16000 })).to.equal(false);
        });
    });

    describe("chooseEvictionVictim", () => {
        const ANALYSIS_USAGE = 2;
        /** The camera's own ranking: LiveView highest, then Recording, then Analysis. */
        const PRIORITIES = [LIVE_VIEW, RECORDING_USAGE, ANALYSIS_USAGE];

        function idle(id: number, streamUsage: number): AllocatedVideoStream {
            return {
                videoStreamId: id,
                overlays: NO_OVERLAYS,
                streamUsage,
                videoCodec: H265,
                minResolution: { width: 1280, height: 720 },
                maxResolution: { width: 1280, height: 720 },
                minFrameRate: 1,
                maxFrameRate: 30,
                minBitRate: 400000,
                maxBitRate: 4000000,
                keyFrameInterval: 4000,
                referenceCount: 0,
            };
        }

        const oursBy =
            (...ids: number[]) =>
            (stream: AllocatedVideoStream) =>
                ids.includes(stream.videoStreamId);

        it("takes a stream of its own before a foreign one the camera ranks lower", () => {
            // StreamUsagePriorities guides the camera's own arbitration, not which controller pays for a request.
            const ours = idle(30, RECORDING_USAGE);
            const foreign = idle(31, ANALYSIS_USAGE);
            expect(chooseEvictionVictim([ours, foreign], PRIORITIES, oursBy(30))?.videoStreamId).to.equal(30);
            expect(chooseEvictionVictim([foreign, ours], PRIORITIES, oursBy(30))?.videoStreamId).to.equal(30);
        });

        it("ranks by the camera's priorities among its own streams", () => {
            const high = idle(30, RECORDING_USAGE);
            const low = idle(31, ANALYSIS_USAGE);
            expect(chooseEvictionVictim([high, low], PRIORITIES, oursBy(30, 31))?.videoStreamId).to.equal(31);
        });

        it("ranks by the camera's priorities among foreign streams once it holds none of its own", () => {
            const high = idle(30, RECORDING_USAGE);
            const low = idle(31, ANALYSIS_USAGE);
            expect(chooseEvictionVictim([high, low], PRIORITIES, oursBy())?.videoStreamId).to.equal(31);
        });

        it("takes a usage the camera does not rank last of its own, ahead of no foreign stream", () => {
            const unranked = idle(30, 9);
            const foreign = idle(31, ANALYSIS_USAGE);
            expect(chooseEvictionVictim([unranked, foreign], PRIORITIES, oursBy(30))?.videoStreamId).to.equal(30);
            expect(chooseEvictionVictim([unranked, foreign], PRIORITIES, oursBy(31))?.videoStreamId).to.equal(31);
        });

        it("never takes a referenced stream or an Internal one, whoever allocated it", () => {
            const referenced = { ...idle(30, RECORDING_USAGE), referenceCount: 1 };
            const internal = idle(31, StreamUsage.Internal);
            expect(chooseEvictionVictim([referenced, internal], PRIORITIES, oursBy(30, 31))).to.equal(undefined);
        });
    });

    describe("computeAudioEnvelope", () => {
        /** AudioCodecEnum: Opus = 0, AAC-LC = 1. */
        const OPUS = 0;
        const AAC = 1;

        const AUDIO_CAPABILITIES = {
            supportedCodecs: [OPUS],
            maxNumberOfChannels: 2,
            supportedSampleRates: [48000, 16000],
            supportedBitDepths: [16],
        };

        it("picks the camera's codec when the caller offers no SDP", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: undefined,
                }),
            );
            expect(envelope?.codec).to.equal(OPUS);
            expect(envelope?.sampleRate).to.equal(48000);
            expect(envelope?.channelCount).to.equal(2);
            expect(envelope?.bitDepth).to.equal(16);
        });

        it("reports nothing when no codec suits both sides", () => {
            expect(
                computeAudioEnvelope({
                    capabilities: { ...AUDIO_CAPABILITIES, supportedCodecs: [AAC] },
                    sdp: {
                        video: { state: "absent" as const },
                        audio: { state: "receiving" as const, codecs: ["OPUS"] },
                        sendingAudioSections: [],
                        limitsByCodec: new Map(),
                        unreadableCeilingCodecs: new Set<string>(),
                    },
                    hints: undefined,
                }),
            ).to.deep.equal({ envelope: undefined });
        });

        it("keeps the camera's codecs when an offered audio section states none", () => {
            // Static payload types state no codec, so they must not filter out the camera's codecs.
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: { ...AUDIO_CAPABILITIES, supportedCodecs: [OPUS, AAC] },
                    sdp: {
                        video: { state: "absent" as const },
                        audio: { state: "receiving" as const },
                        sendingAudioSections: [],
                        limitsByCodec: new Map(),
                        unreadableCeilingCodecs: new Set<string>(),
                    },
                    hints: undefined,
                }),
            );
            expect(envelope?.codec).to.equal(OPUS);
        });

        it("narrows to a caller codec preference", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: { ...AUDIO_CAPABILITIES, supportedCodecs: [OPUS, AAC] },
                    sdp: undefined,
                    hints: { codecs: ["AAC"] },
                }),
            );
            expect(envelope?.codec).to.equal(AAC);
        });

        it("describes no envelope when the caller's codec preference leaves the camera nothing", () => {
            // Only the manager knows whether the caller asked for audio, so failing is its decision.
            expect(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { codecs: ["AAC"] },
                }),
            ).to.deep.equal({ envelope: undefined });
        });

        it("describes no envelope for a hint codec name the device has no matching number for", () => {
            expect(
                computeAudioEnvelope({
                    capabilities: { ...AUDIO_CAPABILITIES, supportedCodecs: [OPUS, AAC] },
                    sdp: undefined,
                    hints: { codecs: ["UNKNOWN_CODEC"] },
                }),
            ).to.deep.equal({ envelope: undefined });
        });

        it("reports nothing, without failing, when the offer shares no codec with the camera", () => {
            // The caller stated no codec, so an audio-less session drops nothing it asked for.
            expect(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: {
                        video: { state: "absent" as const },
                        audio: { state: "receiving" as const, codecs: ["AAC"] },
                        sendingAudioSections: [],
                        limitsByCodec: new Map(),
                        unreadableCeilingCodecs: new Set<string>(),
                    },
                    hints: undefined,
                }),
            ).to.deep.equal({ envelope: undefined });
        });

        it("reports a sample rate the camera cannot serve ahead of a codec the offer ruled out", () => {
            // Both are unmet; the sample rate is the value the caller can actually change.
            expect(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: {
                        video: { state: "absent" as const },
                        audio: { state: "receiving" as const, codecs: ["AAC"] },
                        sendingAudioSections: [],
                        limitsByCodec: new Map(),
                        unreadableCeilingCodecs: new Set<string>(),
                    },
                    hints: { codecs: ["OPUS"], sampleRate: 44100 },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "sample_rate",
                requested: "44100",
                limit: "48000, 16000",
            });
        });

        it("does not filter by codec on an SDP audio m-line marked absent", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: {
                        video: { state: "receiving" as const },
                        audio: { state: "absent" as const },
                        sendingAudioSections: [],
                        limitsByCodec: new Map(),
                        unreadableCeilingCodecs: new Set<string>(),
                    },
                    hints: undefined,
                }),
            );
            expect(envelope?.codec).to.equal(OPUS);
        });

        it("fails a channel count above what the camera states, rather than clamping it", () => {
            expect(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { channelCount: 8 },
                }),
            ).to.deep.equal({ unsatisfiable: "bounds", field: "channel_count", requested: "8", limit: "2" });
        });

        it("uses a channel count the camera can serve", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { channelCount: 1 },
                }),
            );
            expect(envelope?.channelCount).to.equal(1);
        });

        it("uses a requested sample rate the camera supports", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { sampleRate: 16000 },
                }),
            );
            expect(envelope?.sampleRate).to.equal(16000);
        });

        it("fails a sample rate the camera does not list, rather than substituting its own", () => {
            expect(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { sampleRate: 44100 },
                }),
            ).to.deep.equal({
                unsatisfiable: "bounds",
                field: "sample_rate",
                requested: "44100",
                limit: "48000, 16000",
            });
        });

        it("keeps the caller's bit rate rather than the default", () => {
            const envelope = audioEnvelope(
                computeAudioEnvelope({
                    capabilities: AUDIO_CAPABILITIES,
                    sdp: undefined,
                    hints: { bitRate: 32000 },
                }),
            );
            expect(envelope?.bitRate).to.equal(32000);
        });
    });
});
