/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Resolution, VideoBudgetNarrowing, VideoEnvelope } from "./cameraTypes.js";
import type { VideoPlan } from "./streamPolicy.js";
import { halveResolution, planBitRateFloor, planFrameRate, sameVideoEnvelope, withFrameRate } from "./streamPolicy.js";

export type VideoRetryDimension = "bitRate" | "frameRate" | "resolution";

/** How many times each ceiling of a {@link VideoPlan} is halved. */
export interface VideoRetrySteps extends Readonly<Record<VideoRetryDimension, number>> {
    /**
     * The rate frame rate counts down from; the plan's first rate when absent. A size step for an
     * unservable window starts it again at the highest rate the smaller size allows.
     */
    readonly frameRateTarget?: number;
}

export const NO_RETRY_STEPS: VideoRetrySteps = { bitRate: 0, frameRate: 0, resolution: 0 };

/**
 * Windows asked per request, eviction retries included; bounds how long the endpoint lock is held. A
 * camera refusing everything from a start of at most 8 Mbit/s takes 1 + B + 2 + 3 × (S − 1): B bit rate
 * halvings (at most 22, from 8 Mbit/s to a floor of 1), 2 frame rate steps, and for each of the S − 1
 * frame sizes after the first ({@link frameSizeSteps}) a size step and 2 frame rate steps. A size step keeps the halvings
 * taken, so all sizes together halve at most as often as the lowest floor needs. With trade-off point
 * sizes between the halvings the cap can cut the smallest sizes.
 */
export const MAX_VIDEO_ASKS = 32;

type BoundedDimension = Exclude<VideoRetryDimension, "bitRate">;
type BoundedLimits = Readonly<Record<BoundedDimension, number>>;

/** How often frame rate is halved; frame size steps are {@link frameSizeSteps}. */
const FRAME_RATE_STEPS = 2;

/**
 * Frame rate and frame size are bounded, so a camera refusing everything fails after a known number
 * of attempts. Bit rate is not ({@link bitRateSteps}).
 */
function boundedLimits(plan: VideoPlan): BoundedLimits {
    return { frameRate: FRAME_RATE_STEPS, resolution: frameSizeSteps(plan).length - 1 };
}

/**
 * The frame sizes a search steps through, largest first: the envelope's ceiling, each side halved twice, and
 * the trade-off point sizes between the ceiling and the second halving. A tested camera refused every range
 * whose maximum was not one of its point sizes, so 2560x1440 steps to a 1920x1080 point before 1280x720.
 */
function frameSizeSteps(plan: VideoPlan): Resolution[] {
    const { maxResolution: ceiling, minResolution: floor } = plan.envelope;
    const once = halveResolution(ceiling, floor);
    const twice = halveResolution(once, floor);
    const area = (size: Resolution) => size.width * size.height;
    const between = plan.frameSizes.filter(
        size =>
            size.width <= ceiling.width &&
            size.height <= ceiling.height &&
            size.width >= floor.width &&
            size.height >= floor.height &&
            area(size) < area(ceiling) &&
            area(size) > area(twice),
    );
    const steps = new Map<string, Resolution>();
    for (const size of [ceiling, once, twice, ...between]) steps.set(`${size.width}x${size.height}`, size);
    return [...steps.values()].sort((a, b) => area(b) - area(a));
}

/**
 * The bit rate halvings that reach the floor of the frame size `resolutionSteps` size steps make: the
 * trade-off point for that size. Profiles hide their bit rate ceilings (a tested camera caps at
 * 2 Mbit/s), so no fixed count reaches them.
 */
function bitRateSteps(plan: VideoPlan, resolutionSteps: number): number {
    const floor = planBitRateFloor(plan, retryResolution(plan, resolutionSteps));
    let steps = 0;
    for (let rate = plan.envelope.maxBitRate; rate > floor; rate = Math.max(floor, Math.floor(rate / 2))) {
        steps += 1;
    }
    return steps;
}

interface RetryDimensionTraits {
    /**
     * No attribute states how low the camera goes, so a lower value can make a servable window
     * unservable. Resolution has `MinViewport`, bit rate the rate-distortion trade-off point.
     */
    readonly unpublishedFloor: boolean;
    /** Lowering it charges the encoder budget less (`MaxEncodedPixelRate`, §11.2.7.2). */
    readonly chargesEncoder: boolean;
}

type RetryDimension =
    | (RetryDimensionTraits & { readonly name: "bitRate"; readonly unpublishedFloor: false })
    | (RetryDimensionTraits & { readonly name: BoundedDimension });

/**
 * The order an unservable window is narrowed in: the quality given up first comes first. Bit rate
 * first, since no attribute publishes a profile's bit rate ceiling (a tested camera refuses anything
 * over 2 Mbit/s). Then frame rate, then frame size: a stream keeps its frame size longest, so a camera
 * serving 1080p only at 30 fps gets 1080p at 30 rather than 480p at 60.
 */
const RETRY_DIMENSIONS: readonly RetryDimension[] = [
    { name: "bitRate", unpublishedFloor: false, chargesEncoder: false },
    { name: "frameRate", unpublishedFloor: true, chargesEncoder: true },
    { name: "resolution", unpublishedFloor: false, chargesEncoder: true },
];

/**
 * The plan's window with each ceiling lowered as often as `steps` says, never below its floor. The frame rate
 * never exceeds what the offer decodes at the window's frame size, applied after the halvings so a cap does not
 * halve a rate that still fits: a later size step can code larger than an earlier one when trade-off point
 * sizes are not multiples of the codec's block size.
 */
export function videoRetryWindow(plan: VideoPlan, steps: VideoRetrySteps): VideoEnvelope {
    const { envelope, frameRateFloor } = plan;
    const maxResolution = retryResolution(plan, steps.resolution);
    let frameRate = Math.max(frameRateFloor, steps.frameRateTarget ?? envelope.maxFrameRate);
    for (let taken = 0; taken < steps.frameRate; taken++) {
        frameRate = Math.max(frameRateFloor, Math.floor(frameRate / 2));
    }
    frameRate = Math.max(frameRateFloor, Math.min(frameRate, planFrameRate(plan, maxResolution)));
    const minBitRate = planBitRateFloor(plan, maxResolution);
    let maxBitRate = envelope.maxBitRate;
    for (let taken = 0; taken < steps.bitRate; taken++) {
        maxBitRate = Math.max(minBitRate, Math.floor(maxBitRate / 2));
    }
    return { ...withFrameRate(envelope, frameRate), maxResolution, minBitRate, maxBitRate };
}

function retryResolution(plan: VideoPlan, steps: number): Resolution {
    const sizes = frameSizeSteps(plan);
    return sizes[Math.min(steps, sizes.length - 1)];
}

/**
 * The camera's answer to a window: `unservable` (DynamicConstraintError: outside every profile) or
 * `capacity` (ResourceExhausted). The reference camera app checks profiles first, so a window refused
 * for capacity is servable. Only the camera refuses: the encoder budget predicts, it never refuses.
 */
export type VideoRefusal = "unservable" | "capacity";

interface Step {
    readonly from: VideoRetrySteps;
    readonly dimension: RetryDimension;
}

/** `makeRoom`: free a stream, then call `roomMade`, or `noRoom` when nothing could be freed. */
export type VideoSearchMove =
    | { readonly kind: "ask"; readonly window: VideoEnvelope }
    | { readonly kind: "makeRoom" }
    | { readonly kind: "giveUp" };

/** `budgetLoweredRate`: the budget, not the camera, lowered the frame rate on the way to `steps`. */
interface Fitted {
    readonly steps: VideoRetrySteps;
    readonly fits: boolean;
    readonly budgetLoweredRate: boolean;
    /** The steps after the budget's size steps and before any frame rate step; equal to `steps` when it lowered no rate. */
    readonly beforeRate: VideoRetrySteps;
}

/**
 * The window to ask instead of `wanted` when `wanted` costs more than the free encoder budget: the
 * capacity order, frame size first at the same rate, then frame rate. When nothing fits, the smallest
 * size at the wanted rate, which the camera then decides on.
 */
function fitToBudget(
    plan: VideoPlan,
    wanted: VideoRetrySteps,
    limits: BoundedLimits,
    fits: (window: VideoEnvelope) => boolean,
): Fitted {
    let steps = wanted;
    if (fits(videoRetryWindow(plan, steps))) return { steps, fits: true, budgetLoweredRate: false, beforeRate: steps };
    for (let count = steps.resolution + 1; count <= limits.resolution; count++) {
        steps = { ...steps, resolution: count };
        if (fits(videoRetryWindow(plan, steps)))
            return { steps, fits: true, budgetLoweredRate: false, beforeRate: steps };
    }
    const beforeRate = steps;
    for (let count = steps.frameRate + 1; count <= limits.frameRate; count++) {
        const slower = { ...beforeRate, frameRate: count };
        if (fits(videoRetryWindow(plan, slower))) {
            return { steps: slower, fits: true, budgetLoweredRate: true, beforeRate };
        }
    }
    return { steps: beforeRate, fits: false, budgetLoweredRate: false, beforeRate };
}

/**
 * The only thing that changes a request window. It walks the windows of a {@link VideoPlan}, best
 * first; every window lies inside the plan, so inside the caller's bounds and the offer's decode
 * ceiling.
 *
 * - `fits` is the encoder budget, and it only predicts: a window it rejects is replaced by the first
 *   one in the capacity order that fits ({@link fitToBudget}), which is then asked. Only the camera's
 *   answers count as refusals, so nothing is freed before the camera itself answers ResourceExhausted.
 * - A step never proposes a window the camera refused, compared as the budget would fit it. An
 *   unservable refusal holds for the whole search; a capacity refusal only until room is made, since
 *   the freed room may carry the window. `roomMade` returns to the best window refused for capacity
 *   (through the budget, now with the freed room), and the restore below asks the window at the higher
 *   rate even when the camera refused it.
 * - Each window's bit rate floor is the trade-off point for its own frame size. A size step keeps the
 *   bit rate halvings taken, so halving goes on from there down to the smaller size's floor.
 * - Unservable: lower the first dimension in {@link RETRY_DIMENSIONS} order that can still step. A
 *   frame size step starts frame rate again at the highest rate the smaller size allows.
 * - Capacity: lower a dimension that charges the encoder and has a published floor, keeping the frame
 *   rate so the window charges less; without one, ask for room. Only when no room can be made, lower
 *   one with an unpublished floor.
 * - Unservable right after a frame rate lowered for capacity: the rate before is restored. If the
 *   camera refused that window for capacity, it was servable and the step found the camera's floor,
 *   which becomes the frame rate limit, and the search goes on as after that capacity refusal. If only
 *   the budget lowered the rate, that window is asked as it is. The refusal is not kept as a limit, so
 *   a later step can have the budget lower the frame rate to the same rate again.
 * - Last rung: while the camera has refused every window as unservable, the plan's certification
 *   window is asked once, when the steps run out or on the last ask `askLimit` leaves. Refused for
 *   capacity, it is asked again after room is made.
 * - At most `askLimit` windows are asked.
 */
export class VideoWindowSearch {
    readonly #plan: VideoPlan;
    readonly #fits: (window: VideoEnvelope) => boolean;
    /** The steps asked last, and the steps the search wanted before the budget moved them. */
    #asked = NO_RETRY_STEPS;
    #wanted = NO_RETRY_STEPS;
    #budgetBefore: VideoRetrySteps | undefined;
    #limits: BoundedLimits;
    #lastStep: Step | undefined;
    #refused = new Array<{ readonly window: VideoEnvelope; readonly refusal: VideoRefusal }>();
    #bestServable: VideoRetrySteps | undefined;
    /** The first steps the camera refused for capacity since room was last made: servable. */
    #capacityRefused: VideoRetrySteps | undefined;
    #capacitySeen = false;
    #budgetMoved = false;
    readonly #askLimit: number;
    #asks = 0;
    #askedWindow: VideoEnvelope;
    #lastRungAsked = false;
    #move: VideoSearchMove;

    constructor(plan: VideoPlan, fits: (window: VideoEnvelope) => boolean, askLimit = MAX_VIDEO_ASKS) {
        this.#plan = plan;
        this.#fits = fits;
        this.#askLimit = askLimit;
        this.#limits = boundedLimits(plan);
        this.#askedWindow = plan.envelope;
        this.#move = this.#settle(this.#propose(NO_RETRY_STEPS, undefined));
    }

    get move(): VideoSearchMove {
        return this.#move;
    }

    /** Asks the camera can still be given, which is what makes freeing room worth it. */
    get asksLeft(): number {
        return this.#askLimit - this.#asks;
    }

    /**
     * Why the search ended without a stream: `capacity` once the camera refused any window for
     * capacity, since it can serve that one and only room is missing.
     */
    get outcome(): VideoRefusal {
        return this.#capacitySeen ? "capacity" : "unservable";
    }

    /** The first window's ceilings the budget made the request give up; undefined when it cost nothing. */
    budgetNarrowing(accepted: VideoEnvelope): VideoBudgetNarrowing | undefined {
        if (!this.#budgetMoved) return undefined;
        const first = this.#plan.envelope;
        const rateLowered = accepted.maxFrameRate < first.maxFrameRate;
        const sizeLowered =
            accepted.maxResolution.width < first.maxResolution.width ||
            accepted.maxResolution.height < first.maxResolution.height;
        if (!rateLowered && !sizeLowered) return undefined;
        return {
            ...(rateLowered ? { maxFrameRate: first.maxFrameRate } : {}),
            ...(sizeLowered ? { maxResolution: first.maxResolution } : {}),
        };
    }

    /** The camera's answer to the window of the last `ask`. */
    refused(refusal: VideoRefusal): void {
        this.#move = this.#settle(this.#answered(refusal));
    }

    roomMade(): void {
        this.#refused = this.#refused.filter(entry => entry.refusal === "unservable");
        this.#move = this.#settle(this.#afterRoom());
    }

    noRoom(): void {
        this.#move = this.#settle(
            this.#lastRungAsked
                ? { kind: "giveUp" }
                : this.#step(
                      RETRY_DIMENSIONS.filter(dimension => dimension.unpublishedFloor && dimension.chargesEncoder),
                      "capacity",
                  ),
        );
    }

    /**
     * Every move passes here: the ask limit, and the certification window as the last rung while
     * every refusal was unservable.
     */
    #settle(move: VideoSearchMove): VideoSearchMove {
        const certification = this.#plan.certificationWindow;
        const lastRungOpen =
            certification !== undefined &&
            !this.#lastRungAsked &&
            !this.#capacitySeen &&
            !this.#refused.some(entry => sameVideoEnvelope(entry.window, certification));
        if (lastRungOpen && (move.kind === "giveUp" || (move.kind === "ask" && this.asksLeft === 1))) {
            this.#lastRungAsked = true;
            return this.#count({ kind: "ask", window: certification });
        }
        if (move.kind === "ask") {
            if (this.asksLeft === 0) return { kind: "giveUp" };
            return this.#count(move);
        }
        return move;
    }

    #count(move: { readonly kind: "ask"; readonly window: VideoEnvelope }): VideoSearchMove {
        this.#asks += 1;
        this.#askedWindow = move.window;
        return move;
    }

    #afterRoom(): VideoSearchMove {
        if (this.#lastRungAsked) return { kind: "ask", window: this.#askedWindow };
        const best = this.#bestServable ?? this.#wanted;
        const capacityRefused = this.#capacityRefused;
        this.#bestServable = undefined;
        this.#capacityRefused = undefined;
        const move = this.#propose(best, undefined);
        if (move.kind === "ask" && this.#refused.some(entry => sameVideoEnvelope(entry.window, move.window))) {
            const stepped = this.#after("unservable");
            // A stream was freed for this search, so it asks at least once more.
            if (stepped.kind === "giveUp" && capacityRefused !== undefined) return this.#askAsIs(capacityRefused);
            return stepped;
        }
        return move;
    }

    #answered(refusal: VideoRefusal): VideoSearchMove {
        if (refusal === "capacity") {
            this.#capacitySeen = true;
            this.#capacityRefused ??= this.#asked;
        }
        this.#refused.push({ window: this.#askedWindow, refusal });
        if (this.#lastRungAsked) return refusal === "capacity" ? { kind: "makeRoom" } : { kind: "giveUp" };
        if (refusal === "unservable" && this.#budgetBefore !== undefined) {
            return this.#askAsIs(this.#budgetBefore);
        }
        const lastStep = this.#lastStep;
        if (
            refusal === "unservable" &&
            lastStep?.dimension.unpublishedFloor &&
            this.#refusalOf(lastStep.from) === "capacity"
        ) {
            const name = lastStep.dimension.name;
            this.#limits = { ...this.#limits, [name]: lastStep.from[name] };
            this.#asked = lastStep.from;
            this.#wanted = lastStep.from;
            return this.#after("capacity");
        }
        return this.#after(refusal);
    }

    #after(refusal: VideoRefusal): VideoSearchMove {
        if (refusal === "unservable") return this.#step(RETRY_DIMENSIONS, refusal);
        this.#bestServable ??= this.#wanted;
        const safe = RETRY_DIMENSIONS.filter(dimension => dimension.chargesEncoder && !dimension.unpublishedFloor);
        const move = this.#step(safe, "capacity");
        return move.kind === "giveUp" ? { kind: "makeRoom" } : move;
    }

    /**
     * Steps over windows the camera already refused, so a later step starts from the furthest one. An
     * unservable window steps from what the search wanted, which the budget then fits again; a window
     * refused for capacity steps from what was asked, since it must charge the encoder less, so a size
     * step then keeps the frame rate.
     */
    #step(dimensions: readonly RetryDimension[], refusal: VideoRefusal): VideoSearchMove {
        let position = refusal === "unservable" ? this.#wanted : this.#asked;
        for (const dimension of dimensions) {
            const limit =
                dimension.name === "bitRate"
                    ? bitRateSteps(this.#plan, this.#fitted(position).resolution)
                    : this.#limits[dimension.name];
            for (let count = position[dimension.name] + 1; count <= limit; count++) {
                const next =
                    dimension.name === "resolution" && refusal === "unservable"
                        ? {
                              ...position,
                              resolution: count,
                              frameRate: 0,
                              frameRateTarget: planFrameRate(this.#plan, retryResolution(this.#plan, count)),
                          }
                        : { ...position, [dimension.name]: count };
                if (this.#isRefused(next)) {
                    position = next;
                    continue;
                }
                return this.#propose(next, { from: position, dimension });
            }
        }
        this.#asked = position;
        return { kind: "giveUp" };
    }

    /** Asks for `wanted`, or for the window the budget points to instead. */
    #propose(wanted: VideoRetrySteps, lastStep: Step | undefined): VideoSearchMove {
        const fitted = fitToBudget(this.#plan, wanted, this.#limits, this.#fits);
        if (!sameSteps(fitted.steps, wanted)) this.#budgetMoved = true;
        this.#wanted = wanted;
        this.#asked = fitted.steps;
        this.#lastStep = lastStep;
        this.#budgetBefore = fitted.budgetLoweredRate ? fitted.beforeRate : undefined;
        return { kind: "ask", window: videoRetryWindow(this.#plan, fitted.steps) };
    }

    /** Asks for `steps` whatever the budget predicts: the camera decides. */
    #askAsIs(steps: VideoRetrySteps): VideoSearchMove {
        this.#wanted = steps;
        this.#asked = steps;
        this.#lastStep = undefined;
        this.#budgetBefore = undefined;
        return { kind: "ask", window: videoRetryWindow(this.#plan, steps) };
    }

    /** The steps `steps` would be asked as. */
    #fitted(steps: VideoRetrySteps): VideoRetrySteps {
        return fitToBudget(this.#plan, steps, this.#limits, this.#fits).steps;
    }

    /** Whether the camera refused the window `steps` would be asked as. */
    #isRefused(steps: VideoRetrySteps): boolean {
        const window = videoRetryWindow(this.#plan, this.#fitted(steps));
        return this.#refused.some(entry => sameVideoEnvelope(entry.window, window));
    }

    /** The camera's latest answer for the window these steps make. */
    #refusalOf(steps: VideoRetrySteps): VideoRefusal | undefined {
        const window = videoRetryWindow(this.#plan, steps);
        return this.#refused.filter(entry => sameVideoEnvelope(entry.window, window)).at(-1)?.refusal;
    }
}

function sameSteps(a: VideoRetrySteps, b: VideoRetrySteps): boolean {
    return (
        a.bitRate === b.bitRate &&
        a.frameRate === b.frameRate &&
        a.resolution === b.resolution &&
        a.frameRateTarget === b.frameRateTarget
    );
}

/**
 * The first window an allocate would ask that the encoder budget `fits` carries, or undefined when no
 * window fits, so an allocate could only succeed by freeing room or if the camera accepts a window the
 * budget said would not fit.
 */
export function firstVideoWindow(plan: VideoPlan, fits: (window: VideoEnvelope) => boolean): VideoEnvelope | undefined {
    const fitted = fitToBudget(plan, NO_RETRY_STEPS, boundedLimits(plan), fits);
    return fitted.fits ? videoRetryWindow(plan, fitted.steps) : undefined;
}
