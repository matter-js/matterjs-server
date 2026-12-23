/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { CameraAvStreamManagement } from "@matter/main/clusters/camera-av-stream-management";
import { StreamUsage } from "@matter/main/types";
import type {
    AllocatedAudioStream,
    AllocatedSnapshotStream,
    AllocatedVideoStream,
    AudioEnvelope,
    Resolution,
    VideoEnvelope,
} from "./cameraTypes.js";
import type { OverlayBounds } from "./overlayPolicy.js";
import { overlaysMatch } from "./overlayPolicy.js";
import type { SdpVideoConstraints, SelectedVideoCodecLimits, VideoCodecLimits } from "./sdpConstraints.js";
import { receivableCodecs } from "./sdpConstraints.js";
import { audioCodecName } from "./wireNames.js";

/**
 * The only value a tested camera accepted in raw `VideoStreamAllocate` probes (2000, 3000, 3999, 5000 and
 * 8000 were refused with DynamicConstraintError); the reference camera app uses it for every stream.
 */
export const KEY_FRAME_INTERVAL_MS = 4000;
const DEFAULT_MAX_BIT_RATE = 8000000;
/**
 * The frame rate ceiling when the caller states no `max_frame_rate`. Cameras accept rates their encoder
 * cannot deliver: a tested camera accepted 640x480 at 90 fps and sent black video.
 */
const DEFAULT_MAX_FRAME_RATE = 30;

export interface RateDistortionPoint {
    codec: number;
    resolution: Resolution;
    minBitRate: number;
}

export interface VideoCapabilities {
    sensor: Resolution;
    maxFrameRate: number;
    minViewport?: Resolution;
    rateDistortionPoints: RateDistortionPoint[];
    maxNetworkBandwidth?: number;
}

/** A stated field is a hard bound; an absent one is left to the server. */
export interface VideoRangeBounds {
    minResolution?: Resolution;
    maxResolution?: Resolution;
    minFrameRate?: number;
    maxFrameRate?: number;
    minBitRate?: number;
    maxBitRate?: number;
}

export interface VideoHints extends VideoRangeBounds, OverlayBounds {
    codecs?: string[];
}

/** `limits` is the offer's decode ceiling for the resolved codec, which no ladder rung may give up. */
export interface VideoCallerBounds extends VideoRangeBounds {
    limits: SelectedVideoCodecLimits;
    overlays: OverlayBounds;
}

export function videoCallerBounds(limits: SelectedVideoCodecLimits, hints: VideoHints | undefined): VideoCallerBounds {
    return {
        limits,
        minResolution: hints?.minResolution,
        maxResolution: hints?.maxResolution,
        minFrameRate: hints?.minFrameRate,
        maxFrameRate: hints?.maxFrameRate,
        minBitRate: hints?.minBitRate,
        maxBitRate: hints?.maxBitRate,
        overlays: { watermarkEnabled: hints?.watermarkEnabled, osdEnabled: hints?.osdEnabled },
    };
}

/** A demanded track must not be answered with a null track and no error. */
export type TrackRequest<Hints> =
    | { readonly state: "declined" | "deferred" }
    | { readonly state: "demanded"; readonly hints: Hints };

export function trackRequest<Hints>(stated: Hints | false | undefined): TrackRequest<Hints> {
    if (stated === false) return { state: "declined" };
    if (stated === undefined) return { state: "deferred" };
    return { state: "demanded", hints: stated };
}

export function statedHints<Hints>(request: TrackRequest<Hints>): Hints | undefined {
    return request.state === "demanded" ? request.hints : undefined;
}

export interface VideoEnvelopeArgs {
    capabilities: VideoCapabilities;
    limits: SelectedVideoCodecLimits;
    hints: VideoHints | undefined;
    /** As `resolveOverlays` resolved them; not the raw hints. */
    overlays: OverlayBounds;
}

function pixels(resolution: Resolution): number {
    return resolution.width * resolution.height;
}

/** Scale to fit a pixel budget on the same aspect ratio, in even dimensions the encoder can use. */
function scaleToPixels(resolution: Resolution, maxPixels: number): Resolution {
    if (pixels(resolution) <= maxPixels) return resolution;
    const factor = Math.sqrt(maxPixels / pixels(resolution));
    const even = (value: number): number => Math.max(2, Math.floor((value * factor) / 2) * 2);
    return { width: even(resolution.width), height: even(resolution.height) };
}

/**
 * The side length a coded frame is a whole multiple of. The offer's frame-size and pixel-rate limits count the
 * coded frame: H.264 MaxFS and MaxMBPS count 16x16 macroblocks (ITU-T H.264 Annex A, Table A-1); H.265 MaxLumaPs
 * and MaxLumaSr count the coded picture (ITU-T H.265 §A.4.1), whose sides are multiples of MinCbSizeY, which is
 * at least 8 (§7.4.3.2.1). For H.265, 8 is a lower bound: an encoder with a larger MinCbSizeY codes a larger frame.
 */
function codedBlockSize(codec: number): number {
    switch (codec) {
        case CameraAvStreamManagement.VideoCodec.H264:
            return 16;
        case CameraAvStreamManagement.VideoCodec.Hevc:
            return 8;
        default:
            return 1;
    }
}

/** The frame size the offer's limits are compared with: each side rounded up to {@link codedBlockSize}. */
function codedPixels(resolution: Resolution, codec: number): number {
    const block = codedBlockSize(codec);
    const coded = (value: number) => Math.ceil(value / block) * block;
    return coded(resolution.width) * coded(resolution.height);
}

/**
 * {@link scaleToPixels}, then, while the coded frame is still too large, one side lowered to the block boundary
 * below it. The step chosen keeps `floor` if one does, then fits if one does, then keeps the larger frame. Returns
 * the last frame tried when no side has a block left to give up.
 */
function scaleToCodedPixels(
    resolution: Resolution,
    maxPixels: number,
    codec: number,
    floor: Resolution | undefined,
): Resolution {
    const block = codedBlockSize(codec);
    const boundaryBelow = (value: number) => (Math.ceil(value / block) - 1) * block;
    const keepsFloor = (step: Resolution) => floor === undefined || fitsUnder(floor, step);
    const fits = (step: Resolution) => codedPixels(step, codec) <= maxPixels;
    let scaled = scaleToPixels(resolution, maxPixels);
    while (!fits(scaled)) {
        const steps = [
            { width: boundaryBelow(scaled.width), height: scaled.height },
            { width: scaled.width, height: boundaryBelow(scaled.height) },
        ].filter(step => step.width > 0 && step.height > 0);
        const next = steps.sort(
            (a, b) =>
                Number(keepsFloor(b)) - Number(keepsFloor(a)) ||
                Number(fits(b)) - Number(fits(a)) ||
                pixels(b) - pixels(a),
        )[0];
        if (next === undefined) return scaled;
        scaled = next;
    }
    return scaled;
}

/** Clamp `resolution` under `ceiling` on each dimension; `VideoStreamAllocate` checks width and height separately. */
function clampDown(resolution: Resolution, ceiling: Resolution): Resolution {
    return {
        width: Math.min(resolution.width, ceiling.width),
        height: Math.min(resolution.height, ceiling.height),
    };
}

function clampUp(resolution: Resolution, floor: Resolution): Resolution {
    return {
        width: Math.max(resolution.width, floor.width),
        height: Math.max(resolution.height, floor.height),
    };
}

function fitsUnder(resolution: Resolution, ceiling: Resolution): boolean {
    return resolution.width <= ceiling.width && resolution.height <= ceiling.height;
}

/** Counted on the coded frame ({@link codedPixels}). Can be 0; must not be rounded up: it is a decode ceiling. */
function offerFrameRateCeiling(limits: VideoCodecLimits, codec: number, resolution: Resolution): number | undefined {
    const ceilings = new Array<number>();
    if (limits.maxPixelsPerSecond !== undefined) {
        ceilings.push(Math.floor(limits.maxPixelsPerSecond / codedPixels(resolution, codec)));
    }
    if (limits.maxFrameRate !== undefined) ceilings.push(limits.maxFrameRate);
    return ceilings.length === 0 ? undefined : Math.min(...ceilings);
}

/**
 * The offer's limits as they bound a request. A caller-stated `max_resolution` above the offer's frame size
 * raises that frame size to the stated one: browsers offer H.264 level 3.1 (at most 1280x720) and usually decode
 * larger frames, so the caller decides how large a frame it shows. The pixel rate rises with it, so the stated
 * size keeps the frame rate the offer allows at its own frame size. Returns `limits` itself when nothing is
 * raised.
 */
export function requestVideoLimits(
    limits: SelectedVideoCodecLimits,
    hints: VideoHints | undefined,
): SelectedVideoCodecLimits {
    const { maxPixels, maxPixelsPerSecond } = limits;
    if (hints?.maxResolution === undefined || maxPixels === undefined || maxPixels <= 0) return limits;
    const stated = codedPixels(hints.maxResolution, limits.codec);
    if (stated <= maxPixels) return limits;
    return {
        ...limits,
        maxPixels: stated,
        ...(maxPixelsPerSecond === undefined
            ? {}
            : {
                  maxPixelsPerSecond: Math.floor((maxPixelsPerSecond * stated) / maxPixels),
              }),
    };
}

/**
 * The best window to request, and what later windows are derived from. Every window asks for a single
 * frame rate (minimum equals maximum); {@link planFrameRate} gives it for each frame size.
 */
export interface VideoPlan {
    readonly envelope: VideoEnvelope;
    /** The caller's `min_frame_rate`, or 1: the lowest rate a later window may ask for. */
    readonly frameRateFloor: number;
    /** `maxFps`, capped by the caller's `max_frame_rate`, or by {@link DEFAULT_MAX_FRAME_RATE} without one. */
    readonly frameRateCeiling: number;
    /**
     * The highest rate the camera, the caller and the offer allow at the envelope's size. The default cap
     * limits only what is allocated: a stream the camera already runs above it is reused, not refused and
     * then handed out as degraded.
     */
    readonly allowedFrameRate: number;
    /** The offer's decode ceiling, which sets a further frame rate ceiling per frame size. */
    readonly limits: VideoCodecLimits;
    /**
     * The codec's trade-off points, which give each window its bit rate floor ({@link planBitRateFloor});
     * empty when the caller states `min_bit_rate`, which is then every window's floor.
     */
    readonly bitRatePoints: readonly RateDistortionPoint[];
    /** The codec's trade-off point sizes; frame size steps include those between the ceiling and the second halving. */
    readonly frameSizes: readonly Resolution[];
    /**
     * See {@link certificationWindow}; undefined without a trade-off point for the codec, when the
     * caller's or the offer's bit rate bounds exclude that point's bit rate, or when the frame rate the
     * camera, the caller and the offer allow is below 30 (or the caller's `min_frame_rate`).
     */
    readonly certificationWindow: VideoEnvelope | undefined;
}

/** The lowest frame rate the CSA camera certification scripts request. */
const CERTIFICATION_MIN_FRAME_RATE = 30;

/**
 * The window the CSA certification test scripts allocate (TC_AVSM, reference camera-controller): the
 * codec's first trade-off point's bit rate as both minimum and maximum, frame rate 30 up to the
 * maximum, and the full resolution range. A certified camera accepts it, so it is the search's last
 * try. Clamped into `envelope`, which carries the caller's bounds and the offer's decode ceiling. Its
 * bit rate is held only against `bitRateBounds`, the caller's and the offer's: the plan's own floor and
 * start come from the server, and the scripts' point may lie outside them.
 */
function certificationWindow(
    envelope: VideoEnvelope,
    frameRateFloor: number,
    point: RateDistortionPoint | undefined,
    bitRateBounds: { readonly min: number; readonly max: number },
): VideoEnvelope | undefined {
    if (point === undefined) return undefined;
    if (point.minBitRate < bitRateBounds.min || point.minBitRate > bitRateBounds.max) return undefined;
    const minFrameRate = Math.max(CERTIFICATION_MIN_FRAME_RATE, frameRateFloor);
    if (minFrameRate > envelope.maxFrameRate) return undefined;
    return { ...envelope, minFrameRate, minBitRate: point.minBitRate, maxBitRate: point.minBitRate };
}

/** The highest frame rate the plan allows at `resolution`: a smaller frame lets the offer decode more of them. */
export function planFrameRate(plan: VideoPlan, resolution: Resolution): number {
    const offerCeiling = offerFrameRateCeiling(plan.limits, plan.envelope.codec, resolution);
    return offerCeiling === undefined ? plan.frameRateCeiling : Math.min(plan.frameRateCeiling, offerCeiling);
}

/**
 * The trade-off point at or just below `resolution` states the bit rate that resolution needs
 * (§11.2.6.8). Below every point, the lowest bit rate any point states: no point speaks for that size,
 * and a larger size's floor would refuse what the camera serves. A floor above `maxBitRate` is dropped
 * rather than pinning the minimum to the maximum.
 */
function bitRateFloor(
    points: readonly RateDistortionPoint[],
    resolution: Resolution,
    maxBitRate: number,
): number | undefined {
    const applicable = points
        .filter(point => fitsUnder(point.resolution, resolution))
        .sort((a, b) => pixels(b.resolution) - pixels(a.resolution))[0];
    const floor =
        applicable?.minBitRate ??
        points.reduce<number | undefined>(
            (lowest, point) => (lowest === undefined ? point.minBitRate : Math.min(lowest, point.minBitRate)),
            undefined,
        );
    return floor !== undefined && floor <= maxBitRate ? floor : undefined;
}

/**
 * The lowest bit rate a window with this `maxResolution` asks for: the plan's own floor when no
 * trade-off point gives one (the caller states `min_bit_rate`, the camera states no point, or the
 * point's bit rate is above the plan's start).
 */
export function planBitRateFloor(plan: VideoPlan, resolution: Resolution): number {
    return bitRateFloor(plan.bitRatePoints, resolution, plan.envelope.maxBitRate) ?? plan.envelope.minBitRate;
}

/** The largest frame size and frame rate a video window may ask for. */
export interface VideoCeiling {
    readonly maxResolution: Resolution;
    readonly maxFrameRate: number;
}

/**
 * `beforeOffer` is the ceiling before the offer's decode limits; set only when those limits lower the plan's
 * envelope below it. `limit` is the ceiling in force after every narrowing (sensor, offer or caller).
 */
export type VideoSelection =
    | { readonly plan: VideoPlan; readonly beforeOffer?: VideoCeiling }
    | {
          readonly unsatisfiable: "bounds";
          readonly field: "min_resolution" | "min_frame_rate" | "min_bit_rate";
          readonly requested: string;
          readonly limit: string;
      };

function resolutionText(resolution: Resolution): string {
    return `${resolution.width}x${resolution.height}`;
}

/**
 * The best window both the camera and the offer allow. Resolution and bit rate are ranges, so the
 * camera can adapt (§11.2.1.2.2). Frame rate is one value, the highest the caller's bounds allow, or
 * at most {@link DEFAULT_MAX_FRAME_RATE} without a caller ceiling: cameras refuse a range reaching below a frame rate floor they do not publish. A caller-stated floor
 * out of reach fails the request. Server-derived floors (viewport minimum, trade-off point bit rate)
 * are clamped down instead.
 */
export function computeVideoEnvelope(args: VideoEnvelopeArgs): VideoSelection {
    const { capabilities, limits, hints, overlays } = args;
    const codec = limits.codec;

    let maxResolution = capabilities.sensor;
    const allowedFrameRate =
        hints?.maxFrameRate === undefined
            ? capabilities.maxFrameRate
            : Math.min(capabilities.maxFrameRate, hints.maxFrameRate);
    const frameRateCeiling =
        hints?.maxFrameRate === undefined
            ? Math.min(allowedFrameRate, Math.max(DEFAULT_MAX_FRAME_RATE, hints?.minFrameRate ?? 0))
            : allowedFrameRate;

    // Apply the caller's ceiling before the offer's pixel budget, or the budget is spent on dimensions
    // the ceiling then cuts again.
    if (hints?.maxResolution !== undefined) {
        maxResolution = clampDown(maxResolution, hints.maxResolution);
    }
    // At 1 fps minimum, the pixel-rate budget is also a frame-size ceiling.
    const frameSizeLimits = [limits.maxPixels, limits.maxPixelsPerSecond].filter(limit => limit !== undefined);
    if (frameSizeLimits.length > 0) {
        maxResolution = scaleToCodedPixels(maxResolution, Math.min(...frameSizeLimits), codec, hints?.minResolution);
    }
    const offerCeiling = offerFrameRateCeiling(limits, codec, maxResolution);
    const underOffer = (rate: number) => (offerCeiling === undefined ? rate : Math.min(rate, offerCeiling));
    const maxFrameRate = underOffer(frameRateCeiling);
    const allowedFrameRateAtSize = underOffer(allowedFrameRate);

    if (hints?.minResolution !== undefined && !fitsUnder(hints.minResolution, maxResolution)) {
        return {
            unsatisfiable: "bounds",
            field: "min_resolution",
            requested: resolutionText(hints.minResolution),
            limit: resolutionText(maxResolution),
        };
    }
    if (hints?.minFrameRate !== undefined && hints.minFrameRate > maxFrameRate) {
        return {
            unsatisfiable: "bounds",
            field: "min_frame_rate",
            requested: String(hints.minFrameRate),
            limit: String(maxFrameRate),
        };
    }

    const codecPoints = capabilities.rateDistortionPoints.filter(point => point.codec === codec);
    const smallestPoint = codecPoints.reduce<Resolution | undefined>(
        (smallest, point) =>
            smallest === undefined || pixels(point.resolution) < pixels(smallest) ? point.resolution : smallest,
        undefined,
    );

    const derivedFloor = clampDown(capabilities.minViewport ?? smallestPoint ?? maxResolution, maxResolution);
    const minResolution =
        hints?.minResolution === undefined ? derivedFloor : clampUp(derivedFloor, hints.minResolution);

    const ceilings = [hints?.maxBitRate, limits.maxBitRate, capabilities.maxNetworkBandwidth].filter(
        (value): value is number => value !== undefined,
    );
    const bitRateCeiling = ceilings.length > 0 ? Math.min(...ceilings) : undefined;
    if (hints?.minBitRate !== undefined && bitRateCeiling !== undefined && hints.minBitRate > bitRateCeiling) {
        return {
            unsatisfiable: "bounds",
            field: "min_bit_rate",
            requested: String(hints.minBitRate),
            limit: String(bitRateCeiling),
        };
    }
    // MaxNetworkBandwidth is a link capacity, not an encoder limit, so it may lower the default start but
    // never raise it; only a caller-stated ceiling or floor sets the start above the default.
    const defaultCap = hints?.maxBitRate === undefined ? DEFAULT_MAX_BIT_RATE : Number.POSITIVE_INFINITY;
    const maxBitRate = Math.max(Math.min(bitRateCeiling ?? DEFAULT_MAX_BIT_RATE, defaultCap), hints?.minBitRate ?? 0);
    const minBitRate = hints?.minBitRate ?? bitRateFloor(codecPoints, maxResolution, maxBitRate) ?? 1;

    const envelope: VideoEnvelope = {
        overlays,
        codec,
        minResolution,
        maxResolution,
        minFrameRate: maxFrameRate,
        maxFrameRate,
        minBitRate,
        maxBitRate,
        keyFrameInterval: KEY_FRAME_INTERVAL_MS,
    };
    const frameRateFloor = hints?.minFrameRate ?? Math.min(1, maxFrameRate);
    const beforeOffer: VideoCeiling = {
        maxResolution:
            hints?.maxResolution === undefined
                ? capabilities.sensor
                : clampDown(capabilities.sensor, hints.maxResolution),
        maxFrameRate: frameRateCeiling,
    };
    const offerNarrowed =
        !fitsUnder(beforeOffer.maxResolution, maxResolution) || beforeOffer.maxFrameRate > maxFrameRate;
    return {
        ...(offerNarrowed ? { beforeOffer } : {}),
        plan: {
            envelope,
            frameRateFloor,
            frameRateCeiling,
            allowedFrameRate: allowedFrameRateAtSize,
            limits,
            bitRatePoints: hints?.minBitRate === undefined ? codecPoints : [],
            frameSizes: codecPoints.map(point => point.resolution),
            // A range the camera chooses from, so it keeps the full allowed rate rather than the default.
            certificationWindow: certificationWindow(
                { ...envelope, maxFrameRate: allowedFrameRateAtSize },
                frameRateFloor,
                codecPoints[0],
                {
                    min: hints?.minBitRate ?? 0,
                    max: Math.min(
                        hints?.maxBitRate ?? Number.POSITIVE_INFINITY,
                        limits.maxBitRate ?? Number.POSITIVE_INFINITY,
                    ),
                },
            ),
        },
    };
}

/** Every window asks for a single frame rate: cameras refuse a range reaching below a floor they do not publish. */
export function withFrameRate(envelope: VideoEnvelope, frameRate: number): VideoEnvelope {
    return { ...envelope, minFrameRate: frameRate, maxFrameRate: frameRate };
}

/**
 * Halves each side (a quarter of the pixels), which is how encoders step resolution down, never below
 * `floor` on either side.
 */
export function halveResolution(resolution: Resolution, floor: Resolution): Resolution {
    return clampUp(scaleToPixels(resolution, pixels(resolution) / 4), floor);
}

/** Equal in every field a search window can differ in, the certification window's ranges included. */
export function sameVideoEnvelope(a: VideoEnvelope, b: VideoEnvelope): boolean {
    return (
        a.minBitRate === b.minBitRate &&
        a.maxBitRate === b.maxBitRate &&
        a.minFrameRate === b.minFrameRate &&
        a.maxFrameRate === b.maxFrameRate &&
        a.maxResolution.width === b.maxResolution.width &&
        a.maxResolution.height === b.maxResolution.height
    );
}

function pixelRate(resolution: Resolution, frameRate: number): number {
    return pixels(resolution) * frameRate;
}

export interface VideoPixelRateBudget {
    maxEncodedPixelRate: number | undefined;
    videoStreams: AllocatedVideoStream[];
    snapshotStreams: AllocatedSnapshotStream[];
}

/** What `MaxEncodedPixelRate` (§11.2.7.2) charges for a stream allocated with this window. */
export function encodedPixelRate(window: VideoEnvelope): number {
    return pixelRate(window.maxResolution, window.maxFrameRate);
}

/**
 * What is left of `MaxEncodedPixelRate` after the camera's streams; undefined for a camera that states
 * no budget. The spec states no per-stream formula; this is the reference server's accounting
 * (CameraAVStreamManagementCluster.cpp, IsResourceAvailableForStreamAllocation).
 */
export function freeEncodedPixelRate(budget: VideoPixelRateBudget): number | undefined {
    const { maxEncodedPixelRate } = budget;
    if (maxEncodedPixelRate === undefined) return undefined;
    const committed =
        budget.videoStreams.reduce((total, stream) => total + pixelRate(stream.maxResolution, stream.maxFrameRate), 0) +
        budget.snapshotStreams
            .filter(stream => stream.encodedPixels)
            .reduce((total, stream) => total + pixelRate(stream.maxResolution, stream.frameRate), 0);
    return maxEncodedPixelRate - committed;
}

function contains(outer: { min: number; max: number }, inner: { min: number; max: number }): boolean {
    return inner.min >= outer.min && inner.max <= outer.max;
}

/** Per dimension: areas would ignore aspect ratio. */
function resolutionContains(
    outer: { min: Resolution; max: Resolution },
    inner: { min: Resolution; max: Resolution },
): boolean {
    return (
        inner.min.width >= outer.min.width &&
        inner.min.height >= outer.min.height &&
        inner.max.width <= outer.max.width &&
        inner.max.height <= outer.max.height
    );
}

/** Hard at the reuse and degraded rungs; the allocate rungs carry these bounds in the envelope. */
export function satisfiesVideoCallerBounds(candidate: AllocatedVideoStream, bounds: VideoCallerBounds): boolean {
    const limits = bounds.limits;
    if (candidate.videoCodec !== limits.codec) return false;
    if (!overlaysMatch(candidate.overlays, bounds.overlays)) return false;
    if (limits.maxPixels !== undefined && codedPixels(candidate.maxResolution, limits.codec) > limits.maxPixels) {
        return false;
    }
    const offerCeiling = offerFrameRateCeiling(limits, limits.codec, candidate.maxResolution);
    if (offerCeiling !== undefined && candidate.maxFrameRate > offerCeiling) return false;
    if (limits.maxBitRate !== undefined && candidate.maxBitRate > limits.maxBitRate) return false;
    if (bounds.minResolution !== undefined && !fitsUnder(bounds.minResolution, candidate.minResolution)) return false;
    if (bounds.maxResolution !== undefined && !fitsUnder(candidate.maxResolution, bounds.maxResolution)) return false;
    if (bounds.minFrameRate !== undefined && candidate.minFrameRate < bounds.minFrameRate) return false;
    if (bounds.maxFrameRate !== undefined && candidate.maxFrameRate > bounds.maxFrameRate) return false;
    if (bounds.minBitRate !== undefined && candidate.minBitRate < bounds.minBitRate) return false;
    if (bounds.maxBitRate !== undefined && candidate.maxBitRate > bounds.maxBitRate) return false;
    return true;
}

/**
 * The stream must reach the frame rate of `first`, the window an allocate would ask first, and may go down
 * to `frameRateFloor`, so a slow stream never stands in for a better one the request can get. With
 * `sizeStated` it must also reach the frame size of `first`: a caller stating `max_resolution` wants that
 * size, not a smaller running stream. Without `first` an allocate could only succeed by freeing room or if
 * the camera accepts a window the budget said would not fit, so any rate and size within the plan do.
 */
function fitsPlan(
    candidate: AllocatedVideoStream,
    plan: VideoPlan,
    first: VideoEnvelope | undefined,
    sizeStated: boolean,
): boolean {
    const envelope = plan.envelope;
    return (
        (first === undefined || candidate.maxFrameRate >= first.maxFrameRate) &&
        (first === undefined || !sizeStated || fitsUnder(first.maxResolution, candidate.maxResolution)) &&
        overlaysMatch(candidate.overlays, envelope.overlays) &&
        resolutionContains(
            { min: envelope.minResolution, max: envelope.maxResolution },
            { min: candidate.minResolution, max: candidate.maxResolution },
        ) &&
        contains(
            { min: plan.frameRateFloor, max: plan.allowedFrameRate },
            { min: candidate.minFrameRate, max: candidate.maxFrameRate },
        ) &&
        fitsPlanBitRate(candidate, plan)
    );
}

/** Inside the bit rate range a window of the candidate's size asks, or the certification window's. */
function fitsPlanBitRate(candidate: AllocatedVideoStream, plan: VideoPlan): boolean {
    const bitRate = { min: candidate.minBitRate, max: candidate.maxBitRate };
    const certification = plan.certificationWindow;
    return (
        contains({ min: planBitRateFloor(plan, candidate.maxResolution), max: plan.envelope.maxBitRate }, bitRate) ||
        (certification !== undefined &&
            contains({ min: certification.minBitRate, max: certification.maxBitRate }, bitRate))
    );
}

/**
 * The candidate's range must lie inside the plan's, not merely overlap it. `firstWindow` is the window the
 * candidate is measured against (undefined when none applies). For reuse before an allocate it is the first
 * window within the encoder budget an allocate would ask if `candidate` did not exist: reusing it is free, so
 * its own reservation must not count against the alternative. When `bounds.maxResolution` is stated, the
 * candidate must also reach that window's frame size.
 */
export function findReusableVideoStream(
    streams: AllocatedVideoStream[],
    plan: VideoPlan,
    bounds: VideoCallerBounds,
    firstWindow: (candidate: AllocatedVideoStream) => VideoEnvelope | undefined,
    preferredUsage?: number,
): AllocatedVideoStream | undefined {
    const sizeStated = bounds.maxResolution !== undefined;
    const candidates = streams.filter(
        candidate =>
            satisfiesVideoCallerBounds(candidate, bounds) &&
            fitsPlan(candidate, plan, firstWindow(candidate), sizeStated),
    );

    // Then a running stream, since starting an encoder is the expensive part.
    return candidates.sort(
        (a, b) => usageRank(a, preferredUsage) - usageRank(b, preferredUsage) || b.referenceCount - a.referenceCount,
    )[0];
}

/** For when nothing can be allocated (`degraded: true`). Ignores the envelope, keeps the caller's bounds. */
export function findDegradedVideoStream(
    streams: AllocatedVideoStream[],
    bounds: VideoCallerBounds,
    preferredUsage?: number,
): AllocatedVideoStream | undefined {
    const candidates = streams.filter(candidate => satisfiesVideoCallerBounds(candidate, bounds));

    // Then the most capable stream, since this rung is already a compromise.
    return candidates.sort(
        (a, b) =>
            usageRank(a, preferredUsage) - usageRank(b, preferredUsage) ||
            pixels(b.maxResolution) - pixels(a.maxResolution),
    )[0];
}

/** 0 for a stream of `preferredUsage`, else 1: the session's own usage is the first preference (§11.2.1.2.1). */
export function usageRank(stream: { readonly streamUsage: number }, preferredUsage: number | undefined): number {
    return stream.streamUsage === preferredUsage ? 0 : 1;
}

const DEFAULT_AUDIO_BIT_RATE = 64000;

export interface AudioCapabilities {
    supportedCodecs: number[];
    maxNumberOfChannels: number;
    supportedSampleRates: number[];
    supportedBitDepths: number[];
}

/** Exact values, each a hard bound. */
export interface AudioHints {
    /** Codec names as SDP rtpmap advertises them, e.g. "OPUS" (matches VideoHints.codecs). */
    codecs?: string[];
    channelCount?: number;
    sampleRate?: number;
    bitRate?: number;
}

export function satisfiesAudioCallerBounds(candidate: AllocatedAudioStream, bounds: AudioHints): boolean {
    if (bounds.codecs !== undefined && !bounds.codecs.includes(audioCodecName(candidate.audioCodec))) return false;
    if (bounds.channelCount !== undefined && candidate.channelCount !== bounds.channelCount) return false;
    if (bounds.sampleRate !== undefined && candidate.sampleRate !== bounds.sampleRate) return false;
    if (bounds.bitRate !== undefined && candidate.bitRate !== bounds.bitRate) return false;
    return true;
}

export interface AudioEnvelopeArgs {
    capabilities: AudioCapabilities;
    sdp: SdpVideoConstraints | undefined;
    hints: AudioHints | undefined;
}

/** `envelope: undefined` means no codec is left; the caller decides whether that is a failure. */
export type AudioSelection =
    | { readonly envelope: AudioEnvelope | undefined }
    | {
          readonly unsatisfiable: "bounds";
          readonly field: "sample_rate" | "channel_count";
          readonly requested: string;
          /** What the device states for the field: its ceiling, or the set of values it accepts. */
          readonly limit: string;
      };

export function computeAudioEnvelope(args: AudioEnvelopeArgs): AudioSelection {
    const { capabilities, sdp, hints } = args;

    // Checked before codec narrowing, so the caller hears about the value it can change.
    if (hints?.sampleRate !== undefined && !capabilities.supportedSampleRates.includes(hints.sampleRate)) {
        return {
            unsatisfiable: "bounds",
            field: "sample_rate",
            requested: String(hints.sampleRate),
            limit: capabilities.supportedSampleRates.join(", "),
        };
    }
    if (hints?.channelCount !== undefined && hints.channelCount > capabilities.maxNumberOfChannels) {
        return {
            unsatisfiable: "bounds",
            field: "channel_count",
            requested: String(hints.channelCount),
            limit: String(capabilities.maxNumberOfChannels),
        };
    }

    let codecs = capabilities.supportedCodecs;
    const offered = sdp === undefined ? undefined : receivableCodecs(sdp.audio);
    if (offered !== undefined) {
        codecs = codecs.filter(codec => offered.includes(audioCodecName(codec)));
    }
    if (hints?.codecs !== undefined) {
        const hintCodecs = hints.codecs;
        codecs = codecs.filter(codec => hintCodecs.includes(audioCodecName(codec)));
    }
    const codec = codecs[0];
    if (codec === undefined) return { envelope: undefined };

    return {
        envelope: {
            codec,
            channelCount: hints?.channelCount ?? capabilities.maxNumberOfChannels,
            sampleRate: hints?.sampleRate ?? Math.max(...capabilities.supportedSampleRates),
            bitRate: hints?.bitRate ?? DEFAULT_AUDIO_BIT_RATE,
            bitDepth: Math.max(...capabilities.supportedBitDepths),
        },
    };
}

/** What `VideoStreamDeallocate` (§11.2.8.7.2) accepts: unreferenced and not `Internal`. */
export function isDeallocatableVideoStream(stream: AllocatedVideoStream): boolean {
    return stream.referenceCount === 0 && stream.streamUsage !== StreamUsage.Internal;
}

/**
 * True when streams the request cannot free hold every encoder the camera states (§11.2.7.1), so no new
 * stream can be allocated. The count follows the reference server (`IsResourceAvailableForStreamAllocation`):
 * every allocated video stream, and every snapshot stream with both `EncodedPixels` (§11.2.6.13.8) and
 * `HardwareEncoder` (§11.2.6.13.9). The spec ties encoder use to `HardwareEncoder` alone; the narrower count
 * errs towards searching. False when the camera states no encoder count.
 */
export function encodersPinned(args: {
    maxConcurrentEncoders: number | undefined;
    videoStreams: AllocatedVideoStream[];
    snapshotStreams: AllocatedSnapshotStream[];
    canFreeVideo: (stream: AllocatedVideoStream) => boolean;
    canFreeSnapshot: (stream: AllocatedSnapshotStream) => boolean;
}): boolean {
    const { maxConcurrentEncoders, videoStreams, snapshotStreams, canFreeVideo, canFreeSnapshot } = args;
    if (maxConcurrentEncoders === undefined) return false;
    const pinned =
        videoStreams.filter(stream => !canFreeVideo(stream)).length +
        snapshotStreams.filter(stream => stream.encodedPixels && stream.hardwareEncoder && !canFreeSnapshot(stream))
            .length;
    return pinned >= maxConcurrentEncoders;
}

/**
 * Candidates are what `VideoStreamDeallocate` (§11.2.8.7.2) accepts: unreferenced and not `Internal`,
 * whoever allocated them. Order: this server's own streams first, then lowest in `StreamUsagePriorities`
 * (§11.2.7.19, highest first). A usage missing from `priorities` is taken last within its ownership group.
 */
export function chooseEvictionVictim(
    streams: AllocatedVideoStream[],
    priorities: number[],
    ours: (stream: AllocatedVideoStream) => boolean,
): AllocatedVideoStream | undefined {
    const rankOf = (stream: AllocatedVideoStream): number => priorities.indexOf(stream.streamUsage);
    const candidates = streams.filter(isDeallocatableVideoStream);
    return candidates.sort((a, b) => Number(ours(b)) - Number(ours(a)) || rankOf(b) - rankOf(a))[0];
}
