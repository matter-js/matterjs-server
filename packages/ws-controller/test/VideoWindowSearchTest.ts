/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Resolution, VideoEnvelope } from "../src/camera/cameraTypes.js";
import { computeVideoEnvelope, encodedPixelRate } from "../src/camera/streamPolicy.js";
import type { VideoEnvelopeArgs, VideoPlan } from "../src/camera/streamPolicy.js";
import { firstVideoWindow, videoRetryWindow, VideoWindowSearch } from "../src/camera/videoWindowSearch.js";
import type { VideoRefusal } from "../src/camera/videoWindowSearch.js";

const H265 = 1;

const WINDOW: VideoEnvelope = {
    overlays: {},
    codec: H265,
    minResolution: { width: 640, height: 360 },
    maxResolution: { width: 2560, height: 1440 },
    minFrameRate: 30,
    maxFrameRate: 30,
    minBitRate: 800000,
    maxBitRate: 8000000,
    keyFrameInterval: 4000,
};

const PLAN: VideoPlan = {
    envelope: WINDOW,
    frameRateFloor: 1,
    frameRateCeiling: 30,
    allowedFrameRate: 30,
    limits: {},
    bitRatePoints: [],
    frameSizes: [],
    certificationWindow: undefined,
};

const ANY_BUDGET = (): boolean => true;

function summary(window: VideoEnvelope): string {
    const { maxResolution, minFrameRate, maxFrameRate, maxBitRate } = window;
    return `${maxResolution.width}x${maxResolution.height}@${minFrameRate}-${maxFrameRate} ${maxBitRate}`;
}

/**
 * Drives a search the way the allocate ladder does. `camera` answers each window sent; `room` says
 * whether a stream can be freed when the search asks for one.
 */
function walk(
    plan: VideoPlan,
    camera: (window: VideoEnvelope) => VideoRefusal | "accepted",
    options: { room?: () => boolean; fits?: (window: VideoEnvelope) => boolean } = {},
): { asked: string[]; outcome: "accepted" | "giveUp"; search: VideoWindowSearch } {
    const search = new VideoWindowSearch(plan, options.fits ?? ANY_BUDGET);
    const asked = new Array<string>();
    for (let moves = 0; moves < 100; moves++) {
        const move = search.move;
        if (move.kind === "giveUp") return { asked, outcome: "giveUp", search };
        if (move.kind === "makeRoom") {
            asked.push("makeRoom");
            if (options.room?.() === true) search.roomMade();
            else search.noRoom();
            continue;
        }
        asked.push(summary(move.window));
        const answer = camera(move.window);
        if (answer === "accepted") return { asked, outcome: "accepted", search };
        search.refused(answer);
    }
    throw new Error("the search did not end");
}

const unservable = (): VideoRefusal => "unservable";
const capacity = (): VideoRefusal => "capacity";

function plan(args: Omit<VideoEnvelopeArgs, "overlays">): VideoPlan {
    const selection = computeVideoEnvelope({ overlays: {}, ...args });
    if ("unsatisfiable" in selection) throw new Error(`unsatisfiable: ${selection.field}`);
    return selection.plan;
}

describe("VideoWindowSearch", () => {
    describe("an unservable window", () => {
        it("gives up bit rate first, then frame rate, and frame size last", () => {
            expect(walk(PLAN, unservable).asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "2560x1440@30-30 4000000",
                "2560x1440@30-30 2000000",
                "2560x1440@30-30 1000000",
                "2560x1440@30-30 800000",
                "2560x1440@15-15 800000",
                "2560x1440@7-7 800000",
                "1280x720@30-30 800000",
                "1280x720@15-15 800000",
                "1280x720@7-7 800000",
                "640x360@30-30 800000",
                "640x360@15-15 800000",
                "640x360@7-7 800000",
            ]);
        });

        it("keeps the frame size and gives up frame rate, for a camera serving its full size only at 30 fps", () => {
            const fast = { ...PLAN, envelope: { ...WINDOW, minFrameRate: 60, maxFrameRate: 60 }, frameRateCeiling: 60 };
            const { asked, outcome } = walk(fast, window =>
                window.maxFrameRate > 30 || window.maxBitRate > 800000 ? "unservable" : "accepted",
            );
            expect(outcome).to.equal("accepted");
            expect(asked.at(-1)).to.equal("2560x1440@30-30 800000");
        });

        it("reaches a camera that serves only 7 fps", () => {
            const { asked, outcome } = walk(PLAN, window => (window.maxFrameRate > 7 ? "unservable" : "accepted"));
            expect(outcome).to.equal("accepted");
            expect(asked.at(-1)).to.equal("2560x1440@7-7 800000");
        });

        it("asks a smaller frame size at the highest frame rate the offer allows there", () => {
            // The offer decodes 2560x1440 at 15 fps only, so 1280x720 at up to 60, capped at 30.
            const bounded: VideoPlan = {
                ...PLAN,
                envelope: { ...WINDOW, minFrameRate: 15, maxFrameRate: 15 },
                limits: { maxPixelsPerSecond: 2560 * 1440 * 15 },
            };
            expect(walk(bounded, unservable).asked.slice(5, 9)).to.deep.equal([
                "2560x1440@7-7 800000",
                "2560x1440@3-3 800000",
                "1280x720@30-30 800000",
                "1280x720@15-15 800000",
            ]);
        });

        it("keeps the frame rate when it shrinks the frame size for capacity", () => {
            const bounded: VideoPlan = {
                ...PLAN,
                envelope: { ...WINDOW, minFrameRate: 15, maxFrameRate: 15 },
                limits: { maxPixelsPerSecond: 2560 * 1440 * 15 },
            };
            expect(walk(bounded, capacity).asked.slice(0, 2)).to.deep.equal([
                "2560x1440@15-15 8000000",
                "1280x720@15-15 8000000",
            ]);
        });
    });

    describe("the frame size steps", () => {
        /** The distinct frame sizes a camera refusing every window is asked, in order. */
        function sizesAsked(frameSizes: Resolution[], minResolution = WINDOW.minResolution): string[] {
            const { asked } = walk({ ...PLAN, envelope: { ...WINDOW, minResolution }, frameSizes }, unservable);
            return [...new Set(asked.map(window => window.split("@")[0]))];
        }

        it("stops at a trade-off point size between the ceiling and the first halving", () => {
            expect(sizesAsked([{ width: 1920, height: 1080 }])).to.deep.equal([
                "2560x1440",
                "1920x1080",
                "1280x720",
                "640x360",
            ]);
        });

        it("asks a point size equal to a halving once", () => {
            expect(sizesAsked([{ width: 1280, height: 720 }])).to.deep.equal(["2560x1440", "1280x720", "640x360"]);
        });

        it("skips a point size wider than the ceiling", () => {
            expect(sizesAsked([{ width: 2600, height: 1000 }])).to.deep.equal(["2560x1440", "1280x720", "640x360"]);
        });

        it("skips a point size below the minimum resolution on one side", () => {
            expect(sizesAsked([{ width: 1600, height: 500 }], { width: 960, height: 540 })).to.deep.equal([
                "2560x1440",
                "1280x720",
                "960x540",
            ]);
        });

        it("skips a point size taller than the ceiling", () => {
            expect(sizesAsked([{ width: 1000, height: 1500 }])).to.deep.equal(["2560x1440", "1280x720", "640x360"]);
        });

        it("skips a point size narrower than the minimum resolution", () => {
            expect(sizesAsked([{ width: 900, height: 800 }], { width: 960, height: 540 })).to.deep.equal([
                "2560x1440",
                "1280x720",
                "960x540",
            ]);
        });

        it("lets the first window within the budget reach the last frame size step", () => {
            const plan = { ...PLAN, frameSizes: [{ width: 1920, height: 1080 }] };
            const fits = (window: VideoEnvelope) =>
                window.maxResolution.width * window.maxResolution.height <= 640 * 360;
            expect(firstVideoWindow(plan, fits)?.maxResolution).to.deep.equal({ width: 640, height: 360 });
        });

        it("caps the frame rate at what the offer decodes at a size step that codes larger", () => {
            // 1250x678 has the smaller area but codes as 1264x688 in H.264's 16-pixel blocks, more than 1264x672.
            const plan: VideoPlan = {
                ...PLAN,
                envelope: { ...WINDOW, codec: 0, minFrameRate: 60, maxFrameRate: 60 },
                frameRateCeiling: 60,
                limits: { maxPixelsPerSecond: 1264 * 672 * 60 },
                frameSizes: [
                    { width: 1264, height: 672 },
                    { width: 1250, height: 678 },
                ],
            };
            const window = videoRetryWindow(plan, { bitRate: 0, frameRate: 0, resolution: 3, frameRateTarget: 60 });
            expect(window.maxResolution).to.deep.equal({ width: 1250, height: 678 });
            expect(window.maxFrameRate).to.equal(Math.floor((1264 * 672 * 60) / (1264 * 688)));
        });

        it("halves the frame rate before it caps it at what the offer decodes", () => {
            const plan: VideoPlan = {
                ...PLAN,
                envelope: { ...WINDOW, codec: 0, minFrameRate: 15, maxFrameRate: 60 },
                frameRateFloor: 15,
                frameRateCeiling: 60,
                limits: { maxPixelsPerSecond: 1264 * 672 * 60 },
                frameSizes: [
                    { width: 1264, height: 672 },
                    { width: 1250, height: 678 },
                ],
            };
            const window = videoRetryWindow(plan, { bitRate: 0, frameRate: 1, resolution: 3, frameRateTarget: 60 });
            expect(window.maxResolution).to.deep.equal({ width: 1250, height: 678 });
            expect(window.maxFrameRate).to.equal(30);
        });

        it("skips a point size below the second halving", () => {
            expect(sizesAsked([{ width: 480, height: 270 }], { width: 320, height: 180 })).to.deep.equal([
                "2560x1440",
                "1280x720",
                "640x360",
            ]);
        });
    });

    describe("a window refused for capacity", () => {
        it("never lowers the bit rate, and lowers the frame rate only when no room can be made", () => {
            expect(walk(PLAN, capacity).asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "640x360@15-15 8000000",
                "makeRoom",
                "640x360@7-7 8000000",
                "makeRoom",
            ]);
        });

        it("returns to the best servable window once room was made", () => {
            let freed = false;
            const { asked, outcome } = walk(
                PLAN,
                window => (freed && window.maxResolution.width === 2560 ? "accepted" : "capacity"),
                {
                    room: () => {
                        if (freed) return false;
                        freed = true;
                        return true;
                    },
                },
            );
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "2560x1440@30-30 8000000",
            ]);
        });

        it("returns to the window refused for capacity, not the one an unservable step reached", () => {
            let freed = false;
            const { asked } = walk(
                PLAN,
                window => {
                    if (window.maxBitRate > 2000000) return "unservable";
                    return freed ? "accepted" : "capacity";
                },
                {
                    room: () => {
                        freed = true;
                        return true;
                    },
                },
            );
            expect(asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "2560x1440@30-30 4000000",
                "2560x1440@30-30 2000000",
                "1280x720@30-30 2000000",
                "640x360@30-30 2000000",
                "makeRoom",
                "2560x1440@30-30 2000000",
            ]);
        });

        it("takes a refused frame rate step from a servable window as the floor, and ends there", () => {
            const { asked, outcome } = walk(PLAN, window => (window.maxFrameRate < 30 ? "unservable" : "capacity"));
            expect(outcome).to.equal("giveUp");
            expect(asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "640x360@15-15 8000000",
                "makeRoom",
            ]);
        });

        it("lowers the frame rate from the smallest size it already tried, after room ran out", () => {
            let rooms = 1;
            const { asked } = walk(PLAN, capacity, { room: () => rooms-- > 0 });
            expect(asked.slice(0, 9)).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "640x360@15-15 8000000",
            ]);
        });

        it("asks a window again only after room was made since the camera refused it", () => {
            let rooms = 3;
            const sinceRoom = [new Array<string>()];
            const { asked } = walk(
                PLAN,
                window => {
                    sinceRoom[sinceRoom.length - 1].push(summary(window));
                    return "capacity";
                },
                {
                    room: () => {
                        if (rooms-- <= 0) return false;
                        sinceRoom.push(new Array<string>());
                        return true;
                    },
                },
            );
            expect(asked.filter(entry => entry === "makeRoom").length).to.be.greaterThan(3);
            for (const windows of sinceRoom) expect(new Set(windows).size).to.equal(windows.length);
        });

        it("tries the smaller sizes again after room was made, before it takes another stream", () => {
            let rooms = 0;
            const { asked, outcome } = walk(
                PLAN,
                window => (rooms > 0 && window.maxResolution.width <= 1280 ? "accepted" : "capacity"),
                { room: () => ++rooms <= 2 },
            );
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "640x360@30-30 8000000",
                "makeRoom",
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
            ]);
        });

        it("does not return to a window the camera refused as unservable once room was made", () => {
            // Another controller may allocate meanwhile, so the budget after room is made can be tighter.
            let tight = false;
            const { asked, outcome } = walk(
                PLAN,
                window => {
                    if (window.maxResolution.width === 1280 && window.maxBitRate === 8000000) return "unservable";
                    return tight ? "accepted" : "capacity";
                },
                {
                    fits: window => !tight || window.maxResolution.width <= 1280,
                    room: () => {
                        tight = true;
                        return true;
                    },
                },
            );
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal([
                "2560x1440@30-30 8000000",
                "1280x720@30-30 8000000",
                "1280x720@30-30 4000000",
                "640x360@30-30 4000000",
                "makeRoom",
                "1280x720@30-30 4000000",
            ]);
        });
        it("asks the window refused for capacity as it is after room was made, when no step is left", () => {
            const fixed: VideoPlan = {
                ...PLAN,
                envelope: {
                    ...WINDOW,
                    minResolution: { width: 1280, height: 720 },
                    maxResolution: { width: 1280, height: 720 },
                    minBitRate: 2000000,
                    maxBitRate: 2000000,
                },
            };
            let roomMade = false;
            const { asked, outcome } = walk(
                fixed,
                window => {
                    if (window.maxFrameRate < 30) return "unservable";
                    return roomMade ? "accepted" : "capacity";
                },
                {
                    fits: window => window.maxFrameRate < 15,
                    room: () => (roomMade = true),
                },
            );
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal([
                "1280x720@7-7 2000000",
                "1280x720@30-30 2000000",
                "makeRoom",
                "1280x720@30-30 2000000",
            ]);
        });
    });

    describe("the bit rate floor", () => {
        const SMALL = { codec: H265, resolution: { width: 640, height: 360 }, minBitRate: 500000 };
        const LARGE = { codec: H265, resolution: { width: 1920, height: 1080 }, minBitRate: 2000000 };
        const OFF_CHAIN = { ...LARGE, minBitRate: 3000000 };
        const pointsPlan = (points: (typeof SMALL)[]) =>
            plan({
                capabilities: {
                    sensor: { width: 1920, height: 1080 },
                    maxFrameRate: 30,
                    minViewport: { width: 640, height: 360 },
                    rateDistortionPoints: points,
                },
                limits: { codec: H265 },
                hints: undefined,
            });

        for (const [order, reversed] of [
            ["smallest first", false],
            ["largest first", true],
        ] as const) {
            const listed = (points: (typeof SMALL)[]) => (reversed ? [...points].reverse() : points);

            it(`is the trade-off point for each window's own size, with points listed ${order}`, () => {
                let accepted: VideoEnvelope | undefined;
                const { asked, outcome } = walk(pointsPlan(listed([SMALL, LARGE])), window => {
                    if (window.maxResolution.width > 960 || window.maxBitRate >= 1500000) return "unservable";
                    accepted = window;
                    return "accepted";
                });
                expect(outcome).to.equal("accepted");
                expect(asked).to.deep.equal([
                    "1920x1080@30-30 8000000",
                    "1920x1080@30-30 4000000",
                    "1920x1080@30-30 2000000",
                    "1920x1080@15-15 2000000",
                    "1920x1080@7-7 2000000",
                    "960x540@30-30 2000000",
                    "960x540@30-30 1000000",
                ]);
                expect(accepted?.minBitRate).to.equal(500000);
            });

            it(`keeps the halvings taken across a size step, with points listed ${order}`, () => {
                const { asked } = walk(pointsPlan(listed([SMALL, OFF_CHAIN])), unservable);
                expect(asked).to.deep.equal([
                    "1920x1080@30-30 8000000",
                    "1920x1080@30-30 4000000",
                    "1920x1080@30-30 3000000",
                    "1920x1080@15-15 3000000",
                    "1920x1080@7-7 3000000",
                    "960x540@30-30 2000000",
                    "960x540@30-30 1000000",
                    "960x540@30-30 500000",
                    "960x540@15-15 500000",
                    "960x540@7-7 500000",
                    "640x360@30-30 500000",
                    "640x360@15-15 500000",
                    "640x360@7-7 500000",
                    // The certification window, unless it is the full-size window already refused.
                    ...(reversed ? [] : ["1920x1080@30-30 500000"]),
                ]);
            });
        }

        it("halves to the floor of the size the budget fits, not of the size the search wanted", () => {
            let accepted: VideoEnvelope | undefined;
            const { asked, outcome } = walk(
                pointsPlan([SMALL, LARGE]),
                window => {
                    if (window.maxBitRate > 1000000) return "unservable";
                    accepted = window;
                    return "accepted";
                },
                { fits: window => encodedPixelRate(window) <= 960 * 540 * 30 },
            );
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal([
                "960x540@30-30 8000000",
                "960x540@30-30 4000000",
                "960x540@30-30 2000000",
                "960x540@30-30 1000000",
            ]);
            expect(accepted?.minBitRate).to.equal(500000);
        });
    });

    describe("the encoder budget", () => {
        const UP_TO_720P_30 = (window: VideoEnvelope): boolean => encodedPixelRate(window) <= 1280 * 720 * 30;

        it("asks the largest frame size the budget carries, at the same frame rate", () => {
            const { asked, search } = walk(PLAN, () => "accepted", { fits: UP_TO_720P_30 });
            expect(asked).to.deep.equal(["1280x720@30-30 8000000"]);
            const accepted = videoRetryWindow(PLAN, { bitRate: 0, frameRate: 0, resolution: 1 });
            expect(search.budgetNarrowing(accepted)).to.deep.equal({ maxResolution: { width: 2560, height: 1440 } });
        });

        it("lowers the frame rate for the budget only once no frame size fits", () => {
            const { asked } = walk(PLAN, () => "accepted", {
                fits: window => encodedPixelRate(window) <= 640 * 360 * 15,
            });
            expect(asked).to.deep.equal(["640x360@15-15 8000000"]);
        });

        it("asks the camera before it makes room, and returns to the best window after", () => {
            let freed = false;
            const { asked } = walk(PLAN, () => (freed ? "accepted" : "capacity"), {
                fits: () => freed,
                room: () => {
                    freed = true;
                    return true;
                },
            });
            expect(asked).to.deep.equal(["640x360@30-30 8000000", "makeRoom", "2560x1440@30-30 8000000"]);
        });

        it("makes no room while the camera accepts what the budget predicted it would not", () => {
            const { asked, outcome } = walk(PLAN, () => "accepted", { fits: () => false, room: () => true });
            expect(outcome).to.equal("accepted");
            expect(asked).to.deep.equal(["640x360@30-30 8000000"]);
        });

        it("after making room, asks a smaller size the budget now carries instead of making room again", () => {
            // Not even 640x360 at 7 fps fits at first, so the budget cannot pick a window.
            let free = 1000000;
            let rooms = 0;
            const fits = (window: VideoEnvelope): boolean => encodedPixelRate(window) <= free;
            const { asked } = walk(PLAN, window => (fits(window) ? "accepted" : "capacity"), {
                fits,
                room: () => {
                    rooms += 1;
                    free += 30000000;
                    return true;
                },
            });
            expect(rooms).to.equal(1);
            expect(asked).to.deep.equal(["640x360@30-30 8000000", "makeRoom", "1280x720@30-30 8000000"]);
        });

        it("restores a frame rate the budget lowered once the camera refuses it, and keeps the floor", () => {
            // The size is pinned, the camera serves nothing under 30 fps, and nothing can be freed.
            const pinned: VideoPlan = { ...PLAN, envelope: { ...WINDOW, minResolution: WINDOW.maxResolution } };
            const { asked, outcome, search } = walk(
                pinned,
                window => (window.maxFrameRate < 30 ? "unservable" : "capacity"),
                { fits: window => encodedPixelRate(window) <= 2560 * 1440 * 7 },
            );
            expect(outcome).to.equal("giveUp");
            expect(asked).to.deep.equal(["2560x1440@7-7 8000000", "2560x1440@30-30 8000000", "makeRoom"]);
            expect(search.outcome).to.equal("capacity");
        });

        it("reports nothing narrowed when the camera, not the budget, made the request give up size", () => {
            // Bit rate and frame rate cannot step, so a refused full size is given up for 1280x720.
            const sizeOnly: VideoPlan = {
                ...PLAN,
                envelope: { ...WINDOW, minBitRate: WINDOW.maxBitRate },
                frameRateFloor: 30,
            };
            const refusals: VideoRefusal[] = ["unservable", "capacity"];
            for (const refusal of refusals) {
                const { asked, search } = walk(sizeOnly, window =>
                    window.maxResolution.width === 2560 ? refusal : "accepted",
                );
                expect(asked.at(-1)).to.equal("1280x720@30-30 8000000");
                const accepted = videoRetryWindow(sizeOnly, { bitRate: 0, frameRate: 0, resolution: 1 });
                expect(search.budgetNarrowing(accepted)).to.equal(undefined);
            }
        });
    });

    describe("the certification window", () => {
        const CERTIFICATION: VideoEnvelope = { ...WINDOW, minFrameRate: 30, minBitRate: 800000, maxBitRate: 800000 };
        const CERTIFIED: VideoPlan = {
            ...PLAN,
            envelope: { ...WINDOW, minFrameRate: 60, maxFrameRate: 60 },
            frameRateCeiling: 60,
            certificationWindow: { ...CERTIFICATION, maxFrameRate: 60 },
        };

        it("is asked once the steps run out and every refusal was unservable", () => {
            const { asked, outcome } = walk(CERTIFIED, window =>
                window.minFrameRate === 30 && window.maxFrameRate === 60 ? "accepted" : "unservable",
            );
            expect(outcome).to.equal("accepted");
            expect(asked.at(-1)).to.equal("2560x1440@30-60 800000");
            expect(asked.filter(window => window === "2560x1440@30-60 800000")).to.have.length(1);
        });

        it("is told apart from a refused step window with the same ceilings", () => {
            // The step at 800000 bit/s has the same ceilings, but its bit rate range starts at 100000.
            const envelope = { ...WINDOW, minBitRate: 100000, maxBitRate: 6400000 };
            const sameCeilings: VideoPlan = {
                ...PLAN,
                envelope,
                certificationWindow: { ...envelope, minBitRate: 800000, maxBitRate: 800000 },
            };
            const { asked, outcome } = walk(sameCeilings, window =>
                window.minBitRate === 800000 ? "accepted" : "unservable",
            );
            expect(asked).to.include("2560x1440@30-30 800000");
            expect(outcome).to.equal("accepted");
        });

        it("takes the last ask the limit leaves", () => {
            const search = new VideoWindowSearch(CERTIFIED, ANY_BUDGET, 3);
            const asked = new Array<string>();
            for (let move = search.move; move.kind === "ask"; move = search.move) {
                asked.push(summary(move.window));
                search.refused("unservable");
            }
            expect(asked).to.deep.equal([
                "2560x1440@60-60 8000000",
                "2560x1440@60-60 4000000",
                "2560x1440@30-60 800000",
            ]);
        });

        it("is not asked once the camera refused a window for capacity", () => {
            const { asked } = walk(CERTIFIED, window => (window.maxBitRate === 8000000 ? "capacity" : "unservable"));
            expect(asked).to.not.include("2560x1440@30-60 800000");
        });

        it("is asked again after room was made when the camera refused it for capacity", () => {
            let freed = false;
            const { asked, outcome } = walk(
                CERTIFIED,
                window => {
                    if (window.minFrameRate !== 30 || window.maxFrameRate !== 60) return "unservable";
                    return freed ? "accepted" : "capacity";
                },
                {
                    room: () => {
                        freed = true;
                        return true;
                    },
                },
            );
            expect(outcome).to.equal("accepted");
            expect(asked.slice(-3)).to.deep.equal(["2560x1440@30-60 800000", "makeRoom", "2560x1440@30-60 800000"]);
        });
    });

    it("reports capacity as the reason once the camera refused any window for capacity", () => {
        const search = new VideoWindowSearch(PLAN, ANY_BUDGET);
        expect(search.outcome).to.equal("unservable");
        search.refused("capacity");
        search.noRoom();
        search.refused("unservable");
        expect(search.outcome).to.equal("capacity");
    });

    it("skips a step that leaves the window unchanged", () => {
        const pinned = { ...WINDOW, minResolution: WINDOW.maxResolution, minBitRate: WINDOW.maxBitRate };
        expect(walk({ ...PLAN, envelope: pinned, frameRateFloor: 30 }, unservable).asked).to.deep.equal([
            "2560x1440@30-30 8000000",
        ]);
    });

    it("keeps every window inside the caller's bounds and the offer's ceilings", () => {
        const capabilities = {
            sensor: { width: 2560, height: 1440 },
            maxFrameRate: 60,
            minViewport: { width: 640, height: 360 },
            rateDistortionPoints: [{ codec: H265, resolution: { width: 1280, height: 720 }, minBitRate: 400000 }],
            maxNetworkBandwidth: 8000000,
        };
        const bounded = plan({
            capabilities,
            limits: { codec: H265, maxPixels: 1920 * 1080, maxPixelsPerSecond: 1920 * 1080 * 40 },
            hints: {
                minFrameRate: 20,
                maxFrameRate: 50,
                minBitRate: 3000000,
                maxBitRate: 6000000,
                minResolution: { width: 1280, height: 720 },
            },
        });
        const windows = new Array<VideoEnvelope>();
        const search = new VideoWindowSearch(bounded, ANY_BUDGET);
        for (let move = search.move; move.kind === "ask"; move = search.move) {
            windows.push(move.window);
            search.refused("unservable");
        }
        expect(windows.length).to.be.greaterThan(3);
        for (const window of windows) {
            expect(window.minFrameRate).to.equal(window.maxFrameRate);
            expect(window.maxFrameRate).to.be.within(20, 50);
            expect(window.maxFrameRate * window.maxResolution.width * window.maxResolution.height).to.be.at.most(
                1920 * 1080 * 40,
            );
            expect(window.minBitRate).to.equal(3000000);
            expect(window.maxBitRate).to.be.within(3000000, 6000000);
            expect(window.maxResolution.width).to.be.within(1280, 1920);
            expect(window.maxResolution.height).to.be.within(720, 1080);
        }
    });

    describe("firstVideoWindow", () => {
        it("is the plan's window when the budget carries it", () => {
            expect(firstVideoWindow(PLAN, ANY_BUDGET)).to.deep.equal(WINDOW);
        });

        it("is the first window the budget lets through", () => {
            const first = firstVideoWindow(PLAN, window => encodedPixelRate(window) <= 1280 * 720 * 30);
            expect(first === undefined ? undefined : summary(first)).to.equal("1280x720@30-30 8000000");
        });

        it("is nothing when no window fits the budget", () => {
            expect(firstVideoWindow(PLAN, () => false)).to.equal(undefined);
        });
    });
});
