/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import type { BorderRouterEntry } from "@matter/thread-br-client";
import type { MatterNodeData } from "./node.js";
// Re-export so consumers can import the MatterNodeData type from this module
export type { MatterNodeData } from "./node.js";
export type { BorderRouterEntry } from "@matter/thread-br-client";

/** Attribute data stored as path -> value mapping */
export type AttributesData = { [key: string]: unknown };
/** The direct parent endpoint of each endpoint other than 0, keyed by endpoint number. */
export type EndpointParentsData = { [endpoint: string]: number };

/*
 * The interfaces below decode the Thread Network Diagnostic TLVs a Border Router / router
 * reports (per the Thread spec / OpenThread `netdiag`). They are all part of the Thread
 * Network diagnostics feature and are @since schema 12.
 */

/** CONNECTIVITY TLV — a node's view of its links to neighbors and the leader. @since schema 12 */
export interface ThreadConnectivity {
    /** Suitability as a parent: -1 low, 0 medium, 1 high. */
    parentPriority: -1 | 0 | 1;
    /** Count of neighbors with link quality 3 (best) / 2 / 1 (worst). */
    linkQuality3: number;
    linkQuality2: number;
    linkQuality1: number;
    /** Routing cost from this node to the leader. */
    leaderCost: number;
    /** Router-ID assignment sequence number (bumped when the router set changes). */
    idSequence: number;
    /** Number of active routers in the Thread network. */
    activeRouters: number;
    /** Buffer size a parent reserves for a sleepy child (bytes). */
    sedBufferSize: number;
    /** Max IPv6 datagrams a parent queues for a sleepy child. */
    sedDatagramCount: number;
}

/** One neighbor-router row within {@link ThreadRoute64}. @since schema 12 */
export interface ThreadRoute64Entry {
    /** Router ID of the neighbor. */
    routerId: number;
    /** Link quality of packets received from / sent to that router (0–3). */
    linkQualityIn: number;
    linkQualityOut: number;
    /** Routing cost to that router. */
    routeCost: number;
}

/** ROUTE64 TLV — the node's routing table to other routers. @since schema 12 */
export interface ThreadRoute64 {
    /** Router-ID assignment sequence number. */
    idSequence: number;
    entries: ThreadRoute64Entry[];
}

/** LEADER_DATA TLV — the current leader / partition identity. @since schema 12 */
export interface ThreadLeaderData {
    /** Thread partition ID (changes on partition merge/split). */
    partitionId: number;
    /** Leader weighting used to arbitrate leadership. */
    weighting: number;
    /** Full and stable-only Network Data version counters. */
    dataVersion: number;
    stableDataVersion: number;
    /** Router ID of the leader. */
    leaderRouterId: number;
}

/** MAC_COUNTERS TLV — IEEE 802.15.4 MAC packet counters since last reset. @since schema 12 */
export interface ThreadMacCounters {
    ifInUnknownProtos: number;
    ifInErrors: number;
    ifOutErrors: number;
    ifInUcastPkts: number;
    ifInBroadcastPkts: number;
    ifInDiscards: number;
    ifOutUcastPkts: number;
    ifOutBroadcastPkts: number;
    ifOutDiscards: number;
}

/** MODE TLV — device capability/role flags. @since schema 12 */
export interface ThreadMode {
    /** Radio stays on when idle (a non-sleepy device). */
    rxOnWhenIdle: boolean;
    /** Full Thread Device (router-eligible) vs a Minimal Thread Device. */
    ftd: boolean;
    /** Requests the full Network Data vs the stable subset. */
    fullNetworkData: boolean;
}

/** CHILD_TABLE TLV entry — one child attached to this (router) node. @since schema 12 */
export interface ThreadChildTableEntry {
    /** Child timeout as a 2^exponent value and its resolved seconds. */
    timeoutExponent: number;
    timeoutSeconds: number;
    /** Link quality of packets received from the child (0–3). */
    incomingLinkQuality: number;
    /** Child ID (low bits of the child's RLOC16). */
    childId: number;
    mode: ThreadMode;
}

/** MLE_COUNTERS TLV — Mesh Link Establishment role/state counters. @since schema 12 */
export interface ThreadMleCounters {
    /** Number of times the node entered each role. */
    disabledRole: number;
    detachedRole: number;
    childRole: number;
    routerRole: number;
    leaderRole: number;
    /** Attach / partition-change bookkeeping. */
    attachAttempts: number;
    partitionIdChanges: number;
    betterPartitionAttachAttempts: number;
    parentChanges: number;
    /** Cumulative time spent tracked / in each role, in milliseconds (64-bit). */
    trackedTime: bigint;
    disabledTime: bigint;
    detachedTime: bigint;
    childTime: bigint;
    routerTime: bigint;
    leaderTime: bigint;
}

/**
 * Diagnostics for a single Thread node, assembled from the diagnostic TLVs it returned.
 * Every field is optional: a node only reports the TLVs it supports / were requested.
 * @since schema 12
 */
export interface ThreadDiagnosticsNode {
    /** 16-char uppercase hex of the 64-bit Thread MAC (extended address). */
    extMacAddress?: string;
    /** Short 16-bit routing locator (router+child) within the mesh. */
    rloc16?: number;
    mode?: ThreadMode;
    /** Polling/child timeout in seconds. */
    timeout?: number;
    connectivity?: ThreadConnectivity;
    route64?: ThreadRoute64;
    leaderData?: ThreadLeaderData;
    /** Hex-encoded raw Network Data blob (prefixes, routes, services). */
    networkData?: string;
    /** Per-node IPv6 addresses, each 16-byte address as uppercase hex. */
    ipv6Addresses?: string[];
    macCounters?: ThreadMacCounters;
    childTable?: ThreadChildTableEntry[];
    /** Supported channel pages (radio band identifiers). */
    channelPages?: number[];
    /** Max child timeout this node grants, in seconds. */
    maxChildTimeout?: number;
    /** 16-char uppercase hex EUI-64 (factory-assigned identifier). */
    eui64?: string;
    /** Thread protocol version the node implements. */
    version?: number;
    /** Vendor identity strings (VENDOR_NAME / MODEL / SW_VERSION TLVs). */
    vendorName?: string;
    vendorModel?: string;
    vendorSwVersion?: string;
    /** OpenThread (or other) stack build string. */
    threadStackVersion?: string;
    vendorAppUrl?: string;
    mleCounters?: ThreadMleCounters;
    /** Battery level (0–100%) and supply voltage (mV) for battery-powered nodes. */
    batteryLevel?: number;
    supplyVoltage?: number;
    /** TLVs this decoder does not model, preserved verbatim; `value` is uppercase hex. */
    unknown?: Array<{ type: number; value: string }>;
}

/** Why a {@link ThreadDiagnosticsBatch} is incomplete (absent when the batch is complete). @since schema 12 */
export type ThreadDiagnosticsPartialReason =
    | "petition_rejected"
    | "dtls_failed"
    | "border_router_unreachable"
    | "no_credentials"
    | "no_source"
    | "rest_unreachable"
    | "rest_protocol"
    | "timeout"
    /** Streaming multicast query is still active; this is a snapshot, more nodes may follow. */
    | "in_progress"
    /** Streaming multicast query is active but no responses have arrived yet. */
    | "meshcop_no_responses_yet"
    /** REST collection query is active but no responses have arrived yet. */
    | "rest_no_responses_yet";

/**
 * One Thread network's diagnostics snapshot, keyed by extended PAN ID, delivered by
 * `get_thread_diagnostics` and streamed via the `thread_diagnostics_updated` event.
 * @since schema 12
 */
export interface ThreadDiagnosticsBatch {
    /** 16-char uppercase hex extended PAN ID — the network this batch describes. */
    extPanIdHex: string;
    networkName: string;
    /** Epoch ms when the batch was assembled. */
    collectedAt: number;
    /**
     * Which transport produced it: MeshCoP (CoAP/DTLS) or the OTBR REST API.
     * `"none"` when no transport was attempted (e.g. a terminal `border_router_unreachable`
     * or `no_credentials` partial).
     */
    source: "meshcop" | "otbr-rest" | "none";
    nodes: ThreadDiagnosticsNode[];
    /** Set when the snapshot is partial or the query could not complete; see {@link ThreadDiagnosticsPartialReason}. */
    partialReason?: ThreadDiagnosticsPartialReason;
    /**
     * How long this batch stays current, in ms from when the server sent it. Absent when it never
     * expires, which is the case for a batch reporting a query that ended without data.
     *
     * Relative, not a deadline: the receiver measures it against its own clock from arrival, so a
     * client whose clock disagrees with the server's neither discards a current batch nor keeps an
     * expired one. Once it elapses, the server no longer serves this batch, and a client holding it
     * should stop treating it as evidence.
     *
     * Added after the schema 13 release — treat as presence-detectable only.
     */
    expiresInMs?: number;
}

/**
 * Kind of node in a {@link NetworkTopology} graph. @since schema 13
 * - `matter`: a commissioned Matter node on this fabric (carries `node_id`).
 * - `border_router`: an mDNS-discovered Thread Border Router (not commissioned here).
 * - `thread_unknown`: a Thread device seen in a commissioned node's neighbor table but not
 *   commissioned on this fabric (e.g. a neighbour on another fabric).
 * - `wifi_ap`: a synthetic access-point node grouping Wi-Fi stations by BSSID (id `ap_<BSSID>`,
 *   colons stripped — e.g. BSSID `11:22:33:44:55:66` → `ap_112233445566`).
 */
export type TopologyNodeKind = "matter" | "border_router" | "thread_unknown" | "wifi_ap";

/**
 * Role of a topology node. Thread roles mirror ThreadNetworkDiagnostics RoutingRole;
 * `station`/`ap` describe Wi-Fi. `unassigned`/absent when unknown. @since schema 13
 */
export type TopologyRole =
    | "leader"
    | "router"
    | "reed"
    | "end_device"
    | "sleepy_end_device"
    | "unassigned"
    | "station"
    | "ap";

/**
 * Link-quality bucket. Thread: LQI 0-3 → none/weak/medium/strong. Wi-Fi: RSSI thresholds.
 * `none` means the link was observed dead; `unknown` means no measurement was available
 * (the link is still there), so it must not be treated as a dead link. @since schema 13
 */
export type TopologyStrength = "strong" | "medium" | "weak" | "none" | "unknown";

/** One direction's observed link quality. @since schema 13 */
export interface TopologyDirectionInfo {
    strength: TopologyStrength;
    /** Thread Link Quality Indicator (0-3 on OpenThread). */
    lqi?: number;
    /** RSSI in dBm (Wi-Fi, or Thread neighbor RSSI when available). */
    rssi?: number;
}

/**
 * A node in the network topology graph. Every field beyond `id`/`kind`/`network_type` is
 * optional so the shape degrades gracefully across kinds and schema growth. @since schema 13
 */
export interface NetworkTopologyNode {
    /** Stable graph id. Commissioned nodes use the decimal node id; externals use `br_<XA>` /
     * `unknown_<EXTADDR>`; Wi-Fi APs use `ap_<BSSID>` with the colons stripped (e.g. `ap_112233445566`). */
    id: string;
    kind: TopologyNodeKind;
    network_type: "thread" | "wifi" | "ethernet" | "unknown";
    /** Present for `matter` nodes only. */
    node_id?: number | bigint;
    role?: TopologyRole;
    /** Present for `matter` nodes: reachability of the commissioned node. */
    available?: boolean;
    is_bridge?: boolean;
    /** 16-char uppercase hex Thread extended (MAC) address, when known. */
    ext_address?: string;
    /** Thread short address within the mesh. */
    rloc16?: number;
    /** 16-char uppercase hex Thread extended PAN id (network key). */
    ext_pan_id?: string;
    /** Thread network name, or Wi-Fi BSSID for `wifi_ap` nodes. Superseded for Wi-Fi by `bssid`. */
    network_name?: string;
    /**
     * Wi-Fi SSID, on `wifi_ap` nodes and on the stations joined to them. Best-effort: it comes
     * from NetworkCommissioning, which some devices leave empty, so keep a `bssid` fallback.
     * Added after the schema 13 release -- treat as optional.
     */
    ssid?: string;
    /**
     * Wi-Fi BSSID (`AA:BB:CC:DD:EE:FF`), on `wifi_ap` nodes and on the stations joined to them.
     * Identifies one AP radio, so a mesh reports several. Added after the schema 13 release.
     */
    bssid?: string;
    /**
     * Border Router mDNS host name as a display label: the trailing dot and a `.local` suffix
     * are removed (`"Cuisine.local."` -> `"Cuisine"`). Preferred over `vendor_name`/`model_name`,
     * which for some vendors are identical across every unit. Present only when the border
     * router was discovered over mDNS and its `_meshcop` SRV target resolved.
     */
    host_name?: string;
    vendor_name?: string;
    model_name?: string;
    /** Epoch ms the node was last observed (border routers). */
    last_seen?: number;
}

/**
 * An edge between two topology nodes. Thread neighbor links are directional and may be
 * asymmetric: `source_to_target` / `target_to_source` carry each observed direction, while
 * top-level `strength` is a summary (the strongest observed direction) for simple renderers.
 * @since schema 13
 */
export interface NetworkTopologyConnection {
    source: string;
    target: string;
    network: "thread" | "wifi";
    /** Summary strength = strongest observed direction. Use the per-direction fields for exact rendering. */
    strength: TopologyStrength;
    /** source → target observation, when that direction reported the link. */
    source_to_target?: TopologyDirectionInfo;
    /** target → source observation, when that direction reported the link. */
    target_to_source?: TopologyDirectionInfo;
    /** True when the edge was supplemented from the Thread route table rather than the neighbor table. */
    via_route_table?: boolean;
    /** Thread path cost (1 = direct), when known. */
    path_cost?: number;
}

/**
 * Snapshot of the Matter network topology (Thread mesh + Wi-Fi), returned by
 * `get_network_topology` and streamed via `network_topology_updated`. @since schema 13
 */
export interface NetworkTopology {
    /** Epoch ms the snapshot was assembled. */
    collected_at: number;
    nodes: NetworkTopologyNode[];
    connections: NetworkTopologyConnection[];
}

export type WebRtcEventType = "offer" | "answer" | "ice_candidates" | "end";

/** The `WebRTCTransportProvider` commands `send_webrtc_provider_command` relays. */
export type WebRtcProviderCommandName = "ProvideOffer" | "SolicitOffer" | "ProvideAnswer" | "ProvideIceCandidates";

/**
 * One ICE candidate, in the W3C `RTCIceCandidateInit` format. A candidate from an `ice_candidates`
 * event can be sent to `ProvideIceCandidates` unchanged.
 */
export interface WebRtcIceCandidate {
    candidate: string;
    sdpMid: string | null;
    sdpMLineIndex: number | null;
}

/** An ICE server, in the W3C `RTCIceServer` format. Events always report `urls` as a list. */
export interface CameraIceServer {
    /** One URL or a list of 1 to 10, each 1 to 2000 characters. */
    urls: string | string[];
    /** 1 to 508 characters. */
    username?: string;
    /** 1 to 512 characters. */
    credential?: string;
    /** TLS root certificate authority id. Required for `stuns:` and `turns:` URLs. */
    caid?: number;
}

export interface WebRtcOfferData {
    sdp: string;
    ice_servers?: CameraIceServer[];
    ice_transport_policy?: string;
}

export interface WebRtcAnswerData {
    sdp: string;
}

export interface WebRtcIceCandidatesData {
    ice_candidates: WebRtcIceCandidate[];
}

export interface WebRtcEndData {
    reason: number;
}

interface WebRtcCallbackBase {
    webrtc_session_id: number;
    node_id: number | bigint;
    endpoint_id: number;
    fabric_index: number;
    /** The `client_session_key` the session was started with. Absent when it was started without one. */
    client_session_key?: string;
}

export type WebRtcCallbackData =
    | (WebRtcCallbackBase & { event_type: "offer"; data: WebRtcOfferData | null })
    | (WebRtcCallbackBase & { event_type: "answer"; data: WebRtcAnswerData | null })
    | (WebRtcCallbackBase & { event_type: "ice_candidates"; data: WebRtcIceCandidatesData | null })
    | (WebRtcCallbackBase & { event_type: "end"; data: WebRtcEndData | null });

/** Request fields shared by the `read` and `subscribe` commands. */
export interface InteractionReadArgs {
    node_id: number | bigint;
    /** "endpoint/cluster/attribute", wildcards as in `read_attribute`. */
    attribute_paths?: string[];
    /** `path` is "endpoint/cluster/event", wildcards as in `read_attribute`. */
    event_paths?: Array<{ path: string }>;
    /** Without it, a `read` has no event filter and returns every event the device holds. */
    event_min?: number | bigint;
    /** Defaults to true. */
    fabric_filtered?: boolean;
    /** `path` is "endpoint/cluster", both concrete. */
    data_version_filters?: Array<{ path: string; data_version: number }>;
}

/** A Matter status for one path: `status` is the Matter status code, `cluster_status` the cluster-specific one. */
export interface PathStatus {
    status: number;
    cluster_status?: number;
}

/**
 * Attribute values as in `read_attribute`, events as in `node_event`. The status maps are keyed by the path in the
 * request format and are present only when the device returned a status for a path.
 */
export interface InteractionReportData {
    attributes: AttributesData;
    events: Array<MatterNodeEvent>;
    attribute_status?: { [path: string]: PathStatus };
    event_status?: { [path: string]: PathStatus };
    /** Schema 14. The data version of each cluster with a reported attribute value, keyed by `endpoint/cluster`. */
    data_versions?: { [path: string]: number };
}

export interface CameraResolution {
    width: number;
    height: number;
}

/** A size a caller wants. At least one side is stated; an unstated side follows the camera's aspect ratio. */
export type CameraResolutionTarget = { width: number; height?: number } | { width?: number; height: number };

/**
 * Limits for the video stream. Equal min and max ask for exactly that value; the call fails if the
 * camera cannot serve it. Leave fields unset unless needed, so existing streams can be shared.
 */
export interface CameraVideoHints {
    /**
     * Codec names in preference order, e.g. ["H265", "H264"], as `camera_get_capabilities` reports
     * them (case-insensitive). The call fails with error 102 if the camera supports none of them.
     */
    codecs?: string[];
    /** `width` and `height` are integers 1 to 65535. */
    min_resolution?: CameraResolution;
    /** @see {@link CameraVideoHints.min_resolution} */
    max_resolution?: CameraResolution;
    /** Frames per second, an integer 1 to 65535. */
    min_frame_rate?: number;
    /** Frames per second, an integer 1 to 65535. */
    max_frame_rate?: number;
    /** Bits per second, an integer 1 to 4294967295. */
    min_bit_rate?: number;
    /** Bits per second, an integer 1 to 4294967295. */
    max_bit_rate?: number;
    /**
     * Whether the camera burns its manufacturer watermark into the picture.
     *
     * When set, only a stream with the same setting is used. `true` fails with error 102 on a camera
     * without the `Watermark` feature. When unset on a camera with the feature, no watermark is
     * requested and streams with one are not used; only the degraded fallback may still return one.
     */
    watermark_enabled?: boolean;
    /**
     * Whether the camera burns an on-screen display (date, time, device name) into the picture. Same
     * rules as `watermark_enabled`, for the `OnScreenDisplay` feature.
     */
    osd_enabled?: boolean;
}

/**
 * Exact values, not ranges; the call fails if the camera cannot meet one.
 *
 * Setting any of them makes audio required: without an audio stream the call fails with error 102
 * instead of going video-only. With none set, `audio` in the response is `null` if no audio stream
 * is available.
 */
export interface CameraAudioHints {
    /** Codec names, e.g. ["OPUS"], matched case-insensitively. */
    codecs?: string[];
    /**
     * An integer 1 to 8. Fails with error 102 if above `audio.channels` from `camera_get_capabilities`.
     */
    channel_count?: number;
    /** In Hz. Must be one of `audio.sample_rates` from `camera_get_capabilities`, or error 102. */
    sample_rate?: number;
    /** Bits per second, an integer 1 to 4294967295. Only a stream with this bit rate is reused. */
    bit_rate?: number;
}

export interface CameraRateDistortionPoint {
    /** Video codec name, e.g. "H264". */
    codec: string;
    resolution: CameraResolution;
    min_bit_rate: number;
}

export interface CameraSnapshotCapability {
    resolution: CameraResolution;
    max_frame_rate: number;
    /** Image codec name, e.g. "JPEG"; pass it back as camera_snapshot's `codec`. */
    image_codec: string;
    requires_encoded_pixels: boolean;
    requires_hardware_encoder: boolean;
}

export interface CameraAllocatedVideoStream {
    video_stream_id: number;
    /** Stream usage name, e.g. "LiveView". */
    stream_usage: string;
    /** Video codec name, e.g. "H264". */
    video_codec: string;
    min_resolution: CameraResolution;
    max_resolution: CameraResolution;
    min_frame_rate: number;
    max_frame_rate: number;
    min_bit_rate: number;
    max_bit_rate: number;
    reference_count: number;
    allocated_by_server: boolean;
    /** Whether the camera draws its watermark on this stream. Always false without the `Watermark` feature. */
    watermark_enabled: boolean;
    /** Whether the camera draws an on-screen display on this stream. Always false without the `OnScreenDisplay` feature. */
    osd_enabled: boolean;
}

export interface CameraAllocatedAudioStream {
    audio_stream_id: number;
    /** Stream usage name, e.g. "LiveView". */
    stream_usage: string;
    /** Audio codec name, e.g. "OPUS". */
    audio_codec: string;
    channel_count: number;
    sample_rate: number;
    bit_rate: number;
    bit_depth: number;
    reference_count: number;
    allocated_by_server: boolean;
}

export interface CameraAllocatedSnapshotStream {
    snapshot_stream_id: number;
    /** Image codec name, e.g. "JPEG". */
    image_codec: string;
    /**
     * Smallest frame size the stream was allocated for. Streams this server allocates use the same
     * value for both bounds.
     */
    min_resolution: CameraResolution;
    /** Largest frame size the stream was allocated for. */
    max_resolution: CameraResolution;
    reference_count: number;
    allocated_by_server: boolean;
    /** Frames per second the stream reserves. */
    frame_rate: number;
    /** Whether the stream uses `max_resolution` times `frame_rate` of the camera's `max_encoded_pixel_rate`. */
    encoded_pixels: boolean;
    /**
     * Whether the stream uses one of the camera's `max_concurrent_encoders`. It keeps the encoder
     * until released, even when `reference_count` is 0. Release it to make room after error 103.
     */
    hardware_encoder: boolean;
    /**
     * Whether the camera draws its watermark on this stream. Trust this over the `camera_snapshot`
     * request: the camera may use the video stream's setting instead.
     */
    watermark_enabled: boolean;
    /** Whether the camera draws an on-screen display on this stream. @see {@link CameraAllocatedSnapshotStream.watermark_enabled} */
    osd_enabled: boolean;
}

/**
 * A WebRTC session the camera reports for this server's fabric. After a server restart, this is the
 * only way to learn session ids.
 */
export interface CameraWebRtcSession {
    /** Pass it to `camera_stop_stream` to end the session. */
    webrtc_session_id: number;
    /** The controller the camera sees as the session's peer. */
    peer_node_id: number | bigint;
    peer_endpoint_id: number;
    /** Stream usage name, e.g. "LiveView". */
    stream_usage: string;
    video_stream_ids: number[];
    audio_stream_ids: number[];
    /** True when this server is the session's peer. Only then can `camera_stop_stream` end it. */
    established_by_this_server: boolean;
}

export interface CameraCapabilitiesResult {
    /**
     * The camera's AV Stream Management features: `Audio`, `Video`, `Snapshot`, `Privacy`, `Speaker`,
     * `ImageControl`, `Watermark`, `OnScreenDisplay`, `LocalStorage`, `HighDynamicRange`,
     * `NightVision`. Use this instead of the cluster's `FeatureMap`. Requesting a missing feature
     * fails with error 102.
     *
     * **Absent** means the camera has not reported its features yet, not that it has none. The server
     * then checks nothing against features.
     */
    features?: string[];
    /**
     * The camera's privacy switches; a key is absent when the camera has no such switch.
     *
     * While a switch is on, these calls fail with error 106:
     * - `hard_mode_on`: every session and snapshot.
     * - `soft_livestream_mode_enabled`: `LiveView` sessions and every snapshot.
     * - `soft_recording_mode_enabled`: `Recording` and `Analysis` sessions.
     *
     * Change the soft switches with `write_attribute` on the AV Stream Management cluster.
     */
    privacy: {
        soft_recording_mode_enabled?: boolean;
        soft_livestream_mode_enabled?: boolean;
        hard_mode_on?: boolean;
    };
    video: {
        sensor?: CameraResolution;
        min_viewport?: CameraResolution;
        max_fps?: number;
        max_hdr_fps?: number;
        hdr_capable?: boolean;
        rate_distortion_points: CameraRateDistortionPoint[];
        /**
         * Codec names from `rate_distortion_points`, usable as `camera_start_stream` video `codecs`.
         * When empty, `camera_start_stream` accepts any codec the cluster defines and the camera decides.
         */
        codecs: string[];
    };
    audio: {
        /** Codec names, usable as `camera_start_stream` audio `codecs`. */
        codecs: string[];
        /** Largest channel count the camera accepts; the `channel_count` hint must not exceed it. */
        channels?: number;
        /** Sample rates the camera accepts; the `sample_rate` hint must be one of them. */
        sample_rates: number[];
        /** Bit depths the camera accepts. The server picks one; there is no hint for it. */
        bit_depths: number[];
        /** Talkback support name: "NotSupported", "HalfDuplex" or "FullDuplex". */
        two_way_talk_support?: string;
    };
    snapshot: {
        capabilities: CameraSnapshotCapability[];
    };
    limits: {
        max_encoded_pixel_rate?: number;
        max_concurrent_encoders?: number;
        /** Bits per second. The server caps a stream's `max_bit_rate` at this value. */
        max_network_bandwidth?: number;
        /** Stream usage names, usable as `camera_start_stream` `stream_usage`. */
        supported_stream_usages: string[];
        stream_usage_priorities: string[];
    };
    allocated: {
        video: CameraAllocatedVideoStream[];
        audio: CameraAllocatedAudioStream[];
        snapshot: CameraAllocatedSnapshotStream[];
    };
    /** The camera's current WebRTC sessions. They are what a stream's `reference_count` counts. */
    sessions: CameraWebRtcSession[];
}

/**
 * Where the stream of a `camera_start_stream` or `camera_snapshot` result came from.
 *
 * - `allocated` — this call allocated the stream.
 * - `reused` — this server allocated the stream earlier in this run.
 * - `adopted` — the stream already existed and this server did not allocate it; most likely another
 *   controller did (`allocated_by_server: false`).
 *
 * `camera_release_stream` treats all three the same.
 */
export const CAMERA_STREAM_PROVENANCES = ["allocated", "reused", "adopted"] as const;

/** Where a `camera_start_stream` or `camera_snapshot` stream came from. @see CAMERA_STREAM_PROVENANCES */
export type CameraStreamProvenance = (typeof CAMERA_STREAM_PROVENANCES)[number];

/**
 * The ceilings lowered to fit the camera's encoder budget, each with the value it would have had
 * otherwise. @see CameraStartStreamVideoResult.narrowed_by_encoder_budget
 */
export interface CameraEncoderBudgetNarrowing {
    max_frame_rate?: number;
    max_resolution?: CameraResolution;
}

export interface CameraStartStreamVideoResult {
    /** The id `camera_release_stream` takes with `kind: "video"`. */
    stream_id: number;
    /** Video codec name, e.g. "H264". */
    codec: string;
    resolution: { min: CameraResolution; max: CameraResolution };
    frame_rate: { min: number; max: number };
    bit_rate: { min: number; max: number };
    /** Where the stream came from. @see CAMERA_STREAM_PROVENANCES */
    provenance: CameraStreamProvenance;
    /**
     * True when the stream is outside the range the server would normally allocate. It still meets
     * every limit the caller set.
     */
    degraded: boolean;
    /**
     * Video stream ids this request deallocated; absent when none. They may have belonged to another
     * controller. Reported even when an existing stream served the request in the end.
     */
    evicted_stream_ids?: number[];
    /**
     * The ceilings lowered to fit the camera's `max_encoded_pixel_rate`, which existing streams
     * partly use; absent when none. Only for new streams. Set `min_frame_rate` to keep the frame rate
     * and lower the resolution instead. `frame_rate.max` can be lower still if the camera refused the
     * first attempt.
     */
    narrowed_by_encoder_budget?: CameraEncoderBudgetNarrowing;
    /**
     * Whether the stream carries the camera's watermark. Can be true even if the request did not set
     * it. For a new stream this is the requested value; `allocated.video[]` in
     * `camera_get_capabilities` shows what the camera actually uses.
     */
    watermark_enabled: boolean;
    /** Whether the camera draws an on-screen display on it. @see {@link CameraStartStreamVideoResult.watermark_enabled} */
    osd_enabled: boolean;
}

export interface CameraStartStreamAudioResult {
    /** The id `camera_release_stream` takes with `kind: "audio"`. */
    stream_id: number;
    /** Audio codec name, e.g. "OPUS". */
    codec: string;
    channel_count: number;
    sample_rate: number;
    bit_rate: number;
    bit_depth: number;
    /** Where the stream came from. @see CAMERA_STREAM_PROVENANCES */
    provenance: CameraStreamProvenance;
}

export interface CameraStartStreamResult {
    webrtc_session_id: number;
    mode: "solicit_offer" | "provide_offer";
    video: CameraStartStreamVideoResult | null;
    audio: CameraStartStreamAudioResult | null;
    /**
     * True when `talkback` was asked for, the offer's audio can send, the camera states `HalfDuplex` or
     * `FullDuplex` and `audio` is not null. The audio direction in the camera's answer is the final word.
     */
    talkback: boolean;
}

/**
 * Every hint an error-102 `bound` can name. `min_resolution`, `min_frame_rate` and `min_bit_rate` are
 * `video` hints; `sample_rate` and `channel_count` are `audio` hints.
 */
export const CAMERA_BOUND_FIELDS = [
    "min_resolution",
    "min_frame_rate",
    "min_bit_rate",
    "sample_rate",
    "channel_count",
] as const;

/** The hint key an error-102 `bound` names. @see CAMERA_BOUND_FIELDS */
export type CameraBoundField = (typeof CAMERA_BOUND_FIELDS)[number];

/**
 * Every `reason` an error-102 payload can have, and what the client can do:
 *
 * - `codec` — the camera and the request (or its SDP offer) share no codec. Change `video.codecs`,
 *   `audio.codecs` or the codecs in the SDP.
 * - `bounds` — the camera cannot meet a resolution, frame-rate or bit-rate limit. `bound` names it
 *   when the server could tell before asking the camera.
 * - `feature` — the camera lacks a feature the request needs; `feature` names it. The request cannot
 *   fix this.
 * - `capability` — the camera has the feature but reports nothing usable, such as an empty
 *   `snapshot.capabilities`. The request cannot fix this.
 * - `offer` — the SDP rejects this track, does not receive it, or has no media section for it.
 *   `track` names the track. Change the SDP.
 * - `no_media` — no track is left, so the session would have no media. Request a track.
 * - `level` — the server cannot read the decode level in the SDP's `a=fmtp` line. Change that line.
 */
export const CAMERA_INCOMPATIBLE_REASONS = [
    "codec",
    "bounds",
    "feature",
    "capability",
    "offer",
    "no_media",
    "level",
] as const;

/** The `reason` an error-102 payload states. @see CAMERA_INCOMPATIBLE_REASONS */
export type CameraStreamIncompatibleReason = (typeof CAMERA_INCOMPATIBLE_REASONS)[number];

/** One privacy switch, as `camera_get_capabilities` reports it and error 106 names it. */
export type CameraPrivacyMode = keyof CameraCapabilitiesResult["privacy"];

/** Which track a stream belongs to, as `camera_release_stream` and error 103 spell it. */
export type CameraStreamKind = "video" | "audio" | "snapshot";

/**
 * Why a session opened with `camera_start_stream` ended.
 *
 * - `peer`: the camera sent `End`; `reason` carries its `WebRTCEndReasonEnum` value.
 * - `other_connection`: another connection sent `camera_stop_stream` or a `device_command` `EndSession`.
 * - `camera_restarted`: the camera restarted. Either the session is gone from its `CurrentSessions` in the
 *   endpoint's first change of that attribute within 30 seconds after a `StartUp` event (only the first change
 *   counts, even one that removes nothing), or the camera gave
 *   the session's id to a new session (also possible after its id counter wrapped).
 * - `camera_dropped`: the session is gone from the camera's `CurrentSessions` without an `End`, in a report
 *   not counted as a restart.
 * - `node_removed`: the node was removed from the fabric.
 */
export type CameraSessionEndCause =
    | "peer"
    | "other_connection"
    | "camera_restarted"
    | "camera_dropped"
    | "node_removed";

/** The `camera_session_ended` payload. */
export interface CameraSessionEndedData {
    node_id: number | bigint;
    endpoint_id: number;
    webrtc_session_id: number;
    cause: CameraSessionEndCause;
    /** `cause: "peer"` only, and only when the camera stated one: its `WebRTCEndReasonEnum` value. */
    reason?: number;
    /** The `client_session_key` the session was started with. Absent when it was started without one. */
    client_session_key?: string;
}

/**
 * Names a session in `camera_stop_stream` and `camera_provide_ice_candidates`: the camera's id, or the
 * `client_session_key` this connection gave `camera_start_stream`. Exactly one of the two.
 */
export type CameraSessionReference =
    | { webrtc_session_id: number; client_session_key?: never }
    | { client_session_key: string; webrtc_session_id?: never };

/** The `camera_stream_evicted` payload: a stream that no longer exists on the camera. */
export interface CameraStreamEvictedData {
    node_id: number | bigint;
    endpoint_id: number;
    kind: "video" | "snapshot";
    stream_id: number;
}

/** One entry of error 103's `allocated`: a stream holding capacity the refused request needed. */
export interface CameraOccupyingStream {
    /** Can differ from the requested kind: a refused snapshot reports video streams. */
    kind: CameraStreamKind;
    stream_id: number;
    reference_count: number;
}

/** The caller limit the server ruled out before asking the camera. */
export interface CameraStreamIncompatibleBound {
    field: CameraBoundField;
    /** The value the caller stated, as text: `"1920x1080"` for a resolution, digits otherwise. */
    requested: string;
    /**
     * What the limit ran into, as text: the highest possible value for a range, or the camera's list
     * of values for `sample_rate`.
     */
    limit: string;
}

/** The fields every error-102 `details` object carries, whatever its `reason`. */
interface CameraStreamIncompatibleErrorFacts {
    message: string;
    /** The camera's codec names. Empty when the camera did not refuse, for example when the offer did. */
    device: string[];
    requested: string[];
    /** Matter status code from the camera, when the camera rejected the request. */
    device_status?: number;
}

/** The fields an error-102 failure about one of `camera_start_stream`'s two tracks can name. */
interface CameraStreamIncompatibleErrorTrackFacts extends CameraStreamIncompatibleErrorFacts {
    /** Which `camera_start_stream` track failed. Absent for commands without tracks, such as `camera_snapshot`. */
    track?: "video" | "audio";
}

/**
 * Error 102's `details`. Reason-specific fields exist only for their reason; `no_media` has no
 * `track`. @see CAMERA_INCOMPATIBLE_REASONS
 */
export type CameraStreamIncompatibleErrorDetails =
    | (CameraStreamIncompatibleErrorTrackFacts & {
          reason: "feature";
          /** The missing feature, spelled as in `camera_get_capabilities` `features`. */
          feature: string;
      })
    | (CameraStreamIncompatibleErrorTrackFacts & {
          reason: "bounds";
          /** Present when the server ruled the limit out before asking the camera. */
          bound?: CameraStreamIncompatibleBound;
      })
    | (CameraStreamIncompatibleErrorTrackFacts & { reason: "codec" | "capability" | "offer" | "level" })
    | (CameraStreamIncompatibleErrorFacts & { reason: "no_media" });

/** Error 103's `details`. */
export interface CameraResourceExhaustedErrorDetails {
    message: string;
    allocated: CameraOccupyingStream[];
    max_concurrent_encoders?: number;
    max_encoded_pixel_rate?: number;
}

/** Error 104's `details`. `reference_count` is the last count the server read; absent when it was 0. */
export interface CameraStreamInUseErrorDetails {
    message: string;
    stream_id: number;
    reference_count?: number;
}

/** Error 105's `details`. */
export interface CameraNotSupportedErrorDetails {
    message: string;
    missing_clusters: number[];
}

/**
 * Error 107's `details`. `schedule` is absent for `lock_get_schedule_capabilities`; `feature` is the missing
 * Door Lock feature, absent when the endpoint has no Door Lock cluster.
 */
export interface LockScheduleNotSupportedErrorDetails {
    message: string;
    schedule?: LockScheduleType;
    feature?: "WeekDayAccessSchedules" | "YearDayAccessSchedules" | "HolidaySchedules";
}

/**
 * Error 106's `details`. `modes` lists every switch that blocks the call; `device_status` is the one
 * status the camera answered.
 */
export interface CameraPrivacyModeErrorDetails {
    message: string;
    modes: CameraPrivacyMode[];
    device_status: number;
}

/** Error 100's `details`. */
export interface IcdMultiAdminErrorDetails {
    message: string;
    admin_vendor_ids: number[];
}

export interface CameraSnapshotResult {
    /** Base64-encoded image bytes. */
    data: string;
    /** Image codec name, e.g. "JPEG". */
    codec: string;
    resolution: CameraResolution;
    /**
     * Without `resolution`: the image has fewer pixels than the best capability the request allowed. With
     * `resolution`: in every side the target states, the image is smaller than the target and than the
     * capability the target selected.
     */
    degraded: boolean;
    /**
     * The snapshot stream the image came from. It stays allocated; free it with `camera_release_stream`.
     * Until then, a stream that uses the hardware encoder can block new video streams on a camera with
     * one encoder.
     */
    stream_id: number;
    /** Where the stream came from. @see CAMERA_STREAM_PROVENANCES */
    provenance: CameraStreamProvenance;
}

export interface APICommands {
    start_listening: {
        requestArgs: Record<string, never>;
        response: Array<MatterNodeData>;
    };
    diagnostics: {
        requestArgs: Record<string, never>;
        response: {
            info: ServerInfoMessage;
            nodes: Array<MatterNodeData>;
            events: Array<MatterNodeEvent>;
        };
    };
    server_info: {
        requestArgs: Record<string, never>;
        response: ServerInfoMessage;
    };
    get_nodes: {
        requestArgs: { only_available?: boolean };
        response: Array<MatterNodeData>;
    };
    get_node: {
        requestArgs: { node_id: number | bigint };
        response: MatterNodeData;
    };
    commission_with_code: {
        requestArgs: {
            code: string;
            network_only?: boolean;
            wifi_credentials_id?: string;
            thread_dataset_id?: string;
            /**
             * Schema 14. Seconds to find the device and establish PASE with it, at most 172800 (48 hours, the longest a device
             * announces for commissioning); matter.js searches 3 minutes without it.
             */
            discovery_timeout_s?: number;
        };
        response: MatterNodeData;
    };
    commission_on_network: {
        requestArgs: {
            setup_pin_code: number;
            /** Discovery filter type: 0=None, 1=ShortDiscriminator, 2=LongDiscriminator, 3=VendorId, 4=DeviceType */
            filter_type?: number;
            /** Filter value (discriminator, vendor ID or device type depending on filter_type) */
            filter?: number;
            /** Direct IP address for commissioning */
            ip_addr?: string;
            /** Schema 14. Same as `discovery_timeout_s` of `commission_with_code`. */
            discovery_timeout_s?: number;
        };
        response: MatterNodeData;
    };
    /** Schema 14. Decodes a QR code payload or a manual pairing code without contacting any device. */
    parse_onboarding_payload: {
        requestArgs: { code: string };
        response: OnboardingPayloadResult;
    };
    set_wifi_credentials: {
        requestArgs: { ssid: string; credentials: string; id?: string };
        response: Record<string, never>;
    };
    set_thread_dataset: {
        requestArgs: { dataset: string; id?: string };
        response: Record<string, never>;
    };
    remove_wifi_credentials: {
        requestArgs: { id?: string };
        response: Record<string, never>;
    };
    remove_thread_dataset: {
        requestArgs: { id?: string };
        response: Record<string, never>;
    };
    /** List stored WiFi/Thread credential summaries (no secrets). @since schema 12 */
    get_all_credentials: {
        requestArgs: Record<string, never>;
        response: AllCredentialsSummary;
    };
    /** mDNS-discovered Thread Border Routers (passive). @since schema 12 */
    get_thread_border_routers: {
        requestArgs: Record<string, never>;
        response: BorderRouterEntry[];
    };
    /**
     * Per-Thread-network diagnostics. `ext_pan_id` selects one network (returns the batch, or `null`
     * when nothing is cached / diagnostics are disabled); omitted returns an array of all known
     * networks. `force` bypasses the cache. Also streamed via the `thread_diagnostics_updated` event.
     * @since schema 12
     */
    get_thread_diagnostics: {
        requestArgs: { ext_pan_id?: string; force?: boolean };
        response: ThreadDiagnosticsBatch | ThreadDiagnosticsBatch[] | null;
    };
    /**
     * Full Matter network topology (Thread mesh + Wi-Fi). `refresh` re-reads the Thread
     * neighbor/route tables (and Wi-Fi diagnostics) from online nodes before building the
     * snapshot; omitted/false builds from the current attribute cache. Issuing this command
     * also opts the connection in to the `network_topology_updated` event. @since schema 13
     */
    get_network_topology: {
        requestArgs: { refresh?: boolean };
        response: NetworkTopology;
    };
    open_commissioning_window: {
        requestArgs: {
            node_id: number | bigint;
            timeout?: number;
            iteration?: number;
            /**
             * Commissioning window type: 0=Enhanced, 1=Basic.
             * Currently ignored by the server (always uses Enhanced).
             */
            option?: 0 | 1;
            /** Discriminator value (null for random) */
            discriminator?: number | null;
        };
        response: CommissioningParameters;
    };
    discover: {
        requestArgs: Record<string, never>;
        response: CommissionableNodeData[];
    };
    interview_node: {
        requestArgs: { node_id: number | bigint };
        response: null;
    };
    get_icd_state: {
        requestArgs: { node_id: number | bigint };
        response: IcdStateData;
    };
    register_icd: {
        requestArgs: {
            node_id: number | bigint;
            allow_multi_admin?: boolean;
            ignored_vendors?: number[];
        };
        response: IcdStateData;
    };
    resync_icd: {
        requestArgs: { node_id: number | bigint };
        response: null;
    };
    unregister_icd: {
        requestArgs: { node_id: number | bigint; force?: boolean };
        response: IcdStateData;
    };
    device_command: {
        requestArgs: {
            node_id: number | bigint;
            /**
             * Required, except when `node_id` is a Group Node ID: then leave it out.
             */
            endpoint_id?: number | null;
            cluster_id: number;
            command_name: string;
            payload: unknown;
            /** Response type hint passed by the client SDK (currently unused by server) */
            response_type: unknown;
            timed_request_timeout_ms?: number | null;
            interaction_timeout_ms?: number | null;
        };
        /** The command's response payload, or `null` when it has none or was groupcast (no node answers). */
        response: unknown;
    };
    /**
     * `ProvideOffer` and `SolicitOffer` start a session and answer with its id; `ProvideAnswer` and
     * `ProvideIceCandidates` act on an existing session and answer `null`.
     *
     * For clients that allocate their own streams. For sessions from `camera_start_stream`, use
     * `camera_provide_answer`, `camera_provide_ice_candidates` and `camera_stop_stream`.
     */
    send_webrtc_provider_command: {
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            command_name: WebRtcProviderCommandName;
            payload: Record<string, unknown>;
        };
        response: unknown;
    };
    /** Read-only: what the camera reports and what is allocated on it. */
    camera_get_capabilities: {
        requestArgs: { node_id: number | bigint; endpoint_id: number };
        response: CameraCapabilitiesResult;
    };
    /** Sends `ProvideOffer` when `sdp` is set, `SolicitOffer` otherwise. `video: false` or `audio: false` leaves out that track. */
    camera_start_stream: {
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            /**
             * `LiveView`, `Recording` or `Analysis`, as listed in `camera_get_capabilities`
             * `supported_stream_usages` (case-insensitive). `Internal` is refused.
             */
            stream_usage: string;
            sdp?: string;
            video?: CameraVideoHints | false;
            audio?: CameraAudioHints | false;
            /** Up to 10 entries. */
            ice_servers?: CameraIceServer[];
            /** 1 to 16 characters. */
            ice_transport_policy?: string;
            metadata_enabled?: boolean;
            /**
             * Whether the server may deallocate an unused stream to make room. Defaults to true;
             * evicted ids are in `video.evicted_stream_ids`. Set false to keep other controllers'
             * streams; the request can then still succeed with `video.degraded` true.
             */
            allow_eviction?: boolean;
            /**
             * Defaults to false: the server rewrites the offer's sending audio sections so the camera is not
             * asked to play audio. `true` forwards the offer unchanged and requires `sdp`.
             */
            talkback?: boolean;
            /**
             * 1 to 128 characters, unique among this connection's sessions that are starting or open. Echoed
             * on every `webrtc_callback` and `camera_session_ended` event of the session, and accepted by
             * `camera_stop_stream` and `camera_provide_ice_candidates` in place of `webrtc_session_id`, also
             * while this command is still running.
             */
            client_session_key?: string;
        };
        response: CameraStartStreamResult;
    };
    /**
     * Ends the WebRTC session; its streams stay allocated. Also works for sessions from before a server
     * restart. `ended` is false when the camera answers `NOT_FOUND`: an unknown id or another
     * controller's session. Other failures throw.
     */
    camera_stop_stream: {
        /**
         * A `client_session_key` whose `camera_start_stream` is still running cancels that start: it fails
         * with error 7, and `ended` says whether the camera had opened a session that the server then ended.
         */
        requestArgs: { node_id: number | bigint; endpoint_id: number } & CameraSessionReference;
        response: { ended: boolean };
    };
    /**
     * Sends the SDP answer (`ProvideAnswer`) after `camera_start_stream` without `sdp`. The camera's
     * offer arrives as a `webrtc_callback` `offer` event. An unknown session id fails with `NOT_FOUND`.
     */
    camera_provide_answer: {
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            webrtc_session_id: number;
            sdp: string;
        };
        response: null;
    };
    /**
     * Sends ICE candidates to an existing session (`ProvideIceCandidates`). Entries have the same shape
     * as in a `webrtc_callback` `ice_candidates` event.
     */
    camera_provide_ice_candidates: {
        /**
         * A `client_session_key` whose `camera_start_stream` is still running queues the candidates; they
         * are sent once that command has answered, and this command answers when they were sent.
         */
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            /** At least one entry. */
            ice_candidates: WebRtcIceCandidate[];
        } & CameraSessionReference;
        response: null;
    };
    camera_snapshot: {
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            /** Ceiling: a capability larger than this in either dimension is not used. */
            max_resolution?: { width: number; height: number };
            /**
             * The size wanted, such as a thumbnail's. The server uses the smallest capability that reaches
             * it in every stated dimension (within `max_resolution`), or the largest allowed one when none
             * does, and asks the camera for the target fitted into that capability's aspect ratio, so the
             * camera can scale the image down. A camera that cannot scale returns the capability's own
             * size. `degraded` compares each side the target states with the smaller of the target and that
             * capability. Absent: the largest allowed capability.
             */
            resolution?: CameraResolutionTarget;
            /** Image codec name from `camera_get_capabilities`, e.g. "JPEG". */
            codec?: string;
            /**
             * Whether the camera burns its manufacturer watermark into the image. `true` fails with
             * error 102 on a camera without the `Watermark` feature. When unset on a camera with the
             * feature, no watermark is requested and snapshot streams with one are not used. The camera
             * may apply the video stream's setting instead; `camera_get_capabilities` shows the result.
             */
            watermark_enabled?: boolean;
            /** Whether the camera burns an on-screen display into the image. @see watermark_enabled */
            osd_enabled?: boolean;
        };
        response: CameraSnapshotResult;
    };
    /** Deallocates a stream, whoever allocated it. Fails with error 104 while the stream is in use. */
    camera_release_stream: {
        requestArgs: {
            node_id: number | bigint;
            endpoint_id: number;
            kind: "video" | "audio" | "snapshot";
            stream_id: number;
        };
        response: null;
    };
    remove_node: {
        requestArgs: { node_id: number | bigint };
        response: null;
    };
    get_vendor_names: {
        requestArgs: { filter_vendors?: Array<number> };
        response: { [key: string]: string };
    };
    /**
     * Schema 14. Paths use the `read_attribute` format; event paths are "endpoint/cluster/event". Only available with
     * the server running with auto subscription disabled.
     */
    subscribe: {
        requestArgs: Omit<InteractionReadArgs, "event_paths"> & {
            event_paths?: Array<{ path: string; is_urgent?: boolean }>;
            /** Seconds. */
            min_interval: number;
            /** Seconds. */
            max_interval: number;
            /** Defaults to false. */
            keep_subscriptions?: boolean;
        };
        /** Carries the priming report; `subscription_report` carries only the later ones. */
        response: InteractionReportData & { subscription_id: number };
    };
    /**
     * Schema 14. Only the connection that opened the subscription can end it. Only available with the server running
     * with auto subscription disabled.
     */
    unsubscribe: {
        /** A subscription id is only unique per node, so the node is part of it. */
        requestArgs: { node_id: number | bigint; subscription_id: number };
        response: null;
    };
    /**
     * Schema 14. Switches the server's own subscription to the node on, until the server restarts. Only available with
     * the server running with auto subscription disabled. Ends the node's subscriptions opened with `subscribe`. Resolves
     * once the subscription is active; fails when matter.js finds the device unreachable meanwhile, when the
     * subscription is not active within 4 minutes 15 seconds, or when the node is removed or the server shuts down
     * meanwhile, and the node then stays switched on. Also fails when `disable_auto_subscription` switches the node off
     * meanwhile.
     */
    enable_auto_subscription: {
        requestArgs: { node_id: number | bigint };
        response: null;
    };
    /** Schema 14. Only available with the server running with auto subscription disabled. */
    disable_auto_subscription: {
        requestArgs: { node_id: number | bigint };
        response: null;
    };
    /** Schema 14. */
    read: {
        requestArgs: InteractionReadArgs;
        response: InteractionReportData;
    };
    read_attribute: {
        requestArgs: {
            node_id: number | bigint;
            /** Single attribute path or array of paths. Supports wildcards (*) for cluster and attribute IDs. */
            attribute_path: string | string[];
            /** Filter by fabric (default: false) */
            fabric_filtered?: boolean;
        };
        response: AttributesData;
    };
    /**
     * Schema 14. Sends all commands to the node in one InvokeRequest, in the given order, never split and never combined
     * with other commands. Not for groups.
     */
    batched_device_commands: {
        requestArgs: {
            node_id: number | bigint;
            /** At most as many commands as the node accepts per invoke (its MaxPathsPerInvoke). */
            commands: Array<{ endpoint_id: number; cluster_id: number; command_name: string; payload?: unknown }>;
            /** Sends the batch after one Timed Request with this timeout (0 to 65535). */
            timed_request_timeout_ms?: number | null;
            /** Time the device may take to process the batch. */
            interaction_timeout_ms?: number | null;
        };
        /** One entry per command, in request order; a command's failure does not fail the request. */
        response: BatchedCommandResult[];
    };
    write_attribute: {
        requestArgs: {
            node_id: number | bigint;
            /**
             * `endpoint/cluster/attribute`. `*` as the endpoint writes every endpoint of the node that has the attribute
             * (schema 14), and is required when `node_id` is a Group Node ID.
             */
            attribute_path: string;
            value: unknown;
            /** Schema 14. Sends the write as a timed write with this timeout (0 to 65535); unicast only. */
            timed_request_timeout_ms?: number | null;
        };
        /**
         * The node's write status per path it answered for: one entry for a specific endpoint, one per endpoint reached
         * for a wildcard endpoint. `null` for a groupcast (no node answers).
         */
        response: Array<{
            Path: { EndpointId: number; ClusterId: number; AttributeId: number };
            Status: number;
            ClusterStatus?: number;
        }> | null;
    };
    /**
     * Schema 15. Writes an attribute with the Atomic quality inside one atomic write: BeginWrite, the write, then
     * CommitWrite, or RollbackWrite when the write fails. Any other attribute is refused.
     */
    write_atomic_attribute: {
        requestArgs: {
            node_id: number | bigint;
            /** `endpoint/cluster/attribute`, without a wildcard. */
            attribute_path: string;
            value: unknown;
            /**
             * The cluster's data version as `read` reports it in `data_versions`. The device refuses the write with
             * status 146 (DATA_VERSION_MISMATCH) when the cluster changed since. Required unless
             * `skip_data_version_check` is set.
             */
            data_version?: number | null;
            /** Writes without a data version check; refused together with `data_version`. */
            skip_data_version_check?: boolean | null;
            /**
             * On status 146, the server sends the write again without `data_version`, in the same atomic write, so the
             * value replaces whatever changed since the read.
             */
            ignore_data_version_mismatch?: boolean | null;
            /**
             * Sends the write as a timed write with this timeout (0 to 65535). A timed write, by a value above 0 or
             * because the attribute requires one, needs `skip_data_version_check` instead of `data_version`.
             */
            timed_request_timeout_ms?: number | null;
            /** How long the device holds the pending write (1 to 65535, default 30000); the device may shorten it. */
            atomic_timeout_ms?: number | null;
        };
        /** One entry, as for `write_attribute`: Status 0 once the device committed the value. */
        response: Array<{
            Path: { EndpointId: number; ClusterId: number; AttributeId: number };
            Status: number;
            ClusterStatus?: number;
        }>;
    };
    ping_node: {
        requestArgs: { node_id: number | bigint; attempts?: number };
        response: NodePingResult;
    };
    import_test_node: {
        requestArgs: { dump: string };
        response: null;
    };
    get_node_ip_addresses: {
        requestArgs: { node_id: number | bigint; prefer_cache?: boolean; scoped?: boolean };
        response: Array<string>;
    };
    check_node_update: {
        requestArgs: { node_id: number | bigint };
        response: MatterSoftwareVersion | null;
    };
    update_node: {
        requestArgs: { node_id: number | bigint; software_version: number | string };
        response: MatterSoftwareVersion | null;
    };
    initiate_ota_upload: {
        requestArgs: Record<string, never>;
        response: OtaUploadTicket;
    };
    discover_commissionable_nodes: {
        requestArgs: Record<string, never>;
        response: CommissionableNodeData[];
    };
    get_matter_fabrics: {
        requestArgs: { node_id: number | bigint };
        response: MatterFabricData[];
    };
    remove_matter_fabric: {
        requestArgs: { node_id: number | bigint; fabric_index: number };
        response: Record<string, never>;
    };
    set_acl_entry: {
        requestArgs: { node_id: number | bigint; entry: AccessControlEntry[] };
        response: AttributeWriteResult[] | null;
    };
    set_node_binding: {
        requestArgs: { node_id: number | bigint; endpoint: number; bindings: BindingTarget[] };
        response: AttributeWriteResult[] | null;
    };
    set_default_fabric_label: {
        requestArgs: { label: string | null };
        response: null;
    };
    get_fabric_label: {
        requestArgs: Record<string, never>;
        response: { fabric_label: string | null };
    };
    get_loglevel: {
        requestArgs: Record<string, never>;
        response: LogLevelResponse;
    };
    set_loglevel: {
        requestArgs: { console_loglevel?: SettableLogLevelString; file_loglevel?: SettableLogLevelString };
        response: LogLevelResponse;
    };
    /** Read-only, from the server's cache: which schedule types the lock supports and how many entries each holds. */
    lock_get_schedule_capabilities: {
        requestArgs: LockTarget;
        response: LockScheduleCapabilities;
    };
    lock_set_week_day_schedule: {
        requestArgs: LockTarget & LockWeekDaySchedule;
        response: null;
    };
    /** `null` when the lock holds no such entry. */
    lock_get_week_day_schedule: {
        requestArgs: LockTarget & { user_index: number; week_day_index: number };
        response: LockWeekDaySchedule | null;
    };
    lock_clear_week_day_schedule: {
        requestArgs: LockTarget & { user_index: number; week_day_index: number | "all" };
        response: null;
    };
    lock_set_year_day_schedule: {
        requestArgs: LockTarget & LockYearDaySchedule;
        response: null;
    };
    /** `null` when the lock holds no such entry. */
    lock_get_year_day_schedule: {
        requestArgs: LockTarget & { user_index: number; year_day_index: number };
        response: LockYearDaySchedule | null;
    };
    lock_clear_year_day_schedule: {
        requestArgs: LockTarget & { user_index: number; year_day_index: number | "all" };
        response: null;
    };
    lock_set_holiday_schedule: {
        requestArgs: LockTarget & LockHolidaySchedule;
        response: null;
    };
    /** `null` when the lock holds no such entry. */
    lock_get_holiday_schedule: {
        requestArgs: LockTarget & { holiday_index: number };
        response: LockHolidaySchedule | null;
    };
    lock_clear_holiday_schedule: {
        requestArgs: LockTarget & { holiday_index: number | "all" };
        response: null;
    };
}

/** A Door Lock endpoint. */
export interface LockTarget {
    node_id: number | bigint;
    endpoint_id: number;
}

export const LOCK_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
export type LockWeekday = (typeof LOCK_WEEKDAYS)[number];

export const LOCK_OPERATING_MODES = ["normal", "vacation", "privacy", "no_remote_lock_unlock", "passage"] as const;
export type LockOperatingMode = (typeof LOCK_OPERATING_MODES)[number];

export type LockScheduleType = "week_day" | "year_day" | "holiday";

/** `start` is before `end`, both "HH:MM" on a 24-hour clock in the lock's local time. */
export interface LockWeekDaySchedule {
    user_index: number;
    week_day_index: number;
    /** At least one day, each at most once; answers list them Monday first. */
    days: LockWeekday[];
    start: string;
    end: string;
}

/**
 * `start` is before `end`, both "YYYY-MM-DDTHH:MM:SS" (seconds optional in requests) in the lock's local
 * time, with no offset: the Door Lock cluster keeps these times as local wall-clock time.
 */
export interface LockYearDaySchedule {
    user_index: number;
    year_day_index: number;
    start: string;
    end: string;
}

/** Times as in {@link LockYearDaySchedule}. */
export interface LockHolidaySchedule {
    holiday_index: number;
    start: string;
    end: string;
    operating_mode: LockOperatingMode;
}

/** A count is `null` when the lock does not report it. */
export interface LockScheduleCapabilities {
    total_users: number | null;
    week_day: { supported: boolean; per_user: number | null };
    year_day: { supported: boolean; per_user: number | null };
    holiday: { supported: boolean; total: number | null };
}

/** Utility type to extract request args for a command */
export type ArgsOf<R extends keyof APICommands> = APICommands[R]["requestArgs"];

/** Utility type to extract response type for a command */
export type ResponseOf<R extends keyof APICommands> = APICommands[R]["response"];

/**
 * Log levels the server reports (`get_loglevel`/`set_loglevel` response): the
 * Python Matter Server names plus `notice`.
 */
export type LogLevelString = "critical" | "error" | "warning" | "notice" | "info" | "debug";

/**
 * Log levels `set_loglevel` accepts as input: the reported names plus the
 * matter.js aliases `fatal` (= `critical`) and `warn` (= `warning`).
 */
export type SettableLogLevelString = LogLevelString | "fatal" | "warn";

/** Response for get_loglevel and set_loglevel commands */
export interface LogLevelResponse {
    console_loglevel: LogLevelString;
    file_loglevel: LogLevelString | null;
}

/** Access Control Entry for set_acl_entry command */
export interface AccessControlEntry {
    privilege: number;
    auth_mode: number;
    subjects: Array<number | bigint> | null;
    targets: AccessControlTarget[] | null;
}

export interface AccessControlTarget {
    cluster: number | null;
    endpoint: number | null;
    device_type: number | null;
}

/** Binding target for set_node_binding command */
export interface BindingTarget {
    node: number | bigint | null;
    group: number | null;
    endpoint: number | null;
    cluster: number | null;
}

/** Attribute write result for set_acl_entry and set_node_binding responses */
export interface AttributeWriteResult {
    path: { endpoint_id: number; cluster_id: number; attribute_id: number };
    status: number;
}

/** Matter node event structure */
export interface MatterNodeEvent {
    node_id: number | bigint;
    endpoint_id: number;
    cluster_id: number;
    event_id: number;
    event_number: number | bigint;
    priority: number;
    timestamp: number | bigint;
    timestamp_type: number;
    data: unknown | null;
}

export interface CommandMessage {
    message_id: string;
    command: keyof APICommands;
    args?: APICommands[keyof APICommands]["requestArgs"];
}

export interface AllCredentialsSummary {
    wifi: Array<{ id: string; ssid: string }>;
    thread: Array<{ id: string; networkName?: string; extPanId?: string }>;
}

export interface ServerInfoMessage {
    fabric_id: number | bigint;
    compressed_fabric_id: number | bigint;
    /** The fabric index. Note: Only available with OHF Matter Server, not Python Matter Server. */
    fabric_index?: number;
    schema_version: number;
    min_supported_schema_version: number;
    sdk_version: string;
    wifi_credentials_set: boolean;
    wifi_ssid?: string;
    thread_credentials_set: boolean;
    bluetooth_enabled: boolean;
    /** True when BLE proxy mode is enabled (server exposes `/ble` WebSocket endpoint for a remote proxy client). Note: Only available with OHF Matter Server, not Python Matter Server. */
    ble_proxy_enabled?: boolean;
    /** The controller's own operational (CASE) node id. Note: Only available with OHF Matter Server, not Python Matter Server. */
    controller_node_id?: number | bigint;
}

/** WebSocket event types and their data payloads */
export interface APIEvents {
    node_added: {
        data: MatterNodeData;
    };
    node_updated: {
        data: MatterNodeData;
    };
    node_removed: {
        data: number | bigint;
    };
    node_event: {
        data: MatterNodeEvent;
    };
    attribute_updated: {
        data: [node_id: number | bigint, attribute_path: string, value: unknown];
    };
    server_shutdown: {
        data: Record<string, never>;
    };
    endpoint_added: {
        data: { node_id: number | bigint; endpoint_id: number };
    };
    endpoint_removed: {
        data: { node_id: number | bigint; endpoint_id: number };
    };
    server_info_updated: {
        data: ServerInfoMessage;
    };
    thread_diagnostics_updated: {
        data: ThreadDiagnosticsBatch;
    };
    network_topology_updated: {
        data: NetworkTopology;
    };
    /**
     * WebRTC signalling from the camera. For a session from `camera_start_stream`, sent only to the
     * connection that opened it, and only after that command's response. Otherwise sent to every
     * connection that has issued a WebRTC command.
     */
    webrtc_callback: {
        data: WebRtcCallbackData;
    };
    subscription_report: {
        data: SubscriptionReportData;
    };
    subscription_ended: {
        data: SubscriptionEndedData;
    };
    /**
     * A session ended without this connection's own `camera_stop_stream` or `EndSession`. `cause` says why.
     * For a session opened with `camera_start_stream` this is the one end event a client needs: it is sent
     * for every end, the camera's own `End` included (which also arrives as a `webrtc_callback` `end`).
     *
     * Sent to the connection that opened the session. For a session the server has no record of, sent
     * to every connection that has issued a `camera_*` command (`send_webrtc_provider_command` does not count).
     * Never sent to the connection that ended it, and not sent when a session ends because a
     * connection closed or the server stopped.
     */
    camera_session_ended: {
        data: CameraSessionEndedData;
    };
    /**
     * The server deallocated a stream to make room for another request on the same camera. Sent to
     * every connection that has issued a camera command. Evicted video ids also appear in
     * `video.evicted_stream_ids`. Audio streams are never evicted.
     */
    camera_stream_evicted: {
        data: CameraStreamEvictedData;
    };
}

/** All known event type names */
export type EventTypes = keyof APIEvents;

interface ServerEventNodeAdded {
    event: "node_added";
    data: MatterNodeData;
}
interface ServerEventNodeUpdated {
    event: "node_updated";
    data: MatterNodeData;
}
interface ServerEventNodeRemoved {
    event: "node_removed";
    data: number | bigint;
}
interface ServerEventNodeEvent {
    event: "node_event";
    data: MatterNodeEvent;
}
interface ServerEventAttributeUpdated {
    event: "attribute_updated";
    data: [number | bigint, string, unknown];
}
interface ServerEventServerShutdown {
    event: "server_shutdown";
    data: Record<string, never>;
}
interface ServerEventEndpointAdded {
    event: "endpoint_added";
    data: { node_id: number | bigint; endpoint_id: number };
}
interface ServerEventEndpointRemoved {
    event: "endpoint_removed";
    data: { node_id: number | bigint; endpoint_id: number };
}
interface ServerEventInfoUpdated {
    event: "server_info_updated";
    data: ServerInfoMessage;
}
interface ServerEventThreadDiagnosticsUpdated {
    event: "thread_diagnostics_updated";
    data: ThreadDiagnosticsBatch;
}
interface ServerEventNetworkTopologyUpdated {
    event: "network_topology_updated";
    data: NetworkTopology;
}
interface ServerEventWebRtcCallback {
    event: "webrtc_callback";
    data: WebRtcCallbackData;
}
/** Schema 14: sent only to the connection that opened the subscription. */
export interface SubscriptionReportData extends InteractionReportData {
    node_id: number | bigint;
    subscription_id: number;
}

/** Schema 14. */
export interface SubscriptionEndedData {
    node_id: number | bigint;
    subscription_id: number;
}
interface ServerEventSubscriptionReport {
    event: "subscription_report";
    data: SubscriptionReportData;
}
/** Schema 14: a subscription ended without `unsubscribe`; sent only to the connection that opened it. */
interface ServerEventSubscriptionEnded {
    event: "subscription_ended";
    data: SubscriptionEndedData;
}
interface ServerEventCameraSessionEnded {
    event: "camera_session_ended";
    data: CameraSessionEndedData;
}
interface ServerEventCameraStreamEvicted {
    event: "camera_stream_evicted";
    data: CameraStreamEvictedData;
}

export type EventMessage =
    | ServerEventNodeAdded
    | ServerEventNodeUpdated
    | ServerEventNodeRemoved
    | ServerEventNodeEvent
    | ServerEventAttributeUpdated
    | ServerEventServerShutdown
    | ServerEventEndpointAdded
    | ServerEventEndpointRemoved
    | ServerEventInfoUpdated
    | ServerEventThreadDiagnosticsUpdated
    | ServerEventNetworkTopologyUpdated
    | ServerEventWebRtcCallback
    | ServerEventSubscriptionReport
    | ServerEventSubscriptionEnded
    | ServerEventCameraSessionEnded
    | ServerEventCameraStreamEvicted;

export interface ResultMessageBase {
    message_id: string;
}

/** The device's answer to one command of `batched_device_commands`. */
export interface BatchedCommandResult {
    /** Matter status; 0 for success. */
    status: number;
    cluster_status?: number;
    /** The command's response payload, when it has one. */
    response?: unknown;
}

/** One payload of a QR code, as `parse_onboarding_payload` decodes it. */
export interface QrOnboardingPayload {
    version: number;
    /** Left out when the payload says 0 (unspecified). */
    vendor_id?: number;
    /** Left out when the payload says 0 (unspecified). */
    product_id?: number;
    /** 0 standard, 1 user-intent, 2 custom. */
    flow_type: number;
    /** The discovery capabilities bitmask as encoded in the payload. */
    discovery_capabilities: number;
    discriminator: number;
    setup_pin_code: number;
}

/** Result of `parse_onboarding_payload`. */
export type OnboardingPayloadResult =
    | { type: "qr"; payloads: QrOnboardingPayload[] }
    | {
          type: "manual";
          short_discriminator: number;
          setup_pin_code: number;
          /** Only in the 21-digit form, and left out where it says 0. */
          vendor_id?: number;
          /** Only in the 21-digit form, and left out where it says 0. */
          product_id?: number;
      };

/** Why commissioning failed; sent with `commission_with_code` and `commission_on_network` errors. */
export type CommissionFailureReason =
    | "not-discovered"
    | "passcode-mismatch"
    | "invalid-payload"
    | "attestation-rejected"
    | "timeout"
    | "other";

export interface ErrorResultMessage extends ResultMessageBase {
    error_code: number;
    details?: string;
    /** The Matter status received from the device, when matter.js reports the failure as one; see the API docs. */
    status?: number;
    cluster_status?: number;
    reason?: CommissionFailureReason;
}

export interface SuccessResultMessage extends ResultMessageBase {
    result: unknown;
}

export interface WebSocketConfig {
    host: string;
    port: string;
    scheme: string;
    path: string;
}

export enum UpdateSource {
    MAIN_NET_DCL = "main-net-dcl",
    TEST_NET_DCL = "test-net-dcl",
    LOCAL = "local",
}

export interface MatterSoftwareVersion {
    vid: number;
    pid: number;
    software_version: number;
    software_version_string: string;
    firmware_information?: string;
    min_applicable_software_version: number;
    max_applicable_software_version: number;
    release_notes_url?: string;
    update_source: UpdateSource;
}

/**
 * Single-use authorization for one OTA firmware upload, returned by `initiate_ota_upload` and spent
 * by a POST to `/ota-upload/<upload_id>`. `expires_in` seconds bounds when that POST may *start*.
 */
export interface OtaUploadTicket {
    upload_id: string;
    expires_in: number;
    max_size: number;
}

export interface CommissioningParameters {
    setup_pin_code: number;
    setup_manual_code: string;
    setup_qr_code: string;
    /** Long (12-bit) discriminator the device advertises while the window is open. */
    discriminator?: number;
    vendor_id?: number;
    product_id?: number;
    /** Seconds the window stays open. */
    commissioning_timeout?: number;
}

export interface CommissionableNodeData {
    instance_name?: string;
    host_name?: string;
    port?: number;
    long_discriminator?: number;
    vendor_id?: number;
    product_id?: number;
    commissioning_mode?: number;
    device_type?: number;
    device_name?: string;
    pairing_instruction?: string;
    pairing_hint?: number;
    mrp_retry_interval_idle?: number;
    mrp_retry_interval_active?: number;
    supports_tcp?: boolean;
    addresses?: string[];
    rotating_id?: string;
}

export interface MatterFabricData {
    fabric_id?: number | bigint;
    vendor_id?: number;
    fabric_index?: number;
    fabric_label?: string;
    vendor_name?: string;
}

/**
 * Error code used when ICD registration is rejected because other administrator fabrics may not
 * support LIT. OHF extension (python-matter-server codes stop at 11); the error `details` is a JSON
 * string of {@link IcdMultiAdminErrorDetails}.
 */
export const ICD_MULTI_ADMIN_ERROR_CODE = 100;

/**
 * OHF extension: the camera, the caller's offer or the request rules the stream out; `details.reason`
 * says which. @see CAMERA_INCOMPATIBLE_REASONS
 */
export const CAMERA_STREAM_INCOMPATIBLE_ERROR_CODE = 102;
/** OHF extension: the camera refused the allocation for lack of capacity. */
export const CAMERA_RESOURCE_EXHAUSTED_ERROR_CODE = 103;
/** OHF extension: the stream cannot be released because it is still in use. */
export const CAMERA_STREAM_IN_USE_ERROR_CODE = 104;
/** OHF extension: endpoint does not expose the clusters camera streaming needs. */
export const CAMERA_NOT_SUPPORTED_ERROR_CODE = 105;
/**
 * OHF extension: a camera privacy switch blocks `camera_start_stream` or `camera_snapshot`.
 * `details` are {@link CameraPrivacyModeErrorDetails}.
 */
export const CAMERA_PRIVACY_MODE_ERROR_CODE = 106;
/**
 * OHF extension: the endpoint has no Door Lock cluster, or the lock does not support the schedule type.
 * `details` are {@link LockScheduleNotSupportedErrorDetails}.
 */
export const LOCK_SCHEDULE_NOT_SUPPORTED_ERROR_CODE = 107;

/** ICD controller-side state for a node. Note: Only available with OHF Matter Server. */
export interface IcdStateData {
    supported: boolean;
    lit_supported: boolean;
    registered: boolean;
    operating_mode: "SIT" | "LIT" | null;
    awake: boolean | null;
    available: boolean | null;
    /** Epoch milliseconds of the next expected check-in, if known. */
    next_expected_checkin: number | null;
}

export type NotificationType = "success" | "info" | "warning" | "error";
export type NodePingResult = Record<string, boolean>;

/**
 * First Node ID of the Temporary Local range, which this server allocates its test nodes from.
 *
 * @see Matter Core specification § 2.5.5, Table 4 "Node Identifier Allocations"
 */
export const TEST_NODE_START = 0xffff_fffe_0000_0000n;

/**
 * Last Node ID of the Temporary Local range.
 *
 * @see Matter Core specification § 2.5.5, Table 4 "Node Identifier Allocations"
 */
export const TEST_NODE_END = TEST_NODE_START + (1n << 32n) - 1n;

/** Check if a node ID is in the test node range. Test nodes are imported diagnostic dumps, not real devices. */
export function isTestNodeId(nodeId: number | bigint): boolean {
    const bigId = typeof nodeId === "bigint" ? nodeId : BigInt(nodeId);
    return bigId >= TEST_NODE_START && bigId <= TEST_NODE_END;
}
