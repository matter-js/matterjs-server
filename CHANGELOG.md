# Changelog for the OHF Matter(.js) Server

This page shows a detailed overview of the changes between versions without the need to look into code, especially to see relevant changes while interfaces and features are still in flux.

<!--
	Placeholder for the next version (at the beginning of the line):
	## **WORK IN PROGRESS**
-->
## **WORK IN PROGRESS**

- Enhancement: (@lboue) Dashboard: The endpoint and cluster views show the vendor name, vendor id and cluster part of a manufacturer-specific cluster id, e.g. `IKEA of Sweden (0x117C) · Cluster 0xFC01`
- Enhancement: Docker: The image is based on distroless (`nodejs24-debian13`) and is about 45 % smaller, without a shell, package manager, npm or curl. It runs with `--read-only`, `--cap-drop=ALL` and `--security-opt=no-new-privileges`, which the compose file and docs now use. See "Security Hardening" in the Docker docs
- Enhancement: Docker: Release images carry an SBOM and build provenance attestation
- Adjustment: Docker: `ping` also works with `--cap-drop=ALL` if `net.ipv4.ping_group_range` includes the container's group 1000. Docker sets this for containers with their own network; with host networking it is the host's setting, which some distributions (e.g. Debian 12) leave disabled. Without the hardening flags, ping works as before. See "Pinging device fails" in the Docker docs
- Adjustment: Docker: `docker exec … sh` no longer works because the image has no shell; the health check runs with Node.js

## 1.6.2 (2026-12-17)

- Enhancement: Update matter.js to 0.18.2
    - The env var `MATTER_LOG_FORMAT` also accepts `json`: each console log message is written as one line of JSON
    - Several optimizations and fixes
- Enhancement: (@lboue) Dashboard: The User Label cluster has its own panel to add, edit and remove labels
- Enhancement: (@lboue) Dashboard: The node label of a bridged device can be edited in its Bridged Device Basic Information panel
- Enhancement: (@lboue) Dashboard: The Water Heater Mode cluster has its own panel that shows the current mode and changes it
- Enhancement: (@lboue) Dashboard: The Commodity Tariff panel shows the current and next price and the schedules of today and tomorrow also for a device that only reports its tariff calendar, and shows friendly credit, auxiliary load, peak period and power threshold of the current and next period
- Enhancement: (@fuxiaoming-lumi) The Aqara lighting custom cluster (0x115ffc0f) follows revision 10 of the Aqara manufacturer extension: brightness limits, built-in and user-defined effects, the current effect, music sync, LED grid, installation and color temperature mode attributes, the effect commands and the features are added. `AqaraLedStripCluster` is renamed to `AqaraLightingCluster`, `musicSyncEnabled` is renamed to `enableMusicSync`, and `musicSyncEffect` values now start with `Undefined` (0). The `effectData` octet string layout is `packages/custom-clusters/docs/aqara-lighting-effect-data.md`
- Enhancement: (@lboue) Dashboard: The Thermostat panel can create, edit, remove and activate schedules
- Enhancement: (@lboue) Dashboard: The Electrical Grid Conditions cluster has its own panel showing whether local generation is available, and the current and forecast carbon intensity and level of the grid and of the premises
- Enhancement: Dashboard: Every node page has an "Export node" button. It saves the node as a file that the "Import node" button on the server page loads as a test node, like a Home Assistant diagnostics download
- Enhancement: Dashboard: The node list has a search field that filters the nodes by name, node ID (decimal or hex), vendor, product or serial number while you type. The search is kept in the URL (`?q=`), so a filtered list can be bookmarked
- Enhancement: (@lboue) Adds Apple's manufacturer attributes of the Thermostat cluster, which back the Adaptive Temperature feature of Apple Home, to the custom cluster definitions
- Enhancement: A camera stream for a browser can be larger than the browser's stated decoding level allows (H.264 level 3.1, at most 1280x720): a larger `max_resolution` raises that limit, at the frame rate the level allows
- Enhancement: Dashboard: the camera resolution picker also lists the sizes the camera states for its streams
- Enhancement: When a camera refuses a video size, the server also tries the stream sizes the camera states between the halved sizes, so a 1440p request on a camera that states 1080p and 360p gets 1080p
- Enhancement: Adds the five custom clusters that Heiman published: temperature and humidity (offsets, dew point, heat index, thresholds), smoke and CO (particle type), indicator lights, sound (volume, siren, mute) and system settings (Do Not Disturb, diagnostics, child device joining)
- Enhancement: (@BryanH1128) Adds the custom clusters of the Zimi Smarter Switch and Smarter Power Point (button colors and brightness, proximity, child lock and auto-off) to the custom cluster definitions
- Adjustment: `send_webrtc_provider_command` with `ProvideOffer` or `SolicitOffer` now sends the new session's `webrtc_callback` events to the sending connection only after the command's response, like `camera_start_stream`, so the client knows the session id first
- Fix: Nodes that an older server version stored as disabled are enabled on every start. Before, the server did this only once, so a node that was missed then was never connected and stayed unavailable
- Fix: A group command with the name of a response command, such as `addGroupResponse`, is refused as an invalid argument instead of failing with an unknown error
- Fix: A camera's WebRTC offer or answer that arrives before the camera's response to the request that opens the stream is no longer refused
- Fix: When every camera encoder is held by streams the server cannot free, a camera stream start asks the camera once and then uses an existing stream or fails with no capacity, instead of sending up to 32 requests that can narrow another controller's stream
- Fix: `camera_provide_ice_candidates` with many candidates for an open camera session sends them to the camera in several messages that each fit, as it already did for a session that is still starting
- Fix: Dashboard: the camera live view now uses the connection candidates a camera sends before its answer
- Fix: A camera stream for a browser stays within the decoding level the browser states, such as H.264 level 3.1, also when the frame size is not a multiple of 16 pixels (8 for H.265), as with a 4:3 image sensor
- Fix: Dashboard: the Node Label field no longer jumps back to the stored label while you type it, and the panel stays visible (read only) while the node is offline
- Fix: `device_command` and `batched_device_commands` with a `command_name` in snake_case return the command's response instead of an empty object, and no longer write the raw response to the warning log
- Fix: The debug logs of the server and the TypeScript client mask secrets in command responses: Thread datasets, Wi-Fi passphrases, PINs, group keys and passcode verifiers
- Fix: (@lboue) Dashboard: Thermostat schedule and preset handles made of readable text, such as `eco`, are shown as text instead of hex
- Fix: The server no longer downloads the development certificates from the connectedhomeip GitHub repository at startup and in the daily update, because the bundled DCL data already contains them. This used up the GitHub API limit of 60 requests per hour that all devices on the network share. Set the env var `MATTER_DCL_FETCHGITHUBCERTIFICATES=true` to download them again, e.g. for a development certificate added after the bundled DCL data was built

## 1.6.1 (2026-11-25)

- Enhancement: Update matter.js to 0.18.1 and the bundled DCL data to 2026.11.24
    - When a device stops sending the rest of an update, the server sets up a new subscription instead of keeping incomplete device data
    - Device events that arrive before the device's data was read are no longer lost
- Adjustment: Aqara occupant location targets report `dynPnts`, `mmsPnts` and `trackingState` (dynamic points, micro-motion points and tracker diagnostics) instead of `targetZCoordinate`, `targetVelocity` and `targetSignalToNoiseRatio`, which did not match what current firmware sends. Firmware 1.1.8.2 reports a grid index, an activity value and a fall flag in these fields. The posture value `Undefined` is renamed to `Unknown`, and the new value `SuspectedFall` is added
- Adjustment: `@matter-server/ble-proxy` library: a `ProxyBleChannel` is created with `ProxyBleChannel.open()` (the constructor is private), and `markDisconnected()` is removed. Failures of the proxy connection are reported as `BleProxyClientDisconnectedError` and `BleProxyCommandTimeoutError`, and `BleProxyCommandError` is now a `BleError`
- Fix: Ensure that node data are updated when global attribute (like features) change
- Fix: The Thread network graph spreads densely meshed routers apart again instead of drawing them on top of each other
- Fix: With the BLE proxy, the Bluetooth connection to a device is now closed once commissioning ends, instead of staying open until the device or the proxy drops it
- Fix: With the BLE proxy, commissioning notices a lost Bluetooth connection right away instead of waiting for a timeout
- Fix: With the BLE proxy Python client (`matter-ble-proxy`) on Linux with BlueZ 5.62 or newer, commissioning sends Bluetooth packets as large as the connection allows instead of always 20 bytes. This needs the updated `matter-ble-proxy` package on the proxy side
- Fix: With the BLE proxy, when a device does not answer large Bluetooth packets, commissioning continues on the same connection with the smallest packet size, as it already does without the proxy
- Fix: With the BLE proxy, a commissioning attempt that is cancelled while it connects over Bluetooth now closes that Bluetooth connection, and stopping the server closes the open ones and the ones still being opened
- Fix: With the BLE proxy, a proxy command that gets no answer now fails after 60 seconds instead of waiting forever
- Fix: With the BLE proxy, a failed Bluetooth connection no longer cancels commissioning attempts over the network that run at the same time
- Fix: The example Noble BLE proxy client applies the `connect` timeout to connecting and service discovery together, and disconnects a device that connects only after the timeout

## 1.6.0 (2026-11-14)

- Important (Fix): Uploading an OTA firmware file requires `--enable-test-net-dcl`, because the OTA provider only serves local images to a node while test images are allowed. Without it, `initiate_ota_upload` fails instead of storing an image that no node can download
- Feature: The new `write_atomic_attribute` command writes attributes that a device only accepts inside an atomic write, such as the thermostat presets. The dashboard's thermostat preset editor uses it. This needs WebSocket schema 15 — see [WebSocket API schema changelog](docs/websocket-api-schema-changelog.md)
- Enhancement: Update matter.js to the latest 0.18.1 nightly
    - After a failed commissioning attempt, the device can be added again right away instead of only after a waiting time
    - Adding a device over Bluetooth fails faster when the Bluetooth connection drops, and then tries the device's other connection paths instead of giving up
    - Adding a device is refused when its Matter certification was not signed by the CSA (the Matter standards body) or when it answers with invalid security data
    - A device that changed its IP address is found again sooner
    - The server notices when the network addresses of the computer it runs on change, so devices keep finding it
    - Device updates stay reliable in more cases: a broken subscription is set up again sooner, battery-powered devices are kept up to date with the correct timing, and lost message confirmations no longer make a device drop its connection
    - The server no longer needs minutes at startup or shutdown after it ran for a long time, and no longer loses recent changes after a crash
    - Devices that describe their own structure incompletely show all their parts again
    - Logs no longer show Thread and Wi-Fi network credentials, setup passcodes or keys
    - A firmware update that failed device-side is not offered to the device again by the server for 24 hours; `update_node` starts it again right away
    - `update_node` answers right after the update is offered to the device, instead of waiting
    - mDNS statistics are logged as debug loglevel or info if MATTER_MDNS_STATISTICS=1 is set
- Enhancement: (@lboue) Dashboard: The Commodity Price cluster has its own panel showing the current price per unit, the price level and the price forecast
- Enhancement: (@lboue) Dashboard: The Zone Management cluster has its own panel listing zones and triggers, with forms to create, edit and remove user-defined zones and to set and remove triggers on Motion zones.
- Enhancement: (@lboue) Dashboard: The Camera AV Stream Management cluster has its own panel to mute the microphone and speaker and to change HDR, night vision, the status light and the soft privacy modes. It also shows the hard privacy switch and the number of allocated streams, and lists only what the camera supports
- Enhancement: (@lboue) Dashboard: The Occupancy Sensing cluster has its own panel showing whether the area is occupied, the sensor types, and the hold time with its limits
- Enhancement: (@lboue) Dashboard: The Power Source cluster has its own panel showing status, the wired or battery readings, charge state, replacement description and active faults
- Enhancement: (@lboue) Dashboard: The Ambient Context Sensing cluster has its own panel showing detection state, detected and supported context types, object counting and predicted activity
- Enhancement: (@lboue) Dashboard: The Fixed Label and User Label clusters show their labels as "Label: Value" chips. Entries that cannot be decoded are marked as errors
- Enhancement: (@fuxiaoming-lumi) The Aqara ambient sensing custom clusters follow revision 2 of the Aqara manufacturer extension: zone and target structs use the field names and types of the extension, and the missing attributes, commands, events and features are added. `AqaraRadarSensingUnionCluster` is renamed to `AqaraAmbientSensingUnionCluster`
- Enhancement: Dashboard: The "Share device" dialog has a button to copy the setup code, also when the dashboard is opened over plain HTTP
- Enhancement: Dashboard: Pressing Enter in the share/pairing code, Thread dataset, node label, fabric label and ACL node id fields submits them, the same as clicking the button next to them
- Enhancement: With the test-net DCL option enabled, a device that does not report the vendor or product id its Certification Declaration is checked against is commissioned and a notice is logged. Without the option, the refusal names the failed checks and points to the option when it would accept the device
- Enhancement: The Docker image is about 250 MB smaller. Installing `matter-server` from npm no longer installs the packages the dashboard only needs to build its web bundle
- Enhancement: (@luukvisser) The Docker image carries the standard OCI labels (version, source commit, source repository, license and more), so update checkers and `docker image inspect` can see which release an image is
- Adjustment: `write_attribute` to a specific endpoint without `timed_request_timeout_ms` sends a value outside the attribute's constraints (range, length, allowed values, list size) to the device, which decides, and reports the device's status, as timed and wildcard writes already did. Before, the server refused such a value before sending it
- Fix: `update_node` fails with `UpdateError` when the device cannot take the update, for example because it already runs this or a newer version, instead of with an unknown error
- Fix: After a firmware update fails, checking the node for updates asks the update provider again instead of returning the update found before
- Fix: Event timestamps use the device time that matter.js resolves from each report, in node events and in read results, also for events the server could not resolve before
- Fix: A device that fails an attestation check the test-net DCL option does not cover is refused with the names of the failed checks, instead of only the hint to enable that option, which would not have helped
- Fix: `write_attribute` refuses an entry of another fabric in a fabric-scoped list such as the ACL or Binding before anything is sent, with CONSTRAINT_ERROR, or `InvalidArguments` for a wildcard endpoint or a group. Before, a timed, wildcard or group write stored such an entry on the node as an entry of the server's fabric. A FabricIndex of 0 or null, the default of the CHIP Python cluster classes, counts as the server's fabric
- Fix: The server pings the clients of its WebSocket API every 30 seconds, so proxies and remote access relays no longer close idle connections; a client that stops answering is disconnected
- Fix: The dashboard reconnects once on its own when the connection drops, and shows the "Connection lost" page only when that attempt fails
- Fix: Dashboard: The Device Energy Management, Commodity Tariff and Meter Identification panels no longer show for a cluster whose attributes the device removed
- Fix: Dashboard: The "Copy URL with dev enabled" button in the Settings dialog works when the dashboard is opened over plain HTTP, and shows whether the copy worked
- Fix: ws-client: `connect()` and `startListening()` fail when the server closes the connection before it is ready, instead of never returning
- Fix: Setting the fabric label to the value it already has, as Home Assistant does on every restart, no longer sends the label to every node again
- Fix: Yeelight: an `updateTopology` request with a module type above 3 is refused before it is sent, so the lamp no longer fails every later read of `cubeTopology`
- Fix: Dashboard: In the WiFi network graph, a selected device or access point shows its selected icon right away and loses it on deselect; its connections stay highlighted when device data updates, and keep their signal colors after deselect
- Fix: Dashboard: When the selected node is removed from the Thread or WiFi network graph, the selection and the details panel are cleared, instead of the graph staying dimmed with the panel open
- Fix: Dashboard: the Thread and WiFi network graphs no longer keep rotating after they settle or after a node is clicked
- Fix: A fabric label with accented or non-Latin characters is cut to the 32 bytes a device accepts, also one stored by an earlier version
- Fix: Dashboard: Node labels, fabric labels and camera preset names are checked against 32 bytes instead of 32 characters

## 1.5.5 (2026-10-24)

- Fix: (@lanthaler) Renamed custom cluster `AqaraLedStripT2Cluster` to `AqaraLedStripCluster` as other Aqara LED devices expose the same cluster as well.
- Fix: Nodes whose stored discovery TTL was damaged by an older server version load again, and no longer make the nodes stored after them unavailable at startup

## 1.5.4 (2026-10-23)

- Enhancement: Further optimize the node initialization at startup
- Enhancement: The TypeScript ws-client accepts an options object with a `logger` (for example a matter.js `Logger`) in place of the WebSocket factory; passing the factory alone still works and the default still writes to `console`. With a logger that hides debug output, logging no longer slows down message handling. Each incoming event is logged once instead of twice

## 1.5.3 (2026-10-23)

- Enhancement: (@Max-src) Adds the vendor clusters of the Yeelight Cube Lite (LAN control, microphone music modes, display direction, effects, drawings, the button playlist and GIF upload) to the custom cluster definitions
- Enhancement: (@lboue) Dashboard Thermostat Presets panel allows creating, editing, and removing presets, and setting the active preset
- Enhancement: Attribute values are converted for clients much faster, which shortens the node initialization at startup
- Fix: `node_added`, `node_removed`, `endpoint_added` and `endpoint_removed` are no longer dropped when a client reads too slowly; a client too far behind on them is disconnected and gets the current state when it reconnects
- Fix: Python client: an event subscriber that raises an error no longer ends the connection; the error is logged and the other subscribers still receive the event

## 1.5.2 (2026-10-21)

- Fix: Events with a delta timestamp are processed with the calculated device time again instead of the time the server received them

## 1.5.1 (2026-10-21)

- Enhancement: (@lanthaler) Adds the vendor clusters for the Aqara Led Strip T2 to configure the music sync feature to the custom cluster definitions
- Fix: (@jankowskir) The Python client's node diagnostics no longer show the Thread Extended PAN ID as a garbled network name. Thread devices report the name from their Thread diagnostics, or no name. Ethernet devices no longer report their interface name (for example `eth0`) as network name
- Fix: Fabric label changes are sent to the nodes in the background and a few at a time, instead of to all nodes at once while the client waits
- Fix: Migration from the Python Matter Server keeps the Python controller fabric, so the migrated nodes are available. If the storage directory already holds a different controller CA or fabric, the server logs a warning and does not migrate the Python data. Restore the backup from before the migration and start again

## 1.5.0 (2026-10-20)

- Feature: Introduces Websocket Schema version 14 (backward compatible), detectable with `server_info.schema_version >= 14`. Details are in [docs/websockets_api.md](docs/websockets_api.md#camera-streaming-schema-14) and [docs/websocket-api-schema-changelog.md](docs/websocket-api-schema-changelog.md)
    - Adds a camera API that handles stream management and WebRTC sessions for the client, see[docs/CAMERA_LIMITATIONS.md](docs/CAMERA_LIMITATIONS.md) for information on defaults and known camera quirks. The Matter commands through `send_webrtc_provider_command` and `device_command` stay available
    - `camera_start_stream` asks the camera to play the client's audio only with `talkback: true`; otherwise the server makes the offer's audio sections not send
    - Adds error codes 102 to 106 for camera failures in the server and both clients
    - The TypeScript client's `ServerCommandError` carries typed error details (`details`, `hasDetails(code)`); the Python client has typed camera methods, results, events and errors
    - The dashboard's camera view uses the new camera API
        - Talks back to cameras that support two-way audio (needs HTTPS or localhost for the microphone)
- Enhancement: `nodes_changed` events carry a detail naming the node they concern (`reason`, `nodeId`, and `attributeKey` for attribute updates). A listener interested in one node can skip events for other nodes. Listeners that take no argument are unaffected. `addEventListener` only accepts the known event names, so TypeScript code that passes a `string` must narrow it first
- Enhancement: Update matter.js to 0.18.0
    - Adds support for Matter 1.6.1 (including Python client)
- Enhancement: Finishes the migration to the new matter.js controller API
- Enhancement: `send_webrtc_provider_command` also relays `ProvideAnswer` and `ProvideIceCandidates`
- Enhancement: (@RaHehl) `open_commissioning_window` also returns `discriminator`, `vendor_id`, `product_id` and `commissioning_timeout` (seconds) as reported by matter.js, so clients can hand the data to another ecosystem without decoding the QR code.
- Enhancement: Adds CLI flag `--revocation-sets-dir` (env `REVOCATION_SETS_DIR`): the server installs the device attestation revocation sets from that directory at every start, and refuses devices whose certificates they list. See [README](README.md#installing-device-attestation-revocation-sets)
- Enhancement: Adds CLI flag `--certificates-dir` (env `CERTIFICATES_DIR`): the server imports PAA certificates from `*.paa.der` and `*.paa.pem` files in that directory at start, so devices with a vendor's own PAA can be commissioned. See [README](README.md#importing-custom-paa-certificates)
- Enhancement: Adds CLI flag `--dcl-offline` (env `DCL_OFFLINE`): the server never contacts the DCL, uses the bundled DCL data and stored certificates, and skips the DCL revocation lookups. Revocation sets from `--revocation-sets-dir` still apply
- Enhancement: Adds CLI flag `--disable-auto-subscription` (env `DISABLE_AUTO_SUBSCRIPTION`): the server does not subscribe to nodes and runs no background jobs on its own. Only for special use cases. See [docs/cli.md](docs/cli.md#disabled-auto-subscription)
- Enhancement: Adds the WebSocket commands `read`, `subscribe`, `unsubscribe`, `enable_auto_subscription` and `disable_auto_subscription` for generic Matter reads and subscriptions in the `--disable-auto-subscription` mode. See [docs/websockets_api.md](docs/websockets_api.md#subscriptions-and-generic-read)
- Enhancement: Adds the WebSocket command `parse_onboarding_payload` to decode a QR code or manual pairing code without contacting a device
- Enhancement: When device attestation refuses a device, the commissioning error also names the failed checks, e.g. `Device attestation refused: CertificateRevoked: Device Attestation Certificate has been revoked`
- Enhancement: `commission_with_code` and `commission_on_network` take an optional `discovery_timeout_s`
- Enhancement: Error responses carry the device's Matter status (`status`, `cluster_status`), commissioning errors a `reason`, and `write_attribute` results the cluster-specific status
- Enhancement: Adds the WebSocket command `batched_device_commands` to send several commands to one node in a single InvokeRequest
- Enhancement: Adds the CHIP UnitTesting test cluster (0xFFF1FC05) as custom cluster that the controller certification suite uses
- Enhancement: `write_attribute` takes a wildcard endpoint to write all endpoints of a node in one request, and `timed_request_timeout_ms` for a timed write
- Enhancement: The ws-client has `commissionOnNetwork`, and `deviceCommand` takes an options object with `timedRequestTimeoutMs` and `interactionTimeoutMs` (a number still sets the client timeout)
- Enhancement: On Windows and macOS, `--bluetooth-adapter` can be given without an HCI ID, or `BLUETOOTH_ADAPTER=true` set, to enable BLE
- Enhancement: `--port 0` binds a free port, shown in the startup log line `Webserver listening on …`
- Enhancement: Dashboard network view uses the Thread 1.4 role names: a Thread Router is shown as "Mesh Extender" and a REED as "Standby Mesh Extender". External (non-fabric) neighbors, whose role is only inferred from rx-on-when-idle, are now labeled "Always-on device" instead of a routing role. Wire values and the `ThreadRoutingRole` enum keep the Matter spec names
- Enhancement: (@cyberb) `--listen-address` (env `LISTEN_ADDRESS`) accepts an absolute unix socket path, so the WebSocket API and dashboard can be served on a local socket, alone or next to TCP addresses; a socket file left behind by an unclean shutdown is replaced on the next start, and the Docker health check queries the socket
- Enhancement: (@cyberb) The Python client connects over a unix socket when given a `unix://<path>` server URL, including OTA image uploads
- Enhancement: `LISTEN_ADDRESS` accepts a comma-separated list of addresses or interface names, like the repeatable `--listen-address` option
- Enhancement: Adds CLI flag `--thread-rest-probe-port` (env `THREAD_REST_PROBE_PORT`) to configure the OTBR REST API port probed on discovered Thread Border Routers (default 8081), and raises the per-request REST probe timeout from 1500 ms to 3000 ms for Border Routers with a slow `/diagnostics` endpoint (a Border Router that accepts the connection and then stalls now delays the first diagnostics batch by up to 9 seconds instead of 4.5)
- Enhancement: Adds CLI flag `--custom-cluster-poll-interval` (env `CUSTOM_CLUSTER_POLL_INTERVAL`) to configure the polling interval for custom cluster attributes without subscription support (legacy Eve Energy devices); defaults to the previous 60 seconds and accepts 60 to 86400 seconds
- Enhancement: (@lboue) Dashboard Endpoints list and endpoint's Clusters panel show each endpoint's resolved label and Descriptor semantic tags (TagList) to simplify identification
- Enhancement: (@lboue) Added a command panel for the OperationalState, RvcOperationalState and OvenCavityOperationalState clusters to the Dashboard
- Enhancement: (@lboue) Added a command panel for the ServiceArea cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the WaterHeaterManagement cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the DoorLock cluster to the Dashboard
- Enhancement: (@lboue) Added Presets and Thermostat Suggestions panels for Thermostat cluster to Dashboard
- Enhancement: (@lboue) Added a Forecast panel for the DeviceEnergyManagement cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the DeviceEnergyManagementMode cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the MediaPlayback cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the ClosureDimension cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the DoorLock cluster to the Dashboard
- Enhancement: (@lboue) Added a command panel for the EnergyEvse cluster to the Dashboard
- Enhancement: Adds the IKEA thermostat ValveCalibration vendor cluster (0x117cfc01) to the custom cluster and a Dashboard panel
- Enhancement: (@lboue) Allows creating temporary/expiring PIN users (UserType=ExpiringUser) and configuring the lock's ExpiringUserTimeout to the Dashboard DoorLock cluster panel
- Enhancement: (@RAR) Adds the vendor clusters of the Aqara Spatial Multi-Sensor FP400 (AmbientSensingConfiguration 0x115ffc0a with detection zones, RadarSensingUnion 0x115ffc0b, OccupantLocation 0x115ffc0c with the target position event) to the custom cluster definitions
- Enhancement: (@Leo2442926161) Adds the `indicatorEnable` attribute to the Heiman custom cluster to switch the device LED indicator on or off
- Enhancement: (@Leo2442926161) Adds the `sirenActivate` command to the Heiman custom cluster to sound or stop the device siren with a siren type, volume and duration
- Enhancement: Adds the WAGO Home Blind Control `WagoBlindType` (roller shutter or venetian blind) and `WagoManualMode` attributes to the Window Covering cluster
- Enhancement: Node data carries `endpoint_parents`, the direct parent of each endpoint as matter.js resolves it. The Python client and the Dashboard use it instead of deriving the parents from the Descriptor PartsLists, and keep deriving them for servers that do not send it
- Enhancement: The env var `MATTER_LOG_FORMAT` (`ansi` or `plain`) sets the console log format. The Docker image defaults to `ansi`; otherwise colors are used only when the output is a terminal
- Adjustment: Commands that target a node refuse a `node_id` that can never name one (CAT, PAKE, Unspecified, reserved ranges) with error 8 instead of `NODE_NOT_EXISTS`, and only the Temporary Local range is routed to imported test nodes
- Adjustment: Every command treats a missing or `null` `args` as no arguments and refuses a non-object with error 8
- Adjustment: `send_webrtc_provider_command` checks `node_id`, `endpoint_id` and every payload field against the cluster definition and refuses a bad one with error 8 instead of failing later or silently dropping data. It accepts the documented `ice_servers` shape and the key spellings `webrtc_callback` uses, and no longer drops streams before the camera's first report
- Adjustment: A node's availability follows its connection state. The former 3-minute grace period after a connection loss is gone, so an unreachable node is reported as soon as matter.js gives up on reaching it rather than after a fixed timer on top
- Adjustment: Dashboard network view uses the Thread 1.4 role names
- Adjustment: `device_command` refuses an invalid `timed_request_timeout_ms` or `interaction_timeout_ms` with error 8
- Adjustment: Structured values of clusters, attributes and events the server does not know are sent keyed by their TLV tags instead of as `null`
- Adjustment: `write_attribute`, `set_acl_entry` and `set_node_binding` always send the write to the node and report the node's answer, also when the value equals the current one
- Fix: The Dashboard shows the data type of custom cluster attributes and of attributes of derived clusters (Mode clusters, Bridged Device Basic Information) instead of `unknown`
- Fix: `webrtc_callback` events the camera sends while `send_webrtc_provider_command` is still running are no longer lost
- Fix: A re-offer (`ProvideOffer` naming an existing session) through `send_webrtc_provider_command` no longer ends the session it renegotiates
- Fix: At start, the server ends the WebRTC sessions a camera still holds for it from an earlier run, so they no longer keep the camera's streams busy. This also ends sessions opened with `device_command` `ProvideOffer` or `SolicitOffer` that the camera lists when the server checks for leftover sessions; open sessions with `send_webrtc_provider_command` instead
- Fix: A new WebRTC session with `turns:` or `stuns:` ICE servers through `send_webrtc_provider_command` no longer fails on a camera that has no time set, for example after a reboot: when the camera refuses the offer, the server sets the camera's time and sends the offer once more
- Fix: The camera's answer to an offer sent with `send_webrtc_provider_command` uses only the directions that offer allows, so the browser accepts it also when the camera answers `sendrecv` to a receive-only offer
- Fix: `device_command` with `EndSession` updates the server's session records for that camera only, and a WebRTC callback with an invalid endpoint id no longer blocks the event for other listeners
- Fix: A command sent before the controller finished starting fails with the SDK stack error code instead of a generic error
- Fix: The server's debug log masks Wi-Fi passphrases, Thread datasets, setup codes, credential material in `device_command` requests, TURN credentials and SDP ICE credentials, and no longer logs the `open_commissioning_window` response. `device_command` responses are still logged in full. The TypeScript client logs very long strings as their length
- Fix: The client delivers `webrtc_callback` and the camera events to subscribers registered with `node_filter`, as Home Assistant does
- Fix: A wrong pairing code is reported as such instead of as a generic commissioning failure, so a client can ask for the code again. A pairing code that cannot be decoded fails with `InvalidArguments`
- Fix: Commissioning with a pairing code that names a vendor and product skips a device whose advertisement names another vendor or product
- Fix: A device that has only its root endpoint is commissioned and reported with its data
- Fix: `commission_on_network` respects `filter_type` 3 (vendor) and 4 (device type)
- Fix: `discover_commissionable_nodes` returns every discovered device, not only the last one
- Fix: `device_command` respects `interaction_timeout_ms`, and refuses a command the cluster does not have or fields that cannot be encoded with error 8
- Fix: Identical commands sent in parallel by different clients each reach the device
- Fix: `read_attribute` and `write_attribute` refuse a path with an id that is invalid for its kind (for example cluster 32768) with `InvalidArguments`
- Fix: Dashboard shows manufacturer-specific enum values (vendor mode tags, operational and error states, closure errors) as "Manufacturer 0x…"
- Fix: (@RAR) List values of decorator-defined custom clusters are converted in both directions, so bytes inside a list (Aqara `SetZones`) reach the device as bytes instead of strings. The same fix sends `SupportedModes` of the derived Mode clusters (RVC Run/Clean, Dishwasher, Laundry Washer, Oven, Microwave Oven, Refrigerator, Device Energy Management, EVSE and Water Heater Mode) keyed by tag like every other attribute value, instead of keyed by field name
- Fix: (@RAR) The client generator resolves struct, signed integer, list and response types of decorator-defined custom clusters; the `int32` attributes `DraftElectricalMeasurementCluster.activePower` and `ThirdRealityMeteringCluster.instantaneousDemand` are now generated as signed
- Fix: WebSocket clients that read slowly are no longer disconnected when the server queues messages for them; the queued messages are now delivered
- Fix: Large negative 64-bit values keep their precision in WebSocket messages, and a text value starting with `__BIGINT__` is no longer turned into a number or rejected; the server and the ws-client share one bigint-aware JSON implementation
- Fix: Verified endpoint and cluster existence for `device_command` and `write_attribute` and return proper errors
- Fix: The server exits with code 1 when it fails to start (for example when the WebSocket port is in use), so systemd or Docker can restart it; before, it logged the error and kept running without a listener
- Fix: Door Lock PIN fields (`credentialData`, `pinCode`) are redacted from the debug logs
- Fix: BLE proxy connections are pinged every 15 seconds and terminated after 45 to 60 seconds of silence, so a proxy client that loses power is detected instead of staying registered indefinitely
- Fix: Commissioning over BLE proxies no longer tries a device that only a disconnected proxy client had seen. The device is offered again as soon as a connected proxy client sees it
- Fix: The node snapshot that carries a new endpoint is sent before the `endpoint_added` event, so a client that looks the new endpoint up in its node model finds it; an endpoint removed again before that snapshot is built is not announced
- Fix: A removed endpoint leaves the attribute cache when its removal is announced, and `get_node` waits for a cache rebuild that is already running, so a read after a structure change returns the current structure
- Fix: An endpoint removed while the server rebuilds its node data no longer comes back in the rebuilt node data
- Fix: An attribute a device removes (for example in a firmware update) is dropped from the node data. Clients get an `attribute_updated` event with a `null` value and a `node_updated` event without the attribute
- Fix: An attribute the device no longer has when the server rebuilds the node data (after a restart, a reconnect or a structure change) is also sent as `attribute_updated` with a `null` value, so clients that merge `node_updated` into their data no longer keep the old value
- Fix: A node that gains or loses custom cluster attributes or Thread diagnostics without reconnecting, for example when a bridge adds a device, is polled for the new set after the structure change, not only after the next reconnect
- Fix: A node is reported as a bridge when any endpoint carries the Aggregator device type, not only endpoint 1
- Fix: Python client resolves each endpoint to its closest parent endpoint, available as `MatterNode.get_closest_compose_parent()`; `get_compose_parent()` keeps returning the composed device an endpoint belongs to, now at any depth and independent of the endpoint order. A Bridged Node below a nested Aggregator is reachable through the new `MatterNode.get_bridge_parent()` and `get_bridge_child_ids()`. Children of an Aggregator that do not carry the Bridged Node device type are not treated as bridged devices
- Fix: Python client keeps an endpoint, its device types and its parent until `endpoint_removed` arrives, also when a node snapshot no longer reports them, so a subscriber handling the removal still resolves the endpoint to its device. Removing a device also removes its parts. Before, Home Assistant could fail with `KeyError` or remove the bridge's own device when the parts of a bridged device were removed
- Fix: Python client does not signal `endpoint_added` for an endpoint its node model does not contain yet, so a subscriber that looks the endpoint up does not fail
- Fix: Dashboard resolves the endpoint tree by the same closest-parent rule as the Python client
- Fix: Python client logs once when a Bridged Node reports no `BridgedDeviceBasicInformation`, and `MatterEndpoint.device_info` is now typed as optional, which it already was at runtime. `MatterNode.get_cluster()` returns `None` for an unknown endpoint instead of raising `KeyError`
- Fix: (@colin-kiegel) Python client ignores a command result whose future is already done, so a result arriving after a disconnect no longer kills the read loop with `InvalidStateError`
- Fix: Python client removes the pending command future when the send itself fails or is cancelled, so the entry no longer leaks and a late result can no longer settle a future nobody awaits
- Fix: Dashboard Thread graph no longer hides an external Thread device whose neighbor-table evidence comes from a single Matter node when a complete Thread diagnostics snapshot for the same network also reports that extended address; such a device now follows the "hide offline nodes" toggle like any other node. A native (non-Matter) Thread router seen by exactly one commissioned device stayed invisible before, while dashboard search still found it
- Fix: `get_thread_diagnostics` without an `ext_pan_id` no longer returns a diagnostics batch that is past the server cache TTL, so a client cannot act on Thread evidence the server would refuse to serve for a single network. This covers the snapshots of a query that was still running when it was taken (`in_progress`, `meshcop_no_responses_yet`, `rest_no_responses_yet`), whose account of that query is long out of date. A batch that reports a query ending without data — `timeout`, `dtls_failed`, `border_router_unreachable` and the other terminal reasons — is still returned at any age, because the panel that explains the failure shows nothing without it
- Fix: Thread diagnostics batches state how long they stay current (`expiresInMs`, a duration from delivery so client and server clocks need not agree), and the Dashboard refetches a network once its batch reaches that point, falling back to dropping the batch when the refetch fails. A graph left open longer than the server cache TTL could otherwise keep drawing an external Thread device vouched for by diagnostics the server had already stopped serving
- Fix: Dashboard applies only the Thread diagnostics batch an update carries, instead of replaying every batch the client has accumulated. Replaying reinstated batches the server had stopped serving, so an update for one Thread network could bring back expired data for another
- Fix: The Noble BLE proxy reference client implements `write_and_subscribe`, so commissioning over `--ble-proxy` no longer fails at the BTP handshake with `Unknown command: write_and_subscribe`
- Fix: The Noble BLE proxy reference client honours `start_scan`'s `service_uuids` and `allow_duplicates`, reconciles its scan state through a single serialized path so overlapping scan commands can no longer leave one unanswered or start a scan the server already ended, bounds each scan call so a wedged adapter cannot stall later commands, and drops malformed frames instead of terminating the process
- Fix: The Noble BLE proxy reference client counts connect scan pauses, so a connect that finishes while another is still interviewing no longer resumes scanning and reinstates the macOS characteristic-discovery hang
- Fix: A BLE proxy client that answers `already_scanning` stays tracked as scanning, so its later `scan_stopped` still reaches the Matter stack
- Fix: The Python BLE proxy client tracks subscriptions and the last written characteristic without requiring a prior `discover_services`, and re-arms a running scan when `start_scan` changes its parameters
- Fix: Ensure a fabric label set with `set_default_fabric_label` is respected also for servers without any commissioned device
- Fix: `npx matter-server` starts the server; the npm package now provides the `matter-server` command

## 1.4.0 (2026-08-07)

- Enhancement: Introduces Websocket Schema version 13 (backward compatible)
    - (@MindFreeze) Adds Websocket command `get_network_topology` and event `network_topology_updated` to expose the Thread and WiFi network details for external visualization
    - (@lboue) Adds Websocket command `initiate_ota_upload` plus HTTP endpoint `POST /ota-upload/<upload_id>` and error code 101 (`OtaUploadError`) to store a local `.ota` firmware image in the server's OTA image store; new CLI flags `--ota-upload-max-in-flight` and `--ota-upload-max-size-mb`
- Enhancement: (@lboue) Dashboard supports uploading a local `.ota` firmware file from a node's detail page
- Enhancement: (@lboue) Python client gained `upload_ota_file()` for the new upload endpoint
- Enhancement: Adds support for manufacturer-specific attributes on standard clusters and defines the WAGO Home Blind Control travel time attributes for the Window Covering cluster
- Enhancement: (@lboue) Dashboard endpoint view shows "Client Clusters" of an endpoint and their binding status when also a Binding cluster is available
- Enhancement: (@lboue) Added a Schedule Configuration panel (Thermostat cluster MSCH feature) to Dashboard visualizing schedules
- Enhancement: (@lboue) Added read-only panels for the CommodityTariff and MeterIdentification clusters to Dashboard
- Enhancement: Dashboard dev mode adds a second read button per attribute that reads across all fabrics and shows the result without caching it
- Fix: Dashboard endpoint view refreshes its cluster list when a cluster appears or disappears on the node, or the viewed endpoint changes
- Fix: Dashboard attribute reads are fabric-filtered like the subscription; only a read that needs to see other fabrics' data is non-fabric-filtered, and its result is not cached
- Fix: Improves Dashboard ACL and binding handling of edit error cases
- Fix: Dashboard writes (node label, ACL, bindings, Chime, dev-mode attribute write) report a device-side rejection instead of appearing to succeed
- Fix: Improves ICD UI handling when deactivating the LIT mode
- Fix: `WRITE_ATTRIBUTE` now also accepts struct members keyed by wire field name, not only by TLV tag
- Fix: (@lboue) Python client `write_attribute()` now serializes struct/list-of-struct values keyed by TLV tag instead of field name as the server's `WRITE_ATTRIBUTE` handler expects
- Fix: Python client cluster definitions and Dashboard cluster descriptions no longer contain the global `EventList` attribute (0xFFFA), which was provisional and deprecated in the meantime
- Fix: Update matter.js to 0.17.9
    - BLE improvements and fixes
    - OTA/BDX improvements and fixes
    - State value access issue fixed

## 1.3.3 (2026-07-28)

- Enhancement: (pkese) Dashboard network graphs space nodes by signal quality (Thread LQI, Wi-Fi RSSI) instead of using one fixed edge length
- Fix: Update BLE library

## 1.3.2 (2026-07-28)

- Feature: (@lboue) Dashboard cluster view shows a "Semantic Tags (TagList)" panel on the Descriptor cluster
- Enhancement: Thread nodes' neighbor and route tables are re-read a few minutes after startup and every 24h afterward; disabled together with the rest of the Thread diagnostics via `--disable-thread-diagnostics`
- Enhancement: Optimized the Dashboard "Update Connection Data" dialog for sleepy ICD LIT devices
- Enhancement: Optimized periodic node work (time synchronization, energy polling, Thread topology refresh) for sleepy ICD LIT devices
- Fix: Fixes and enhances the DST determination, and sends a second TimeZone entry when the host zone has an upcoming permanent offset change, plus a closing DST entry when the device has room for one
- Fix: A node reporting that it has no usable time is now resynced right away instead of being held off for up to a day, while reconnect-driven syncs keep their longer spacing
- Fix: Command responses and events now expose acronym field names in the Python Matter Server casing (e.g. `videoStreamID`, `groupID`, `PAKEPasscodeVerifier`), matching the generated Python client and Home Assistant; the previous lowercased-acronym keys are still emitted alongside for compatibility
- Fix: Update matter.js to 0.17.7
    - Fixes and Optimizations

## 1.3.1 (2026-07-23)

- Feature: (@lboue) Dashboard cluster view shows an "Active Features" panel listing the cluster's supported features by name, decoded from the FeatureMap attribute
- Fix: (@lboue) Dashboard now considers the audio/video features a Camera/Audio device advertises
- Fix: Update matter.js to the latest 0.17.7 alpha
    - Enhance workarounds in commissioning for devices that drop the BLE connection too early

## 1.3.0 (2026-07-22)

- Feature: (lboue) Dashboard adds a command panel for the ClosureControl cluster (Stop, Calibrate, MoveTo with position/latch/speed)
- Enhancement: (@lboue) Dashboard node view shows the endpoint list as an indented parent/child tree
- Fix: (@lboue) Detect camera Live View/Snapshot capabilities from the endpoint's clusters instead of hard-coding them by device type, so composed devices (e.g. Floodlight Camera) show the button only on the endpoint that actually supports streaming
- Fix: (@lboue) Dashboard now re-negotiates the snapshot stream when the selected resolution, codec, frame rate, or watermark/OSD settings change, captures at the selected resolution even when reusing an existing stream, and serializes concurrent capture requests
- Fix: Update matter.js to the latest 0.17.7 alpha
    - Optimizations and fixes

## 1.2.8 (2026-07-20)

- Fix: WebRTC camera live view — `ProvideOffer` again selects the stream fields by the provider's cluster revision
- Fix: Ensures that updating Thread data from nodes in Thread visualization also updates the chart
- Fix: (@lboue) Dashboard no longer offers live-view streaming controls for the Snapshot Camera device type, which doesn't support WebRTC — only Snapshot capture is offered
- Fix: Update matter.js to the latest 0.17.7 alpha
    - Optimizes Fallback address handling on connections
    - Ensures correct failsafe timer handling for long sleepy devices

## 1.2.7 (2026-07-16)

- Fix: WebRTC camera live view — Use `ProvideOffer` format that all cluster versions support, skip rev2 for now
- Fix: Debounce the full `node_updated` refresh into a single delayed event per node after basic-information changes
- Enhancement: Update matter.js to the latest 0.17.7 alpha
    - Optimizes Cluster data initialization when the node structure changes

## 1.2.6 (2026-07-15)

- Fix: Dashboard now shows the camera Live View/Snapshot button for the Floodlight Camera and Snapshot Camera device types, not just Camera and Video Doorbell
- Fix: Dashboard `ProvideOffer` requests now include `videoStreams`/`audioStreams` alongside deprecated singular stream IDs for WebRTC provider compatibility across cluster revisions
- Enhancement: Update matter.js to the latest 0.17.6 alpha
    - Optimizes OTA software updates
    - Prevents blocking on stop when a BLE discovery is still in progress

## 1.2.5 (2026-07-13)

- Enhancement: Update matter.js to 0.17.5
- Enhancement: Add a QR code when using the dashboard to share a device
- Enhancement: Clarify Thread node role and unknown/external device descriptions in the network visualization (e.g. what a REED is, why a device shows as unknown/external) and link the OpenThread role primer

## 1.2.4 (2026-07-12)

- Enhancement: Update Docker base images to Debian trixie with the current Node 24 version
- Fix: Some more camera fixes in the dashboard
- Fix: Dashboard resets scroll position on navigation and focuses cluster command panels (ICD, ACL, Binding)
- Fix: Update matter.js to the latest 0.17.5 nightly
    - Tolerate non-compliant peers omitting mandatory Descriptor lists

## 1.2.3 (2026-07-11)

- Enhancement: Thread diagnostics fetch a Border Router's dataset via REST when no credentials are stored, enabling the faster MeshCoP (CoAP) transport instead of the slower REST collection
- Fix: Update WebRTC and Camera-related logic to respect available Pixelrate and Encoders of the camera device
- Fix: Optimize startup behavior

## 1.2.2 (2026-07-10)

- Fix: Ensure that WebSocket backpressure keeps the send-window full instead of draining one frame at a time, avoiding initial-sync stalls behind a high-latency proxy (e.g. Home Assistant ingress) that could drop the dashboard connection
- Fix: Optimize TBR address and data handling
- Fix: Update WebRTC and Camera-related logic and respect separate Audio/Video streams in Dashboard
- Fix: Update matter.js to the latest 0.17.5 nightly
    - Limit OTA/BDX block size to UDP max payload size

## 1.2.1 (2026-07-09)

- Fix: Optimize WebSocket backpressure calculation so a single large payload no longer trips congestion mode on a healthy client

## 1.2.0 (2026-07-09)

- Feature: Enhanced Thread Network diagnostics — collect and visualize per-Thread-network diagnostics also from Border Routers over MeshCoP (CoAP/DTLS) or the OTBR REST API (auto-selected, cached)
- Feature: Adds WiFi and Thread credential management and allows to store multiple entries. Commissioning can pick which stored network to use
- Feature: Adds ICD (Intermittently Connected Device) management including a "Power & Sleep (ICD)" dashboard panel. Requires devices with Matter 1.4+ for LIT management.
- Feature: Allows defining the default fabric label to use as CLI/ENV-option which then blocks changing via the WebSocket API
- Feature: Adds automatic time synchronization for devices that support it, pushing host time (UTC and time zone / DST). Enable it with the `--enable-time-sync` CLI option (env `ENABLE_TIME_SYNC`) when the host has a reliable, synced time source. Runs first 30-60 minutes after start, then every 24h.
- Enhancement: When one WebSocket connection defines a fabric label then other connections are blocked from changing that as long as the defining connection is still active
- Enhancement: Introduced WS schema 12 which supports the above features — see [WebSocket API schema changelog](docs/websocket-api-schema-changelog.md).
- Enhancement: New `--disable-thread-diagnostics` CLI flag (env `DISABLE_THREAD_DIAGNOSTICS`) turns off the entire Thread Border Router subsystem (discovery, probing, diagnostics) for plain Matter-controller deployments. Matter-over-Thread commissioning is unaffected
- Enhancement: WebSocket sends now apply per-connection backpressure — a slow or stalled client coalesces attribute/node updates and drops stale events instead of buffering without limit, preventing unbounded memory growth (OOM) under high event volume
- Enhancement: Update matter.js to the latest 0.17.5 nightly
    - Adds support for Matter 1.6.0
    - Adds support for ICD (SIT and LIT) devices
    - Fixes an invoke-issue where parallel multi-endpoint invokes were working but errors returned on WebSocket
    - Optimizes subscription reporting intervals
    - Ensures changed node structures are sent via WebSocket directly after re-subscribe and not delayed
- Adjustment: `webrtc_callback` events are now delivered only to the connection that issued the `send_webrtc_provider_command` for that camera session, instead of being broadcast to every connected client
- Fix: Ensures that the Python-Client does not crash anymore on unknown events from newer Server versions

## 1.1.7 (2026-07-01)

- Speed up attribute data conversion for migration and websocket communication
- Enhancement: Update matter.js to 0.17.4

## 1.1.6 (2026-06-30)

- Ensure that rebuilding of node structures after updates does not block the event loop for big bridges
- Skip rebuilding node structures when the device just resubscribed

## 1.1.5 (2026-06-30)

- Speed up Bitmap Conversion for WebSocket messaging and data migration
- Enhancement: Update matter.js to the latest 0.17.4-alpha
    - Speed up DataReport decoding even more

## 1.1.4 (2026-06-29)

- Enhancement: Update matter.js to the latest 0.17.4-alpha
    - Speed up subscription DataReport handling

## 1.1.3 (2026-06-28)

- Enhancement: Update matter.js to the latest 0.17.4-alpha
    - Added more optimizations for data of non-compliant devices (keep non-declared clusters, accept int/uint mismatches in reported data)
    - Optimize MDNS scanner to drop irrelevant messages before decoding (optimizes CPU usage in MDNS-spammy networks)

## 1.1.2 (2026-06-25)

- Fix: Respect matter.js DCL config also for Certificate and Vendor service initialization
- Enhancement: Update matter.js to the latest 0.17.4-alpha
    - Improves data migration for non-compliant device data (e.g. Tasmota 14.x empty attribute lists)
    - Allows attribute writes with invalid enum or bitmap values and lets the device decide, but logs a warning
    - Reduces data duplication in RAM in some places
    - Allows connections even for "at-the-edge-of-spec" devices with >1 hour of idle interval
    - Optimizes peer probing when mDNS addresses change
    - Hides GitHub rate limit errors when fetching certificates when some are already in storage

## 1.1.1 (2026-06-23)

- Adjustment: Adjust the default Docker Healthcheck durations a bit to better allow migrations
- Enhancement: Do not send node_updated event when only NodeLabel changes
- Enhancement: Detect Self-Bindings (Node-to-same-Node-Binding) and prevent ACL creation for these cases and show in UI

## 1.1.0 (2026-06-17)

- Enhancement: Revamped the experimental Binding overview and editor in Dashboard
- Enhancement: Added ACL overview and limited management options to Access Control cluster view (Root endpoint)
- Enhancement: Update matter.js to 0.17.3 with many fixes and optimizations, especially:
    - Fixes attestation certificate validation error for Nuki SmartLocks
    - Ensures to use the increased thread message retransmission timings also for commands
- Adjustment: Ensure that Matter-Server CLI options do not interfere with matter.js

## 1.0.0 (2026-06-09)

- Enhancement: Update matter.js to 0.17.2 with many fixes and optimizations
- Enhancement: Dashboard Wi-Fi graph shows the full BSSID in access point labels, so APs differing only in leading octets are distinguishable
- Fix: Ensures that multiple parallel commissioning tries do not allocate the same Node-ID, and recovers automatically when the stored Node-ID counter drifts out of sync with the fabric by skipping/retrying with the next free id

## 0.8.0 (2026-06-02)

- Breaking: The server now requires at least Node.js 22.13.0 (LTS)
- (Dev)Breaking: (@rspier) Change Dev-Docker-Container to use the same user like the production container – might require permission updates
- Enhancement: (@rspier) Added inline NodeLabel editing to the Node detail view
- Enhancement: Dashboard network visualization fills the full window width on large/4K displays
- Enhancement: Dashboard Thread mesh icons reflect each node's Thread and Border Router roles
- Enhancement: Dashboard header shows a Home button in node/endpoint/cluster views for one-click return to the main dashboard
- Enhancement: Allows finding a node in the thread network chart by its node label in addition to the extended address and Node-ID
- Enhancement: Optimize the error message when commissioning a device with a test/dev certificate but without the "Test Net DCL" configuration enabled
- Enhancement: BLE proxy endpoint now accepts multiple parallel WebSocket clients (each peripheral handled by the proxy that first discovered it), so several BLE radios can extend coverage
- Enhancement: Update matter.js to the latest 0.17.1-nightly
    - Removed invalid FabricIndex field requirements for some command types and models
    - Standardized log levels and logged messages
    - Fix: Event reports are now decoded in wire (EventNumber) order
- Enhancement: Adds the dbus-next package to support BLE commissioning in D-Bus mode (see [docker](./docs/docker.md) and [os_requirements](./docs/os_requirements.md) for details)
- Adjustment: Standardized log levels and logged messages
- Fix: Ensure that we correctly process handshake messages when using the BLE proxy

## 0.7.1 (2026-05-21)

- Feature: Added (experimental) BLE proxy commissioning support (enabled with `--ble-proxy` CLI option)
- Enhancement: Dashboard shows Thread protocol version on Thread node details
- Enhancement: Dashboard always shows Thread/WiFi navigation tabs (removed small-screen gate)
- Maintenance: Update matter.js to the official 0.17.0
- Fix: Fix the Docker-Health-Checks when a custom Listen address was used
- Fix: Dashboard auto-focuses pairing-code field when commission-node dialog opens

## 0.7.0 (2026-05-18)

- IMPORTANT: The first start, when coming from any previous version, will take a bit because we migrate the storage to the new "WAL"-based storage format. This is a one-time migration that reduces disk usage and I/O.
- Breaking: Enables strict validation of Attestation and Certificates at commissioning like the Python server (Test-DCL Mode also checks the official test certificates)
- Feature: Updates the Matter version to be compatible with Matter 1.5.1
- Feature: Enables Matter TCP support when devices support it (likely very few devices)
- Feature: Updates the generated Python client classes to match Matter 1.5.1
- Feature: Seeds Certificates and Vendor Information to allow basic functionality also without internet access
- Feature: Enhances the Dashboard UI to allow to clear and change the Wifi/Thread credentials
- Feature: (@iamadamreed) Adds TCL custom cluster
- Feature: (@burmistrzak) Adds "window open mode" attribute for Eve custom cluster
- Feature: Adds experimental Camera Live View support — WebRTC streaming with snapshot capture, exposed via a Live View button on Camera and Video Doorbell device types.
- Feature: Adds experimental Dashboard UI for the Camera AV Settings User Level Management cluster (MPTZ controls, presets, DPTZ stream info) plus a compact PTZ strip in the live-view overlay.
- Feature: Adds experimental Dashboard UI for the Chime cluster (sound selection, play, last-played event readout).
- Fix: When creating bindings via Dashboard, use the correct permission levels ("Operate" instead of "Administer")
- Fix: Ensures that also official test certificates are initialized correctly when DCL-Testnet-flag is enabled
- Fix: Fixed some edge cases in the "Node available" logic to ensure it correctly reflects the node stats
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Fixes write encoding for some cases of nullable attributes
    - Make scanNetwork failures non-fatal for commissioning
    - Ensures re-subscriptions from the device to reset the device state to "Connected"
    - ... more optimizations and fixes

## 0.6.8 (2026-05-08)

- Fix: Fixes setting ACLs (really)

## 0.6.7 (2026-05-07)

- Fix: Fixes setting ACLs

## 0.6.6 (2026-05-07)

- Adjustment: Thread mesh visualization now uses LQI (instead of RSSI) for connection-line and neighbor-list colors.
- Fix: Only import BLE module when BLE was enabled for the server

## 0.6.5 (2026-05-04)

- Enhancement: Hide phantom Thread "External" routers/devices that only persist as stale neighbor-table entries (every observer offline, or single observer with other connections)
- Enhancement: Uses discovered BR hostnames also in connection and neighbor lists
- Fix: Enhance error messages when writes fail
- Fix: Update matter.js to the latest 0.17.0-nightly

## 0.6.4 (2026-04-30)

- Enhancement: Retain Thread Border Router registry entries for 24h after their last mDNS source goes off-air, so the dashboard can still show information even if stale
- Fix: Ensures the same event order as the Python Matter server when endpoints got added
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Fixes validation issues when writing values guarded by constraint checks

## 0.6.3 (2026-04-29)

- Feature: (@AlixBa) Add a "Hide" menu on the Thread network visualization to hide offline nodes and specific connections
- Feature: Enhances the Thread network visualization with MDNS details of the border routers in the network
- Fix: Update matter.js to the latest 0.17.0-nightly
    - More optimizations around MDNS discovery
    - Optimize logging for informational and error cases

## 0.6.2 (2026-04-26)

- Feature: Add "Developer mode" to the Dashboard to allow reading, write and invoke operations on clusters directly from the UI for testing and debugging purposes
- Enhancement: Migrate read and write attribute commands to new matter.js API to prevent legacy state initialization
- Fix: Ignore link-local addresses for WebSocket commissioning requests
- Fix: Do not send a "Not offline" event via websocket when the server shuts down
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Handles BLE commissioning for misdeclared non-concurrent devices more resiliently
    - Removes stale test-mode OTA update files when test-DCL is disabled
    - Optimizes commissioning with mixed ULA + link-local IPv6 addresses
    - Optimizes MDNS server handling of unrelated queries
    - Optimizes Session handling on node decommissioning

## 0.6.1 (2026-04-16)

- Fix: Update matter.js to the latest 0.17.0-nightly
    - Wait up to 60 seconds for devices to connect to Thread/Wifi networks
    - Optimized PASE connections when multiple IPs were found

## 0.6.0 (2026-04-15)

- Change: Consider devices as offline 3 minutes in the reconnection state
- Adjustment: Streamlined some Dashboard UI topics to have a more streamlined UI and basis for enhancements
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Improves DNS-SD discovery reliability

## 0.5.15 (2026-04-10)

- No-Change-Re-Release because Python and Docker had publishing issues on GitHub for 0.5.14

## 0.5.14 (2026-04-10)

- Fix: Correctly reports Node availabilities via WS events to HA and other consumers (also consider a device offline after five mins in Reconnection state)
- Fix: Allows binding deletion via the dashboard when the target node no longer exists and other consistency checks
- Fix: Fixes shutdown hang when SIGINT arrives during the startup phase
- Fix: Adds global attributes to custom cluster Python classes
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Fixes and enhances multiple commissioning issues around Discovery, PASE, and BLE
    - More RAM optimizations
    - Fixes cache flush crash and data race after node deletion
    - Reintroduces Probe logging

## 0.5.13 (2026-04-02)

- Fix: Ignore directories in the OTA update directory
- Fix: (@FuNK3Y) Enhances network interface name logic for Websocket binding
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Fixes some model and Tlv access errors from the latest version
    - Fixes a CASE establishment edge case when multiple IPs are tried

## 0.5.12 (2026-04-01)

- Feature: (@FuNK3Y) Allows network interface name for Websocket binding
- Enhancement/Fix: Update matter.js to the latest 0.17.0-nightly
    - RAM usage optimization and other refactorings in the background
    - Fixes a BLE crash case
    - Optimizes commissioning edge and error cases
    - Buffer client cluster writes; persists only every 20 minutes

## 0.5.10 (2026-03-27)

- Fix: Ensures correct shutdown flow including releasing all locks

## 0.5.9 (2026-03-26)

- Fix: Always return response data for device commands (ignore "response_type")

## 0.5.8 (2026-03-26)

- Increase Legacy Eve device energy data polling to 60s (was 30s) to reduce traffic on thread network
- Enhancement/Fix: Update matter.js to the latest 0.17.0-nightly
    - Optimizes commissioning process and device connections during commissioning
    - RAM usage reductions and improvements
    - Optimizes reconnections and how fast we react to new detected IPs to speed up reconnections
    - Probes discovered addresses and potentially updates the session address when they change even when we have a valid working session
    - Ensures a proper BDX session teardown when non-bdx errors happened
    - Fixes crash cases during commissioning (BLE and when multiple IPs were found)

## 0.5.7 (2026-03-13)

- Fix: Corrects event payload encoding in websocket messages to match the Python server (and fixes bug from 0.5.6)
- Fix: Only stream attribute updates after start_listening like all other event-style websocket messages
- Fix: Try to optimize requested IP list for the node

## 0.5.6 (2026-03-12)

- Fix: Corrects event payload encoding in websocket messages to match the Python server
- Fix: When querying IPs always include the IP of the current session (if any) and/or the fallback IP
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Enhances session and OTA management when devices reboot surprisingly and push new sessions
    - Optimized OTA process for Ikea "multiple reboots" OTA updates
    - Ensures commands are never queued

## 0.5.5 (2026-03-11)

- Enhancement: Adds log file rotation (seven daily backups, rotated on startup and every 24 hours) when --log-file is specified
- Enhancement: Allows configuration of the DCL location and networking settings
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Sets subscription minimum interval to 0 for ICD devices
    - Only declare peer lost when an exchange received no response
    - Skip deletion of already-destroyed child endpoints during peer removal
    - Respect the 5 minute BDX timeout also for transfer problems
    - Properly expire commissionable device records when TTL runs out

## 0.5.4 (2026-03-08)

- Fix: Initializes the Fabric storage when migrating from Python server to prevent startup issues
- Fix: Update matter.js to the latest 0.17.0-nightly
    - Increase subscription timeout with 8-second bonus time
    - Re-introduce data version filter refresh after incomplete reads or subscriptions
    - Ensures delivery of all events to the ChangeNotificationService (and to WebSocket clients)
    - Restores processing of incoming data reports from the final message directly rather than after receiving the acknowledgement
    - Prepares configuration options for the network profiles (official support introduced in a later release)

## 0.5.3 (2026-03-07)

- Fix: Update matter.js to the latest 0.17.0-nightly
    - Fixes the broken storage initialization that rendered 0.5.2 unusable depending on how the storage path was provided in CLI

## 0.5.2 (2026-03-06) - REVERTED!!! DO NOT USE!

- Fix/Enhancement: Update matter.js to the latest 0.17.0-nightly
    - Fix hanging interactions (Read/Subscribe) and ensure proper timeouts when the device answered unexpectedly, or we aborted internally
    - Prevents removing clusters when devices contain them but not declaring them ("Schrödinger's clusters")

## 0.5.1 (2026-03-05)

- Fix: Revert one Eve change for pressure custom attribute
- Fix/Enhancement: Update matter.js to 0.17.0-nightly
    - Fix invoke batching
    - Fix uncommissioned peer startup issues

## 0.5.0 (2026-03-05)

- Feature: Allows searching for thread nodes in the network graph by extended address
- Adjustment: Also sorts neighbors in network graph details by quality
- Fix: Fixed datatype of some custom cluster attributes
- Fix: Only allows starting a node update when the node is connected/subscribed currently
- Fix/Enhancement: Update matter.js to 0.17.0-nightly
    - Rework and further optimize Discovery and connection logic
    - Fix cases where BLE disconnects could crash the server

## 0.4.3 (2026-02-25)

- Adjustment: Sort connection quality entries in network graph details by quality
- Fix: Fixed encoding of custom array-based data types
- Fix: Triggers a full node-update when a (Bridged Node) Basic Information cluster attribute changes
- Fix: Uses the same kind of signal icons for all signal levels
- Fix/Enhancement: Update matter.js to 0.16.11-nightly

## 0.4.2 (2026-02-22)

- Fix: Sanitize wifi/thread credentials in the log when setting them
- Fix: Update matter.js to 0.16.10

## 0.4.1 (2026-02-21)

- Feature: Added a new "Drop-in-replacement" matter-python-client as a replacement for the Matter Server package
- Fix: Fixes custom-cluster writable attributes
- Fix: Fixed datatype of a thirdreality custom cluster attribute
- Fix: Update matter.js to 0.16.10-nightly
    - Fixes waiting time calculation for peer responses
    - Ensure subscriptions are also properly handled queued

## 0.4.0 (2026-02-19)

- BREAKING: (@schildbach) Only for Docker/Podman users: run server as an unprivileged user. Use `chown -R 1000:1000 /path-to-data-volume` once to migrate permissions!
  If you're using rootless Podman or Docker and user namespaces, UIDs and GIDs will be remapped to a different value and the previous command
  needs to be adapted accordingly. If you want to avoid that, use the `--userns=keep-id` option when running the container.
- Enhancement: (@schildbach) Upgrade docker to use Debian Trixie as a base image, improve health checking
- Enhancement: De-duplicate commands to the same node, endpoint, cluster, and command
- Fix: (majd) Handle null values for optional command fields to restore Python Matter Server compatibility
- Fix/Enhancement: Update matter.js to 0.16.10-nightly
    - Optimize BLE handling
    - Ignore known addresses when current MDNS results do not include them anymore
    - OTA update files are now stored per software version, allowing different updates to be served to different nodes simultaneously. Former files are migrated.
    - Optimize MRP timings when sending retransmissions to address expected network congestion
    - Prevent multiple commands for the same path from being batched into one command
    - Optimize reconnection handling on OTA updates

## 0.3.8 (2026-02-16)

- Enhancement: (@lboue) Add Eve childLock custom attributes
- Enhancement: Enhance mapping and naming of "Unknown" Nodes in the thread graph
- Enhancement: (@lboue) Also show icons for endpoints in the dashboard
- Enhancement: Add clear warnings for test-net and local updates also in the dashboard
- Fix: Correct write_attribute handling for structs and arrays and correctly convert the values
- Fix: Restore compatibility to Python Matter Server in command requests and responses
- Fix: Fixes "unknown" datatype information in the dashboard for attributes
- Fix/Enhancement: Update matter.js to 0.16.9-nightly
    - Batch invoke-commands when received "at the same time" and node supports multiple commands at once
    - Optimizes OTA handling and prevents the OTA state engine being blocked on failed updates
    - Matter messaging optimizations

## 0.3.7 (2026-02-12)

- Fix: Improve the performance of startup and start_listening WebSocket command

## 0.3.6 (2026-02-11)

- Enhancement: Update Icons in Dashboard graphs and introduce in UI
- Adjustment: (@Leo2442926161) Update the Heiman custom attributes
- Adjustment: Defined Inovelli attributes writable
- Enhancement: (@lboue) Add Eve childLock custom attribute
- Fix: Add missing package dependencies to the docker container to enable BLE support
- Fix: Update matter.js to 0.16.9-nightly
    - Add Jitter to max ceiling for subscription when thread to spread datareports a bit better
    - Prevent duplicate or suppressed attribute changes
    - Ignore invalid VendorIds or DeviceTypeIds when processing MDNS data
    - Correctly initialize ReceptionCounter for CASE sessions

## 0.3.5 (2026-02-04)

- Enhancement: Optimizes Thread/Wifi graph
- Enhancement: When configuring ACLs or bindings via the dashboard, show more detailed errors when relevant
- Enhancement: Add `--production-mode` CLI option and `PRODUCTION_MODE` env var to force dashboard production mode when running behind a reverse proxy
- Fix: Added missing BLE packages to the docker container to enable BLE
- Fix: Update matter.js to 0.16.9-nightly
    - Optimizes some edge cases around IP changes for devices
    - Fixes errors when a node is decommissioned by the admin of another fabric

## 0.3.4 (2026-02-01)

- Enhancement: Consistently show the hex variant of the node id in all dashboard views to allow easier log mapping
- Enhancement: Add Reload capabilities to Thread and Wi-Fi visualizations in the dashboard to update node data immediately
- Enhancement: Display node address in hex format (`@fabricindex:nodeId`) in node/endpoint/cluster views
- Enhancement: Incorporate Thread route table data for richer network visualization (bidirectional LQI, path cost, routable destinations count). See [Dashboard README](packages/dashboard/README.md) for details.
- Fix: Update matter.js to 0.16.9-nightly
    - Exposes message diagnostics for interactions to especially show retransmissions also on info loglevel

## 0.3.3 (2026-01-30)

- Feature: Allows setting the Node Label via BasicInformation cluster command in the dashboard
- Feature: Adds Thread and Wi-Fi visualizations with the diagnostic cluster data (if provided by the device) in the dashboard

## 0.3.2 (2026-01-30)

- Feature: Expose the Matter version of the device in Node details and the Dashboard (not integrated in HA yet because not returned by the Python server)
- Enhancement: Delay Unavailability information to websocket a bit when "just" re-establishing the subscription
- Enhancement: (@ximex) Optimizations for Dashboard code
- Fix: Correctly set the basic Information cluster information for the Controller node
- Fix: Update matter.js to 0.16.8-nightly
    - Fixes cases where devices were not properly reconnecting as soon as a list of IPs (aka mdns discovery) was requested
    - Prevents collecting IPs to overwrite newer IPs when sessions close
    - Ignores File size mismatches for OTA files when checksum matches (unblocks Nanoleaf updates)

## 0.3.1 (2026-01-28)

- Adjustment: Adjust some logging messages

## 0.3.0 (2026-01-28)

- BREAKING: (Only relevant for users that do not use the HomeAssistant Add-On)
    - Now respects the provided FabricID and VendorID when starting the server and migrating data from a former storage!
      Before this version we always used the "first chip.json entry" and took FabricId/VendorId from there. Now the
      provided parameters are used, and if not matching to any chip.json entry, we startup with an empty storage.
    - Renames the storage directory from "server" to "server-<fabricId>-<vendorId>" to ensure proper separation of
      multiple servers in one storage
- Enhancement: Introduce /health endpoint to use for (docker) health checks. It returns the server version and number of nodes
- Enhancement: Correctly handles the start up of the server with multiple fabric-ids and vendor-ids in the same storage
- Adjustment: The server-id and storage directory inside the data directory will be renamed on next start to match the multi-fabric structure
- Adjustment: Adhere to the default nodeId 112233 for the controller itself as the Python Matter server did
- Adjustment: For fresh starts the next node id to be commissioned will be 1 as it was for the Python Matter Server
- Fix: Start up the server also when no nodes exist in the migrated json file. Logs a warning
- Fix: Tries to read the backup json-file when the normal json-file is not parseable or does not exist
- Fix: Optimize responsive layout of Dashboard
- Fix: Return errors more consistently to how the Python server was returning them
- Fix: Fixes datatypes for Neo Custom clusters to be decoded correctly
- Fix: Update matter.js to 0.16.8-nightly
    - Fixes many issues with reconnections to devices, especially when IPs change, e.g., in thread networks or such
    - Do not show updates that are available locally for unapplicable version ranges or already updated devices
    - Optimizes mDNS handling in general
    - Optimize re-using sessions pushed by devices instead of creating new ones

## 0.2.9 (2026-01-22)

- Fix: Fixes the datatype for the Eve pressure attribute
- Fix: Return mDNS-discovered IPs for a node when requesting them and also ping these
- Fix: Update matter.js to 0.16.7
    - Fix OTA update availability checks

## 0.2.8 (2026-01-22)

- Fix: Fixes the BLE commissioning capabilities

## 0.2.7 (2026-01-22)

- Enhancement: Optimizes initial migration with empty matter.js storage and inject peers directly
- Enhancement: Added an option to temporarily change the loglevel while the server runs
- Enhancement: Added Dark mode including selection of the theme via button and query parameter
- Enhancement: Streamlined the "No Websocket connection" page and allow reloading of the page
- Enhancement: Allow specifying timeouts for responses in the Websocket client and track them. Throws an error if the response times out
- Enhancement: Add the peer address in the dashboard after the node-id to allow mapping to logs more easily
- Adjustment: Optimize performance by migrating reading and invoking to use the new internal Node-API
- Fix: Refactor BigInt aware JSON parsing to avoid issues when importing nodes
- Fix: Show names in the dashboard in the same format as the Python server
- Fix: Fix some datatypes for custom eve cluster attributes
- Fix: Also respect the chip magic values when reading wildcard attributes
- Fix: Update matter.js to 0.16.6
    - Fixes and optimizations around mDNS discovery when starting the server the first time with many devices
    - Fixes some issues in high-traffic situations
    - Do not announce our node as update-provider to prevent issues if users switch back to the Python server
    - Correctly handle node decommissioning by other controllers and optimize decommissioning via ourselves
    - Extend error handling when persisting legacy node details
    - Optimize startup performance by initializing some internal structures lazy when needed
    - Logging enhancements

## 0.2.6 (2026-01-16)

- Enhancement: Show more details in the dashboard for software update states beside "Downloading"
- Fix: Initialize "next node id" correctly when starting the server
- Fix: Only execute custom attribute polling when the node is connected
- Fix: Streamlines Hex-Number displaying in the Dashboard (Cluster-/Attribute-IDs)

## 0.2.5 (2026-01-16)

- Enhancement: Uses a best effort approach to detect the used Fabric label from the Python server
- Fix: Ensures correct handling and storing of the desired FabricLabel

## 0.2.4 (2026-01-16)

- Enhancement: Re-adds the energy-polling for Eve devices that did not have an update to the Matter attributes
- Enhancement: Allows using Environment Variables to configure the Matter Server instead of using CLI parameters
- Enhancement: Displays the global cluster attributes always last in the cluster view of the dashboard
- Enhancement: Include custom cluster definitions in the generated dashboard data to show attributes and clusters with names
- Fix: Update matter.js to 0.16.5
    - Correctly handles already downloaded production OTA updates as production updates

## 0.2.3 (2026-01-15)

- Enhancement: Allows a LOG_LEVEL environment variable to control the log level of the Matter server when started via docker container
- Enhancement: Added some basic cluster commands (OnOff and LevelControl) to the dashboard for more simple testing.
- Fix: Prevents displaying of duplicate cluster details in the dashboard
- Fix: Update matter.js to 0.16.4
    - Also report attribute updates for bridges correctly (depending on endpoint-structure, they were partially missing)
    - Also accept invalid attribute-ids in the migrated and data from paired nodes
    - Exclude usage of the Thread interaction queue for command invokes, so you need to know yourself what you are doing

## 0.2.2 (2026-01-14)

- Fix: update matter.js to 0.16.2

## 0.2.1 (2026-01-13)

- Fix: remove a require-lookup which was not ESM

## 0.2.0 (2026-01-13)

- Initial release as Drop-In replacement for the [OHF Python-Matter-Server](https://github.com/matter-js/python-matter-server) v8.1.2. Please refer to the README.md for differences.
