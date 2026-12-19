# WebSocket API Documentation

This document describes the WebSocket API for the Matter.js server. The server listens on `ws://localhost:5580/ws` by default.

## Connection

On connection, the server immediately sends a `server_info` message with fabric and capability information:

```json
{
  "fabric_id": 1234567890,
  "compressed_fabric_id": 9876543210,
  "schema_version": 15,
  "min_supported_schema_version": 11,
  "sdk_version": "matter-server/1.1.7 (matter.js/0.17.5-alpha)",
  "wifi_credentials_set": true,
  "thread_credentials_set": false,
  "bluetooth_enabled": true
}
```

## Request/Response Format

All commands follow this request format:

```json
{
  "message_id": "unique-id",
  "command": "command_name",
  "args": { ... }
}
```

`args` may be left out, or sent as `null`, and means an empty argument set either way: a command whose
arguments are all optional answers such a request, and a command with a required argument refuses it
the way it refuses that argument being absent. An `args` that is anything else than a JSON object — a
string, a number, a boolean or an array — is refused with error 8 (`InvalidArguments`) naming the
command.

Successful responses:
```json
{
  "message_id": "unique-id",
  "result": { ... }
}
```

Error responses:
```json
{
  "message_id": "unique-id",
  "error_code": 0,
  "details": "Error description"
}
```

Optional fields of an error response (schema 14):

- `status` and `cluster_status`: when the failure is a Matter status that matter.js reports as received from the
  device, the numeric Matter status code and, if the device sent one, the cluster-specific status code. This is
  always the case for a `device_command` the device rejected, for example with `UNSUPPORTED_COMMAND` (0x81), and for
  any command whose whole interaction the device answered with a status. matter.js does not mark the status of a
  command the server sends on its own behalf (for example to open a commissioning window or remove a fabric), so
  those failures carry no `status`. Neither do arguments the server rejects before anything is sent. `error_code`
  stays as it was.
- `reason`: why commissioning failed, with every `NodeCommissionFailed` error of `commission_with_code` and
  `commission_on_network`, and with a pairing code that cannot be decoded. Other argument errors carry no `reason`.
  - `not-discovered`: no matching device was found.
  - `passcode-mismatch`: the device rejected the pairing code.
  - `invalid-payload`: the pairing code could not be decoded; `error_code` is `InvalidArguments`.
  - `attestation-rejected`: the device certificates were not accepted.
  - `timeout`: a device was found but not reached in time, an attempt to reach it timed out, the device stopped
    answering, or commissioning took too long.
  - `other`: anything else, for example an attempt that failed with an error other than a timeout.

## Commands

### Server Information

**server_info** - Get server information

```json
{
  "message_id": "1",
  "command": "server_info"
}
```

**diagnostics** - Get server diagnostics (info, nodes, and recent events)

```json
{
  "message_id": "1",
  "command": "diagnostics"
}
```

**get_loglevel** - Get current log levels *(Matter.js only)*

Returns the current log level for console output and optionally for file logging (if configured). This command is not available in the Python Matter Server.

```json
{
  "message_id": "1",
  "command": "get_loglevel"
}
```

Response:
```json
{
  "message_id": "1",
  "result": {
    "console_loglevel": "info",
    "file_loglevel": "debug"
  }
}
```

Note: `file_loglevel` is `null` if file logging is not configured.

**set_loglevel** - Set log levels temporarily *(Matter.js only)*

Change the log level for console and/or file logging. Changes are temporary and will be reset on the next server restart. This command is not available in the Python Matter Server.

```json
{
  "message_id": "1",
  "command": "set_loglevel",
  "args": {
    "console_loglevel": "debug",
    "file_loglevel": "info"
  }
}
```

Both arguments are optional - only provide the ones you want to change.

Log levels (from least to most verbose):
- `critical` - Only fatal errors
- `error` - Errors
- `warning` - Warnings and errors
- `notice` - Operator/user-significant lifecycle events
- `info` - Informational messages (default)
- `debug` - Debug output (verbose)

`set_loglevel` also accepts the matter.js aliases `fatal` (= `critical`) and `warn` (= `warning`).

Response returns the current levels after the change:
```json
{
  "message_id": "1",
  "result": {
    "console_loglevel": "debug",
    "file_loglevel": "info"
  }
}
```

### Listening and Node Discovery

**start_listening** - Start receiving events and get all nodes

When the `start_listening` command is issued, the server returns all existing nodes. From that moment on, all events (including node attribute changes) will be forwarded to this WebSocket connection.

```json
{
  "message_id": "1",
  "command": "start_listening"
}
```

**get_nodes** - Get all commissioned nodes

```json
{
  "message_id": "1",
  "command": "get_nodes",
  "args": {
    "only_available": false
  }
}
```

**get_node** - Get a single node by ID

```json
{
  "message_id": "1",
  "command": "get_node",
  "args": {
    "node_id": 1
  }
}
```

**discover** / **discover_commissionable_nodes** - Discover commissionable devices on the network

```json
{
  "message_id": "1",
  "command": "discover"
}
```

### Credentials

WiFi and Thread credentials are stored as **named lists** (schema 12). Each entry has an `id`; the
reserved `default` entry is what pre-12 callers use when they omit `id`, so older clients keep
working unchanged. Storing multiple networks lets commissioning pick which one to use (see
`commission_with_code`), and — for Thread — lets the server query diagnostics from any Border Router
whose network you hold credentials for.

Secrets are **write-only**: they are stored but never returned. `get_all_credentials` returns only
summaries. On `set_*`, a value is required; a WiFi password may be omitted **only** to keep the
already-stored secret for an **unchanged** SSID (re-saving an entry without resending the password).
A blank password on a new/changed SSID, or an empty Thread dataset, is rejected. To clear an entry —
including the reserved `default`, which cannot be deleted from the list — use `remove_wifi_credentials`
/ `remove_thread_dataset` (this zeroes both the SSID and the secret).

**set_wifi_credentials** - Set WiFi credentials for commissioning

Inform the controller about the WiFi credentials it needs to send when commissioning a new device.
Pass an optional `id` to address a named entry (omit for the `default` entry).

```json
{
  "message_id": "1",
  "command": "set_wifi_credentials",
  "args": {
    "ssid": "wifi-name-here",
    "credentials": "wifi-password-here",
    "id": "Guest"
  }
}
```

**set_thread_dataset** - Set Thread credentials for commissioning

Inform the controller about the Thread credentials it needs to use when commissioning a new device.
The dataset must be a non-empty hex-encoded operational dataset. Pass an optional `id` for a named
entry. A dataset carrying `pskc` + `networkKey` additionally enables **MeshCoP diagnostics** for that
Thread network (see Thread Network Diagnostics below).

```json
{
  "message_id": "1",
  "command": "set_thread_dataset",
  "args": {
    "dataset": "hex-encoded-operational-dataset",
    "id": "MyThreadNet"
  }
}
```

**get_all_credentials** - List stored credential summaries (schema 12)

Returns `{ wifi: [{ id, ssid }], thread: [{ id, networkName, extPanId }] }` — summaries only, never
secrets. The `default` entry is always present (treat it as unset unless `server_info`'s
`wifi_credentials_set` / `thread_credentials_set` is true).

```json
{ "message_id": "1", "command": "get_all_credentials" }
```

**remove_wifi_credentials** / **remove_thread_dataset** - Clear a stored entry (schema 12 for a named `id`)

Removes a named entry, or clears the reserved `default` (zeroing its SSID + secret). Omit `id` for the
`default` entry.

```json
{ "message_id": "1", "command": "remove_thread_dataset", "args": { "id": "MyThreadNet" } }
```

**set_default_fabric_label** - Set the default fabric label

The server trims the label, uses `HomeAssistant` for an empty label or `null`, and cuts it to 32 UTF-8 bytes without splitting a code point.

The answer comes once the server holds the new label. The server then tells the connected nodes in the background, a few at a time. A node that is not reached keeps its old label until the server starts again and connects to it.

Ignored when the server is started with `--default-fabric-label` (env `DEFAULT_FABRIC_LABEL`): the request succeeds but the pinned label is kept. Read the effective value with `get_fabric_label`.

Also ignored per session across connections: the first WebSocket connection to issue `set_default_fabric_label` owns the label for the lifetime of that connection. Other connections' `set_default_fabric_label` requests then succeed but are ignored (and logged) until the owning connection disconnects, at which point the next connection to issue the command claims ownership. This stops two clients (e.g. two Home Assistant instances) from overwriting each other's label.

```json
{
  "message_id": "1",
  "command": "set_default_fabric_label",
  "args": {
    "label": "Home"
  }
}
```

**get_fabric_label** - Get the currently configured fabric label (schema 12+)

```json
{
  "message_id": "1",
  "command": "get_fabric_label",
  "args": {}
}
```

Response: `{ "fabric_label": "HomeAssistant" }`

### Commissioning

**commission_with_code** - Commission a new device using QR code or manual pairing code

For WiFi or Thread based devices, the credentials need to be set upfront, otherwise commissioning will fail. Supports both QR-code syntax (MT:...) and manual pairing code.

The controller will use Bluetooth for commissioning wireless devices. If Bluetooth is not available, commissioning will only work for devices already on the network (set `network_only: true`).

Using QR code:
```json
{
  "message_id": "1",
  "command": "commission_with_code",
  "args": {
    "code": "MT:Y.ABCDEFG123456789"
  }
}
```

Using manual pairing code (network only):
```json
{
  "message_id": "1",
  "command": "commission_with_code",
  "args": {
    "code": "35325335079",
    "network_only": true
  }
}
```

`discovery_timeout_s` (optional, schema 14) limits, in seconds, how long the server has to find the device and to set
up the PASE session with it. Allowed are numbers above 0 up to 172800 (48 hours, the longest a device announces for
commissioning); `null` counts as not given. Without it matter.js searches for 3 minutes. The commissioning steps after PASE are not
limited. A device that is found but not reached in time fails with `NodeCommissionFailed` and `reason` `timeout`; a device
never found, with `reason` `not-discovered`.

**commission_on_network** - Commission a device already on the network

Commission using setup PIN code with optional filtering by discriminator, vendor ID, product or device type.

```json
{
  "message_id": "1",
  "command": "commission_on_network",
  "args": {
    "setup_pin_code": 20202021,
    "filter_type": 2,
    "filter": 3840,
    "ip_addr": "192.168.1.100"
  }
}
```

Filter types:
- `0` - No filter (discover any)
- `1` - Short discriminator
- `2` - Long discriminator
- `3` - Vendor ID
- `4` - Device type

`discovery_timeout_s` works as for `commission_with_code`. The attempt at `ip_addr` keeps the PASE limit of matter.js;
the timeout applies to the discovery that follows when that attempt fails.

**parse_onboarding_payload** *(schema 14+)* - Decode a QR code payload or a manual pairing code

Decodes the code the way `commission_with_code` reads it, without contacting any device and without changing any
state.

```json
{
  "message_id": "1",
  "command": "parse_onboarding_payload",
  "args": { "code": "MT:Y.K90AFN00KA0648G00" }
}
```

- `code` (required, string): a QR code payload (starting with `MT:`) or an 11- or 21-digit manual pairing code.

Response for a QR code, one entry per payload, so a code that concatenates several payloads returns several:

```json
{
  "type": "qr",
  "payloads": [
    {
      "version": 0,
      "vendor_id": 65521,
      "product_id": 32768,
      "flow_type": 0,
      "discovery_capabilities": 4,
      "discriminator": 3840,
      "setup_pin_code": 20202021
    }
  ]
}
```

`vendor_id` and `product_id` are left out where the payload says 0 (unspecified). `flow_type` is 0 standard, 1
user-intent, 2 custom. `discovery_capabilities` is the bitmask as encoded in the payload. TLV data appended to the
payload is not returned.

Response for a manual pairing code; `vendor_id` and `product_id` only for the 21-digit form, and left out where it says 0:

```json
{ "type": "manual", "short_discriminator": 15, "setup_pin_code": 20202021 }
```

A code that cannot be decoded fails with `InvalidArguments` (8) and `reason` `invalid-payload`, as in
`commission_with_code`. A missing or non-string `code` fails with `InvalidArguments` without `reason`. An unexpected
error while decoding fails with `SDKStackError` (7) without `reason`.

**open_commissioning_window** - Open commissioning window to share a device

Open a commissioning window to allow another controller to commission a device already on this controller.

```json
{
  "message_id": "1",
  "command": "open_commissioning_window",
  "args": {
    "node_id": 1,
    "timeout": 300
  }
}
```

Response includes pairing codes and, *(Matter.js only)*, the window's structured fields, so a client can hand the window to another ecosystem without decoding the QR code. `discriminator` is the long (12-bit) discriminator the device advertises while the window is open, `commissioning_timeout` is the window duration in seconds. Detect these fields by their presence, not by `schema_version`. The `discriminator` request argument is ignored; a random discriminator is used:
```json
{
  "message_id": "1",
  "result": {
    "setup_pin_code": 12345678,
    "setup_manual_code": "35325335079",
    "setup_qr_code": "MT:Y.ABCDEFG123456789",
    "discriminator": 3840,
    "vendor_id": 65521,
    "product_id": 32768,
    "commissioning_timeout": 300
  }
}
```

### Thread Network Diagnostics

Read-only diagnostics for the Thread networks around the controller (schema 12). This is separate
from Matter-over-Thread commissioning and can be turned off entirely with `--disable-thread-diagnostics`
(env `DISABLE_THREAD_DIAGNOSTICS`) without affecting commissioning.

**How it works**

- The server passively discovers Thread **Border Routers** via mDNS (`_meshcop._udp`) and lists them
  with `get_thread_border_routers` — no credentials required.
- To collect per-node **diagnostics** for a network, the server needs a way in:
  - **MeshCoP (CoAP/DTLS)** — used when you've stored a Thread dataset carrying `pskc` + `networkKey`
    for that network (via `set_thread_dataset`). Stored datasets are registered at startup and
    whenever you set them.
  - **OTBR REST** — used automatically when a discovered Border Router exposes the OpenThread REST API.
  - When both are available the server prefers MeshCoP (CoAP) — it is much faster than the REST
    collection path. A network with neither yields a partial result with reason `no_credentials`.
- **First query is slow, then cached.** Diagnostics are collected over a streaming window (about
  20 seconds): a first partial batch resolves after ~5 s and more nodes fill in until the window
  closes (~20 s). So when a client opens the Thread panel for the first time in a session, expect the
  mesh to **populate progressively over ~20 s**, arriving via `thread_diagnostics_updated` events.
  Results are then **cached (~1 h)** and returned instantly on subsequent queries; pass `force: true`
  to bypass the cache and re-collect.

**get_thread_border_routers** - List discovered Thread Border Routers (passive, no credentials)

```json
{ "message_id": "1", "command": "get_thread_border_routers" }
```

**get_thread_diagnostics** - Fetch per-Thread-network diagnostics

- With `ext_pan_id`: awaits a collection and returns the batch, or `null` when nothing is cached /
  diagnostics are disabled.
- Without `ext_pan_id`: returns the **current cache** for all known networks (an array, possibly empty)
  **immediately**, and kicks off a background refresh whose fresh batches arrive via the
  `thread_diagnostics_updated` event. Use the `ext_pan_id` form when you need synchronously-fresh data
  for one network.
- `force: true` bypasses the cache and re-collects.

```json
{
  "message_id": "1",
  "command": "get_thread_diagnostics",
  "args": { "ext_pan_id": "1122334455667788", "force": false }
}
```

Issuing either Thread command opts the connection in to `thread_diagnostics_updated` events (see
Events); a client that never queries Thread data never receives them.

With `--disable-auto-subscription` the server does not discover Border Routers on its own: the first
`get_thread_border_routers`, `get_thread_diagnostics` or `get_network_topology` starts the discovery, so that first
call can return no Border Routers or diagnostics yet. A `get_thread_diagnostics` with `ext_pan_id` that starts the
discovery returns `null` instead of reporting the Border Router as unreachable; repeat it once discovery found it.

### Network Topology

**get_network_topology** *(schema 13+)* - Return the whole Matter network as a graph

Derives the Thread mesh and the Wi-Fi star from the nodes' own diagnostics, plus the discovered
Border Routers. Optional `refresh: true` re-reads the diagnostics from every online node first
(seconds, real radio traffic — user-initiated only, never polled). Issuing the command also opts
the connection in to `network_topology_updated` events (see Events).

```json
{
  "message_id": "1",
  "command": "get_network_topology",
  "args": { "refresh": false }
}
```

The response is a `NetworkTopology` (`{ collected_at, nodes[], connections[] }`); see
[the schema changelog](websocket-api-schema-changelog.md) for the node kinds, link directions and
strength values, and `packages/ws-client/src/models/model.ts` for the exact wire shape.

### Attribute Operations

> [!NOTE]
> When the server runs with `--disable-auto-subscription`, it does not subscribe to nodes, so there are no
> automatic `attribute_updated` or node events from device reports. You are responsible for subscribing as needed,
> or for switching the server's subscription on per node with `enable_auto_subscription` (see
> [Subscriptions and generic read](#subscriptions-and-generic-read)); only recommended for very special use cases. See [CLI: Disabled auto subscription](cli.md#disabled-auto-subscription).

**read_attribute** - Read attribute(s) from a node

Read one or more attributes using path format `endpoint/cluster/attribute`. Supports wildcards using `*`.

Single attribute:
```json
{
  "message_id": "1",
  "command": "read_attribute",
  "args": {
    "node_id": 1,
    "attribute_path": "1/6/0"
  }
}
```

Multiple attributes:
```json
{
  "message_id": "1",
  "command": "read_attribute",
  "args": {
    "node_id": 1,
    "attribute_path": ["1/6/0", "1/6/16384", "0/40/1"]
  }
}
```

Wildcard (all attributes from OnOff cluster):
```json
{
  "message_id": "1",
  "command": "read_attribute",
  "args": {
    "node_id": 1,
    "attribute_path": "1/6/*"
  }
}
```

**write_attribute** - Write an attribute value

```json
{
  "message_id": "1",
  "command": "write_attribute",
  "args": {
    "node_id": 1,
    "attribute_path": "1/6/16385",
    "value": 10
  }
}
```

Schema 14 options:

- `*` as the endpoint (`"*/6/16385"`) writes the attribute on every endpoint of the node that has it, in one Write
  request; the device decides which endpoints it reaches. A wildcard cluster or attribute is refused with
  `InvalidArguments`, and so is a path to a node that is not three segments of digits or `*`.
- `timed_request_timeout_ms`: sends the write as a timed write with this timeout, an integer from 0 to 65535;
  otherwise the request fails with `InvalidArguments`. 0 counts as not given. Without it, a write is timed only when
  the attribute requires it.

Response: one entry per endpoint the device answered for (one for a specific endpoint, one per endpoint reached for a
wildcard endpoint, none when a wildcard reaches no endpoint), with its Matter status in `Status` and, when the device
sent one, the cluster-specific status in `ClusterStatus` (schema 14). Every call sends a write request to the node,
also when the value equals the current one. A list written in several chunks still gets one entry per endpoint, with
the first failing chunk's status. A value of the wrong type, outside the attribute's constraints or missing a mandatory
field fails with `Status` `141` (INVALID_DATA_TYPE), `135` (CONSTRAINT_ERROR) or `128` (INVALID_ACTION). For a
wildcard endpoint, a value matter.js cannot encode fails with `InvalidArguments` instead, and a status for the whole
Write is an error reply. A write to an imported test node reports `0` without a device having answered; a test node
takes no wildcard endpoint.

A fabric-scoped list, such as the ACL (`0/31/0`) or Binding (`*/30/0`), is written only for the controller's fabric:
the list replaces the controller's entries, and the entries of other fabrics stay on the node. An entry may leave out
the FabricIndex (tag `254`), give `0` or `null` (the default of the CHIP Python cluster classes), or give the
controller's fabric index. An entry with any other FabricIndex fails the write with `Status` `135`
(CONSTRAINT_ERROR), or with `InvalidArguments` for a wildcard endpoint, before anything is sent. So does a
FabricIndex the server cannot check yet, because it does not know the controller's fabric index on the node. A group
write takes no FabricIndex other than `0` or `null`, because its members may know the controller by different
indexes; any other fails with `InvalidArguments`. In
that state, a write to a specific endpoint without `timed_request_timeout_ms` fails with `Status` `135` even without
a FabricIndex.

While a `write_atomic_attribute` is open on the cluster (schema 15), a write to an attribute that requires atomic writes
is not sent and answers `156` (BUSY), see below.

A write to a specific endpoint without `timed_request_timeout_ms` also updates the node data at once. A wildcard or
timed write changes the node data only with the device's next report, so without a subscription it stays unchanged
until the next read.

```json
[{ "Path": { "EndpointId": 1, "ClusterId": 6, "AttributeId": 16385 }, "Status": 0 }]
```

A `node_id` in the Group Node ID range multicasts the write to the group. The endpoint must then be the
wildcard — `"*/6/16385"` — because a groupcast carries no endpoint: each node's own group table decides
which of its endpoints the write reaches. The response is `null`, not a status list: a group write is
sent with the response suppressed, so no node answers and there is no status to report. Nothing reports
back, so a groupcast write that every node rejects — a read-only attribute, an attribute none of them
has — is answered exactly like one they all applied. A wildcard cluster or attribute is refused for a
group as it is for a node, and so is `timed_request_timeout_ms`.

**write_atomic_attribute** *(schema 15+)* - Write an attribute that requires atomic writes

Some attributes have the Atomic quality (Matter spec §7.7.11): a device accepts a write to them only inside an atomic
write (§7.15). Today these are the Thermostat `Presets` (`1/513/80`) and `Schedules` (`1/513/81`) attributes. This
command runs the whole atomic write for one such attribute: the server sends an `AtomicRequest` BeginWrite, the write,
and then an `AtomicRequest` CommitWrite. When the device refuses a part of the write, the server sends a RollbackWrite
instead of the commit. The device applies the value only when the commit succeeds.

```json
{
  "message_id": "1",
  "command": "write_atomic_attribute",
  "args": {
    "node_id": 1,
    "attribute_path": "1/513/80",
    "value": [{ "0": null, "1": 1, "3": 2600, "4": 2000, "5": false }],
    "data_version": 1234567
  }
}
```

- `value` replaces the whole attribute value. For `Presets` it is the complete list: an existing preset left out of
  it is removed, which the device refuses for a built-in or active preset or one a schedule uses (spec §4.3.11.50).
  Read the current list first and send it with the changes.
- `data_version` (required unless `skip_data_version_check` is set): the data version of the attribute's cluster, as
  `read` returns it in `data_versions` under `endpoint/cluster` (`"1/513"`). The write carries it, so the device
  refuses the write with `146` (DATA_VERSION_MISMATCH) when anything in the cluster changed since that read (spec
  §8.7.3.2), and the server rolls back. This keeps a client from overwriting a change made elsewhere with a list it
  read before. The data version covers the whole cluster, so a change of another attribute, such as the measured
  temperature, also counts; read again and retry.
- `skip_data_version_check`: when `true`, the server sends the write without a data version, so the value replaces
  whatever the cluster holds. Use it only when the value does not come from an earlier read. `data_version` must then
  be left out or `null`; giving both is refused with `InvalidArguments`.
- `ignore_data_version_mismatch`: when `true` and the device refuses the write with `146`, the server sends the same
  write again without the data version, in the same atomic write. The value then replaces whatever changed since the
  read. A device may also check the data version again at the commit (spec §7.15.6.4.2); the flag does not cover that,
  and the commit then fails with `146`. It has no effect with `skip_data_version_check`.
- `attribute_path` names one attribute on one endpoint; a wildcard, a group node id, or an attribute without the Atomic
  quality is refused with `InvalidArguments`. Write any other attribute with `write_attribute`.
- `timed_request_timeout_ms`: sends the write as a timed write, as for `write_attribute`. A timed write, by a value
  above 0 or because the attribute requires timed writes, is refused with `InvalidArguments` when it has a
  `data_version`; it needs `skip_data_version_check`.
- `atomic_timeout_ms`: how long the device keeps the pending write, an integer from 1 to 65535; 30000 when not given. The
  device may answer with a shorter time.

Response: one entry, in the format of `write_attribute`. `Status` is `0` when the device committed the value.
Otherwise it is the first status that was not a success. It comes from the BeginWrite (for example `156` BUSY or `203`
INVALID_IN_STATE), from the write, or from the commit. When the device names a failing attribute in its answer,
`Status` is that attribute's status; otherwise it is the status of the whole answer. A write to an imported test node
reports `0` without a device having answered.

The device knows every client of this server as the same writer, because the controller's node id identifies the
writer (spec §7.15.2). While a client holds an atomic write of its own on the same cluster and endpoint, opened with
`device_command`, this command fails with `203` (INVALID_IN_STATE) and leaves that atomic write open. A client that
manages atomic writes itself keeps using `device_command` and `write_attribute`. Such a client must check the status
of its `write_attribute` and roll back when it is not `0`: while the server holds the lock described below, that write
answers `156` (BUSY) inside the client's own atomic write, and a CommitWrite after it succeeds with nothing written.

For the same reason, the server keeps its own atomic writes apart from other writes. While a `write_atomic_attribute`
is open on a cluster of an endpoint, another `write_atomic_attribute` and every `write_attribute` to an attribute of that
cluster that requires atomic writes answer `156` (BUSY) at once, without anything being sent. A `write_attribute` with a
wildcard endpoint answers BUSY for every endpoint that has the cluster. Without this, the device would take such a write
into the open atomic write. Writes to the cluster's other attributes, such as a setpoint, are sent as usual. A groupcast
write is not checked. When the server cannot roll back a failed atomic write, for example because the device does not
answer, or the answer to its BeginWrite is lost, the device may keep the atomic write open until its timeout; the
server then keeps answering BUSY until that timeout has passed. After a lost BeginWrite answer the server sends no
rollback, because it could discard an atomic write that another client opened with `device_command`.

The node data changes only with the device's next report, as for a timed `write_attribute`, so a value the device does
not commit never shows up in it.

```json
[{ "Path": { "EndpointId": 1, "ClusterId": 513, "AttributeId": 80 }, "Status": 0 }]
```

### Subscriptions and generic read

Schema 14. These commands give full control over the Matter Read and Subscribe requests. Most clients do not need
them: the server subscribes to every node on its own. `subscribe`, `unsubscribe`, `enable_auto_subscription` and
`disable_auto_subscription` are only available when the server runs with `--disable-auto-subscription`; otherwise
they fail with `InvalidArguments`, before anything is sent to a device. `subscribe` also fails this way for a node
whose auto subscription was switched on with `enable_auto_subscription`. `read` works in both modes.

> [!WARNING]
> These commands are meant only for the special `--disable-auto-subscription` mode, for example certification
> testing. Do not use them in normal operation: the server's own subscription is much more reliable. It keeps the
> node data and events up to date, so clients read current values from the node data, and it is set up again after a
> connection loss.

Paths:

- Attribute paths use the [attribute path format](#attribute-path-format) of `read_attribute`, wildcards included.
- Event paths use the same format with an event id: `endpoint/cluster/event`, for example `1/59/1`
  (Switch `InitialPress` on endpoint 1) or `*/59/*`.
- Data version filter paths are `endpoint/cluster` and must name both.
- Every part must be a decimal number or `*`, and a number must be a valid id of its kind as matter.js defines it (for
  example a standard cluster id below 0x8000, a standard event id below 0x100, a valid vendor prefix). Unlike `read_attribute`, which reads
  any other part as a wildcard, a malformed path is rejected with `InvalidArguments`. As in `read_attribute`, 65535 as
  endpoint and 4294967295 as cluster, attribute or event id also act as wildcards.
- `event_min` must be an integer from 0 to 2^64-1 and `data_version` one from 0 to 2^32-1, otherwise the request is
  rejected with `InvalidArguments`. Test nodes are not supported (`InvalidArguments`).
- `event_min` needs at least one event path, and a non-empty `data_version_filters` needs at least one attribute path,
  as the Matter Read Request allows EventFilters only with EventRequests and DataVersionFilters only with
  AttributeRequests. Otherwise the request is rejected with `InvalidArguments`.
- Every argument must have the documented type: lists must be lists, each `event_paths` and `data_version_filters`
  entry an object, paths strings and `fabric_filtered`, `keep_subscriptions` and, in `subscribe`, `is_urgent` `true`
  or `false`. `read` ignores `is_urgent`. An
  argument of another type is rejected with `InvalidArguments` before anything is sent to a device. An optional
  argument sent as `null` counts as left out.

Values in the results and reports have the same shape as in `read_attribute` (attributes) and `node_event`
(events). When the device answers a path with a status instead of data (for example an unsupported attribute),
the path is listed in `attribute_status` or `event_status`, keyed by the path in the request format, with the
numeric Matter status code in `status` (as in the `write_attribute` result) and the cluster-specific code in
`cluster_status` when the device sent one. Both fields are left out when there is no status.
`data_versions` holds the data version the device reported for each cluster with an attribute value in the result,
keyed by `endpoint/cluster`, the form `data_version_filters` takes; it is left out when no attribute value was
reported:

```json
{
  "attributes": { "1/6/0": true },
  "events": [],
  "attribute_status": { "1/6/9999": { "status": 134 }, "1/1234/0": { "status": 195 } },
  "event_status": { "1/69/5": { "status": 199 } },
  "data_versions": { "1/6": 2771420034 }
}
```

**read** *(schema 14+)* - Read attributes and events in one Matter Read request

```json
{
  "message_id": "1",
  "command": "read",
  "args": {
    "node_id": 1,
    "attribute_paths": ["1/6/0", "0/40/*"],
    "event_paths": [{ "path": "1/59/*" }],
    "event_min": 120,
    "fabric_filtered": true,
    "data_version_filters": [{ "path": "0/40", "data_version": 3141592 }]
  }
}
```

At least one attribute or event path is required. `fabric_filtered` defaults to `true` (unlike `read_attribute`,
which defaults to `false`). Matter has no default: FabricFiltered is a mandatory field of the request, and `true` is
the default of chip-tool and the Python controller. `event_min` becomes the EventFilter of the request; without it the
request has no event filter, also for a node with the server's own subscription, and returns every event the device
still holds on the requested paths. The request goes to the device as given: unlike `read_attribute`, it is not
split into batches and the server adds no data version filters of its own. For a LIT ICD with this controller
registered, matter.js holds the request while the device sleeps and sends it at the next check-in, as it does for
`write_attribute` and `device_command` (`subscribe` is sent at once); the request fails if the device does not check
in in time.

Side effects on all clients: matter.js merges the read attribute values into the node state, which sends the usual
`attribute_updated` events to every listening client, but only when `fabric_filtered` is `true`, the default.
matter.js applies a read only when its fabric filter matches the node's subscription settings, which the server
leaves at fabric-filtered, whether or not the node currently has the server's own subscription. Without
`--disable-auto-subscription`, the server forwards changes of a node only once its subscription has been active since
the server started, so a read of a node that has not been subscribed yet sends no `attribute_updated`. With
`--disable-auto-subscription` the server forwards changes of every node from the start. The events the read returns
are only in its response: they are not sent as `node_event`, not added to the event history, and do not change the
event number the server's own subscription resumes from.

Response:

```json
{
  "message_id": "1",
  "result": {
    "attributes": { "1/6/0": true, "0/40/1": "Vendor" },
    "events": [
      {
        "node_id": 1, "endpoint_id": 1, "cluster_id": 59, "event_id": 1, "event_number": 121,
        "priority": 1, "timestamp": 1704067200000, "timestamp_type": 1, "data": { "newPosition": 1 }
      }
    ]
  }
}
```

**subscribe** *(schema 14+)* - Open a Matter subscription for this connection

```json
{
  "message_id": "1",
  "command": "subscribe",
  "args": {
    "node_id": 1,
    "attribute_paths": ["1/6/0"],
    "event_paths": [{ "path": "1/59/*", "is_urgent": true }],
    "min_interval": 0,
    "max_interval": 60
  }
}
```

Arguments are those of `read` plus:

- `min_interval`, `max_interval` (required): the MinIntervalFloor and MaxIntervalCeiling in seconds, integers from
  0 to 65535, `max_interval` not below `min_interval`. For intermittently connected (ICD) devices matter.js sends
  a floor of 0 instead of `min_interval`.
- `is_urgent` per event path (optional): the IsUrgent flag of that event path.
- `keep_subscriptions` (optional, default `false`): the KeepSubscriptions flag, sent to the device as given
  (`false` is the default of chip-tool and the Python controller; Matter has no default). `false`, also when left
  out, ends all other subscriptions of this controller to that node, on the device and in the server, including
  those of other connections; each one that was opened with `subscribe` then arrives as `subscription_ended` at its
  connection. `true` keeps them.

Only the data version filters the caller gives are sent, as for `read`, so the priming report holds every requested
cluster the caller does not filter.

Response:

```json
{
  "message_id": "1",
  "result": {
    "subscription_id": 2864434397,
    "attributes": { "1/6/0": false },
    "events": []
  }
}
```

`subscription_id` is the SubscriptionId the device assigned. Each device assigns its own ids, so two nodes can use the
same one: a subscription is named by `node_id` and `subscription_id` together, in `unsubscribe` and in the events. The
rest of the result is the priming report, in the shape of the `read` result (`attributes`, `events`,
`attribute_status`, `event_status`, `data_versions`). Later reports follow as `subscription_report` events after this
response. All reports have the same side effects on all clients as `read`: `attribute_updated` to every listening client, only when
`fabric_filtered` is `true`, the default. Reported events reach only this subscription's reports, not `node_event` or
the event history.

A subscription belongs to the connection that opened it. It ends when the connection sends `unsubscribe`, when the
connection closes, when the node is removed, and when the server shuts down. It also ends when the device stops
reporting (no report within the max interval plus a response margin) or when another subscription of this
controller to the node is made with `keep_subscriptions` `false` or left out, from any connection. Every end the
connection did not ask for, including node removal, is announced with `subscription_ended`, except a server shutdown;
`unsubscribe` and closing the connection are not announced. A server shutdown is announced only with
`server_shutdown`: the server closes the connections before it ends their subscriptions, so no `subscription_ended`
is sent.

The server only learns that a subscription ended on the device when the local subscription times out or matter.js
closes it. A device that dropped the subscription (for example after a reboot) is noticed at the latest after the
max interval plus a response margin; until then the subscription still looks active.

**unsubscribe** *(schema 14+)* - End a subscription of this connection

```json
{
  "message_id": "1",
  "command": "unsubscribe",
  "args": { "node_id": 1, "subscription_id": 2864434397 }
}
```

Only available with `--disable-auto-subscription`; otherwise it fails with `InvalidArguments`. Returns `null`. Both
`node_id` and `subscription_id` are required; `subscription_id` must be an integer from 0 to 2^32-1, otherwise the
request fails with `InvalidArguments`. A subscription this connection does not hold under that node and id
gives an `InvalidArguments` error.
Matter has no unsubscribe message: the server stops accepting reports, and the device ends the subscription at its
next report.

**enable_auto_subscription** / **disable_auto_subscription** - Switch the server's own subscription to one node on or off

```json
{
  "message_id": "1",
  "command": "enable_auto_subscription",
  "args": { "node_id": 1 }
}
```

Only available with `--disable-auto-subscription`; otherwise they fail with `InvalidArguments` and the node is not
changed. Test nodes are not supported (`InvalidArguments`). With the server's own subscription on, a node behaves as
without `--disable-auto-subscription`: device reports send `attribute_updated` and `node_event` to every listening
client, `available` follows the connection to the device, and `register_icd` works. A LIT ICD registers on its own
once subscribed. Polling, time synchronization, fabric label pushes and automatic OTA update checks stay off. The
setting is not kept: every start switches all nodes off again. Switching a node to the state it already has changes
nothing.

The server's subscription asks the device only for events after the highest event number matter.js has received
from the node through the server's own subscription or the read after commissioning.

`enable_auto_subscription` returns `null` once the server's subscription to the node is active, so commands that
need it, such as `register_icd`, work from then on. If the node's subscription is already active, it returns at
once. It fails with an error, and the node stays switched on with matter.js trying to subscribe in the background,
when:

- matter.js finds the device unreachable while waiting: `NodeNotResolving` (4). Only a new finding counts: for a
  node that was already marked unreachable before, for example after a failed `read`, a failed try does not change
  that mark, so the command does not fail with `NodeNotResolving` and fails with `NodeNotReady` after the 4 minutes
  15 seconds below unless the subscription comes up.
- the subscription is not active within 4 minutes 15 seconds, the time matter.js allows a CASE connection while
  commissioning: `NodeNotReady` (3)
- the node is removed while waiting: `NodeNotExists` (5)
- the server shuts down while waiting: `UnknownError` (0)

It also fails with `NodeNotReady` (3) when `disable_auto_subscription` switches the node off while it waits; the
node then stays switched off, also when a `resync_icd` for the node runs at the same time. A `resync_icd` while it
waits does not make it fail, unless switching the subscription back on fails; then it fails with `NodeNotReady` (3)
at once and the node stays switched off. Send `disable_auto_subscription` to switch a node off again after a failure.
`disable_auto_subscription` returns `null` once the server's subscription is closed in the server. A node whose
device cannot be reached becomes unavailable as without `--disable-auto-subscription`.

The server's subscription is made with KeepSubscriptions `false`, so it ends every subscription opened with
`subscribe` to that node once its Subscribe request goes out, which is before a successful `enable_auto_subscription`
returns and, after a failed one, can be much later; each arrives as `subscription_ended` at its connection. While the
node's auto subscription is on, `subscribe` for it fails with `InvalidArguments`, also when it was enabled while the
`subscribe` was in progress. Do not send `enable_auto_subscription` while a `subscribe` for the same node with
`keep_subscriptions` `false` (the default) is still in progress: if that `subscribe` reaches the device after the
server's Subscribe request, the device can end the server's subscription, which the server then treats as active until
it times out. `disable_auto_subscription` ends the server's subscription; as with `unsubscribe`, the device ends it at
its next report.

### Commands

**device_command** - Send a command to a device. Identical commands (same node, endpoint, cluster, command, payload, `timed_request_timeout_ms` and `interaction_timeout_ms`) sent in parallel on the same connection are sent to the device once and share the result; commands from different connections are always sent separately.

```json
{
  "message_id": "1",
  "command": "device_command",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "cluster_id": 6,
    "command_name": "on",
    "payload": {}
  }
}
```

Command with parameters (e.g., move to level):
```json
{
  "message_id": "1",
  "command": "device_command",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "cluster_id": 8,
    "command_name": "moveToLevelWithOnOff",
    "payload": {
      "level": 128,
      "transitionTime": 10
    }
  }
}
```

Optional parameters:
- `response_type`: Client SDK type hint (currently ignored by the server)
- `timed_request_timeout_ms`: Timeout for timed interactions (required for some commands like door lock), an integer from 0 to 65535; otherwise the request fails with `InvalidArguments`. 0 counts as not given: no timed request, unless the command requires one
- `interaction_timeout_ms`: Time in milliseconds the device may take to process the command, an integer from 0 to 2^53-1; otherwise the request fails with `InvalidArguments`. Over UDP it replaces the default expected processing time of 2 seconds in the response timeout; over TCP and BLE the response timeout is the larger of 30 seconds and this value, plus 5 seconds

A `node_id` in the Group Node ID range multicasts the command to the group. `endpoint_id` must then be
absent or `null`, because a groupcast carries no endpoint: each node's own group table decides which of
its endpoints the command reaches. The response is `null`: a group invoke is sent with the response
suppressed, so no node answers. `timed_request_timeout_ms` and `interaction_timeout_ms` are both refused
for a group — there is no response to wait for — and so is a command the specification requires to be
invoked as a timed request, which a groupcast cannot carry.

Whether a groupcast leaves this server also depends on a group key set existing for the group on the
controller's fabric. This server has no command to provision one yet, so a groupcast to a group that was
never keyed fails with error 0 and a message naming the group.

**batched_device_commands** *(schema 14+)* - Send several commands to one node in a single InvokeRequest

```json
{
  "message_id": "1",
  "command": "batched_device_commands",
  "args": {
    "node_id": 1,
    "commands": [
      { "endpoint_id": 1, "cluster_id": 6, "command_name": "On", "payload": {} },
      { "endpoint_id": 2, "cluster_id": 6, "command_name": "Toggle" }
    ],
    "timed_request_timeout_ms": 500,
    "interaction_timeout_ms": 3000
  }
}
```

The commands go to the device in one InvokeRequest, in the given order, each with its own CommandRef (a batch of one
command carries none, as the spec allows). The request is never split and never combined with other commands, and
identical batches are not de-duplicated. Each command takes
the fields of `device_command`; `payload` may be left out. `timed_request_timeout_ms` (0 to 65535, 0 counts as not given)
sends one Timed Request for the whole batch; without it, the batch is timed only when one of its commands requires it.
`interaction_timeout_ms` is the time the device may take to process the batch, as in `device_command`.

Refused with `InvalidArguments` before anything is sent: an empty or missing `commands` list, a command with missing or
wrongly typed fields, a command the node's endpoint or the server's model does not have, a payload matter.js cannot
encode, more commands than the node accepts per invoke (its MaxPathsPerInvoke, or 1 when the node reports none; the
message names the limit), an invalid timeout, a Group Node ID, and a WebRTC Transport Provider command, which the
server tracks per session (send it with `device_command` or `send_webrtc_provider_command`).

Response: one entry per command, in request order, with the Matter status (`0` for success), the cluster-specific
status when the device sent one, and the command's response payload when it has one. A command the device did not
answer has status `NO_COMMAND_RESPONSE` (0xCC). One command failing does not fail the request; a transport, session or
timeout failure, or a response payload matter.js cannot decode, fails the whole request with the usual error.

```json
[{ "status": 0 }, { "status": 1, "cluster_status": 3 }]
```

### Node Management

**interview_node** - Re-interview a node (refresh its data)

```json
{
  "message_id": "1",
  "command": "interview_node",
  "args": {
    "node_id": 1
  }
}
```

**ping_node** - Ping a node to check connectivity

```json
{
  "message_id": "1",
  "command": "ping_node",
  "args": {
    "node_id": 1,
    "attempts": 3
  }
}
```

**get_node_ip_addresses** - Get IP addresses for a node

```json
{
  "message_id": "1",
  "command": "get_node_ip_addresses",
  "args": {
    "node_id": 1,
    "prefer_cache": false,
    "scoped": false
  }
}
```

**remove_node** - Remove/decommission a node

```json
{
  "message_id": "1",
  "command": "remove_node",
  "args": {
    "node_id": 1
  }
}
```

### Fabric Management

**get_matter_fabrics** - Get all fabrics on a node

```json
{
  "message_id": "1",
  "command": "get_matter_fabrics",
  "args": {
    "node_id": 1
  }
}
```

**remove_matter_fabric** - Remove a fabric from a node

```json
{
  "message_id": "1",
  "command": "remove_matter_fabric",
  "args": {
    "node_id": 1,
    "fabric_index": 2
  }
}
```

### ACL and Bindings

**set_acl_entry** - Set ACL entries on a node

Replaces the ACL entries for the controller's fabric on the target node. The entries carry no fabric index: the node
assigns the controller's fabric, and the entries of other fabrics stay on the node. While the controller's fabric
index on the node is not known yet, the call answers `Status` `135` (CONSTRAINT_ERROR).

```json
{
  "message_id": "1",
  "command": "set_acl_entry",
  "args": {
    "node_id": 1,
    "entry": [
      {
        "privilege": 5,
        "auth_mode": 2,
        "subjects": [112233],
        "targets": null
      }
    ]
  }
}
```

Entry fields:
- `privilege`: 1=View, 3=Operate, 4=Manage, 5=Administer
- `auth_mode`: 1=PASE, 2=CASE, 3=Group
- `subjects`: Array of NodeIds or GroupIds (or null)
- `targets`: Optional target restrictions (or null) - each target has `cluster`, `endpoint`, `device_type` fields

Response: one entry, `[{ "path": { "endpoint_id": 0, "cluster_id": 31, "attribute_id": 0 }, "status": 0 }]`, with the
status the node answered. Every call sends the write to the node, also when the entries equal the current ones. A
subject that names the node itself is left out, because a node always has access to itself.

**set_node_binding** - Set bindings on a node endpoint

```json
{
  "message_id": "1",
  "command": "set_node_binding",
  "args": {
    "node_id": 1,
    "endpoint": 1,
    "bindings": [
      {
        "node": 2,
        "endpoint": 1,
        "cluster": 6
      }
    ]
  }
}
```

Replaces the bindings for the controller's fabric on `endpoint`, like `set_acl_entry` does for the ACL, and answers
`Status` `135` the same way while the controller's fabric index on the node is not known yet.

Response: one entry for the Binding attribute of `endpoint`, with the status the node answered. Every call sends the
write to the node, also when the bindings equal the current ones.

### Firmware Updates

**check_node_update** - Check for available firmware updates

```json
{
  "message_id": "1",
  "command": "check_node_update",
  "args": {
    "node_id": 1
  }
}
```

**update_node** - Apply a firmware update

Fails with `UpdateError` (11) when the device cannot take the update: it already runs this or a newer version, it
transfers another update right now, or it does not support OTA updates.

```json
{
  "message_id": "1",
  "command": "update_node",
  "args": {
    "node_id": 1,
    "software_version": 2
  }
}
```

**initiate_ota_upload** *(schema 13+)* - Reserve an id for uploading a local `.ota` firmware file

Returns an `upload_id` that must be POSTed to `/ota-upload/<upload_id>` (see HTTP Endpoints
below) within `expires_in` seconds, from the same client that reserved it. Reserving an id also
claims one of the server's limited in-flight upload slots, so a client must follow through or let
the reservation expire before retrying. Requires OTA support to be enabled (no `--disable-ota`) and
`--enable-test-net-dcl`, because the OTA provider only serves local images while test images are allowed.

```json
{
  "message_id": "1",
  "command": "initiate_ota_upload",
  "args": {}
}
```

```json
{
  "upload_id": "3f9a1c2e8b7d4a10f6c9e0b2d4a17853",
  "expires_in": 60,
  "max_size": 67108864
}
```

### ICD Management

Manage this controller's Intermittently Connected Device (ICD) Check-In registration with a peer node.
Read the details about ICD devices and consequences of changing the ICD mode carefully before applying any changes.

**get_icd_state** - Get ICD state for a node

```json
{
  "message_id": "1",
  "command": "get_icd_state",
  "args": {
    "node_id": 1
  }
}
```

Response (`IcdStateData`):

```json
{
  "supported": true,
  "lit_supported": true,
  "registered": true,
  "operating_mode": "LIT",
  "awake": false,
  "available": true,
  "next_expected_checkin": 1735689600000
}
```

If the node has no ICD Management cluster, `supported` is `false` and all other fields are `false`/`null`.

**register_icd** - Register this controller as an ICD Check-In client

```json
{
  "message_id": "1",
  "command": "register_icd",
  "args": {
    "node_id": 1,
    "allow_multi_admin": false,
    "ignored_vendors": [4874]
  }
}
```

Response: `IcdStateData` (see `get_icd_state`).

Fails with error code `100 IcdMultiAdmin` if the peer has other-vendor administrators and `allow_multi_admin` is not set.

**unregister_icd** - Drop this controller's ICD Check-In registration

If other ecosystems are still registered the device might stay in the LIT mode, and connecting to the device might take a long time, and the server might automatically re-register after the next connection.

```json
{
  "message_id": "1",
  "command": "unregister_icd",
  "args": {
    "node_id": 1,
    "force": false
  }
}
```

Response: `IcdStateData` (see `get_icd_state`). `force` skips the peer round-trip (for an unreachable peer) and only clears local state.

**resync_icd** - Drop the local ICD registration and reconnect

This should be the last resort to try to get an ICD device in LIT mode connected again. Before doing this try to restart the device. It can take up to the "maximum IdleMode Time" of the device before it reconnects.

```json
{
  "message_id": "1",
  "command": "resync_icd",
  "args": {
    "node_id": 1
  }
}
```

A LIT peer re-registers automatically once the server's own subscription to it is active. With
`--disable-auto-subscription` the server only drops the local registration and does not reconnect, unless
`enable_auto_subscription` switched the server's own subscription to the node on. For a node without it, the device
registers again once `enable_auto_subscription` makes that subscription active; `register_icd` fails until then. A
subscription opened with `subscribe` does not count.

### Camera Streaming (schema 14+)

The camera API is a convenience API: seven `camera_*` commands and two events, `camera_session_ended` and `camera_stream_evicted` (see [Server Events](#server-events)). It manages the camera's streams for the client — allocation, reuse, eviction and release — and handles the WebRTC session. The server computes the `VideoStreamAllocate` envelope, works through the device's rejections and tracks each WebRTC session.

The official Matter commands stay available for a client that wants to do this work itself: `send_webrtc_provider_command` (below) for the WebRTC Provider commands, and `device_command` with the cluster's own commands.

Each command below starts with the **minimal request** — the arguments it needs and what it gives back when nothing else is stated. Where a command has optional arguments, a **More control** part follows with a table of them. The detailed rules come last, under a **details** heading. A client that only needs the minimal request can stop reading a command at its details heading.

#### Typical flow

1. *(Optional)* `camera_get_capabilities`: check `features` and `privacy`, and see which codecs the camera states and what is already allocated on it.
2. Register a handler for the `webrtc_callback` event **before** the next step. The handler matches the session's events by the `client_session_key` you choose in the next step (see **A key of your own** under [camera_start_stream](#camera_start_stream)).
3. `camera_start_stream` with `stream_usage`, your SDP offer in `sdp` and your own name for the session in `client_session_key`. The server picks or allocates the streams and sends `ProvideOffer`. The response names the session in `webrtc_session_id`.
4. Complete the WebRTC connection. Apply the camera's `answer` from `webrtc_callback`, add the camera's candidates from its `ice_candidates` events, and send your own with `camera_provide_ice_candidates` and the key, without waiting for the response. If you sent no `sdp`, the camera sends an `offer` event instead, and you answer it with `camera_provide_answer`.
5. `camera_stop_stream` with the key ends the session, also while `camera_start_stream` is still running. The streams stay allocated, so the next `camera_start_stream` can reuse them without a new allocation.
6. *(Optional)* `camera_release_stream` frees a stream you no longer need.

`camera_snapshot` stands on its own: it needs no session and no signalling.

#### Drive a session with the camera commands only

**A session opened with `camera_start_stream` is driven with the `camera_*` commands until it ends:**

- `camera_provide_answer` and `camera_provide_ice_candidates` send the client's half of the signalling.
- `camera_stop_stream` ends the session.

Do not use `send_webrtc_provider_command` or `device_command` `EndSession` for such a session. The server keeps a record of each session it opens — which connection receives its signalling, which streams it holds, and that it is ended exactly once — and only the `camera_*` commands keep that record correct.

- Each of these commands takes `node_id`, `endpoint_id` and `webrtc_session_id` in the spelling the rest of this API uses. `camera_provide_ice_candidates` and `camera_stop_stream` take the session's `client_session_key` in place of the id. A client never needs a cluster field name or the raw route in the middle of a session.
- One exception: a re-offer. An ICE restart, or a change to the tracks of a live session, goes through `send_webrtc_provider_command` with `ProvideOffer`, because `camera_start_stream` always opens a new session (see **Re-offers** under `camera_start_stream`). The session stays the server's for teardown.
- `device_command` `EndSession` still drops the server's records for the session (see `camera_stop_stream`). But it does not share the one `EndSession` the other paths send, and if the camera no longer holds the session it fails with the camera's error instead of returning `ended: false`.

#### camera_get_capabilities

Report what the camera states, and what is allocated on it. It allocates nothing. It takes only `node_id` and `endpoint_id`.

```json
{
  "message_id": "1",
  "command": "camera_get_capabilities",
  "args": {
    "node_id": 1,
    "endpoint_id": 1
  }
}
```

The response has:

- `features` and `privacy`: what the camera can do, and whether it will do it right now.
- Four capability groups: `video`, `audio`, `snapshot`, `limits`.
- `allocated` and `sessions`: what is on the camera now.

Optional fields are absent when the camera states nothing for them. The values a later request can send back are listed under [Names](#names).

##### camera_get_capabilities details

`features` is an array of the AVSM features the camera advertises in its `FeatureMap`, spelled as the specification's Feature column spells them: `Audio`, `Video`, `Snapshot`, `Privacy`, `Speaker`, `ImageControl`, `Watermark`, `OnScreenDisplay`, `LocalStorage`, `HighDynamicRange`, `NightVision`. Read this list instead of the cluster's `FeatureMap`.

- The list is in the specification's own bit order.
- A name missing from it is a kind of stream the camera does not have at all. An audio doorbell advertises `Audio` without `Video`, and its `VideoStreamAllocate` answers `UnsupportedCommand`.
- The key is **absent** while the camera has not reported its `FeatureMap`. That is not a camera that advertises nothing: at least one of `Audio`, `Video` and `Snapshot` is mandatory (§11.2.5), so a list that could not be complete is left out instead of reported short. A present list is the complete set.
- The server gates nothing on an unreported map: such a camera gets the request and answers for itself. `hdr_capable` comes from the same map, so it reads `false` in that window.
- On a camera that does not advertise a feature, `camera_start_stream` answers a **demanded** video or audio track with error 102, `reason: "feature"`, naming it in `feature`. A track the caller **left to the server** resolves to absent instead, so a caller that states no `video` key gets an audio-only session from such a camera, not an error.
- `camera_snapshot` is refused the same way on a camera that does not advertise `Snapshot`, before any capability is tried.

`privacy` reports the camera's privacy switches, which are what a camera entity's on/off state is:

| Field | Type | Meaning |
|---|---|---|
| `hard_mode_on` | boolean, optional | `HardPrivacyModeOn` (§11.2.7.22): the physical switch. Blocks every session and every snapshot |
| `soft_livestream_mode_enabled` | boolean, optional | `SoftLivestreamPrivacyModeEnabled` (§11.2.7.21). Blocks a session of stream usage `LiveView`, and every snapshot |
| `soft_recording_mode_enabled` | boolean, optional | `SoftRecordingPrivacyModeEnabled` (§11.2.7.20). Blocks a session of stream usage `Recording` or `Analysis` |

- A field is absent when the camera states no such switch. The two soft switches are gated on the `Privacy` feature and `hard_mode_on` is optional on its own, so absence means there is no switch, never that the switch is off.
- While a switch that covers the call is on, `camera_start_stream` and `camera_snapshot` fail with error 106 naming it. `camera_get_capabilities` keeps answering, because this report is how a client learns why.
- The two soft switches are writable (§11.2.7.20, §11.2.7.21). This API has no command for that; use `write_attribute` on the AV Stream Management cluster to turn one off.

`video`:

| Field | Type | Meaning |
|---|---|---|
| `sensor` | resolution, optional | Sensor size |
| `min_viewport` | resolution, optional | Smallest viewport the camera states |
| `max_fps` | number, optional | Frame-rate ceiling |
| `max_hdr_fps` | number, optional | Frame-rate ceiling in HDR |
| `hdr_capable` | boolean, optional | Whether the camera can encode HDR |
| `rate_distortion_points` | array | `{ codec, resolution, min_bit_rate }` per entry: the bit rate a codec needs at a resolution |
| `codecs` | array of names | The distinct codecs found in `rate_distortion_points` |

There is no resolution list, because the camera does not state one. `codecs` is derived from `rate_distortion_points`, so a camera that states no trade-off point reports an **empty** list. That is what the camera says, not a statement that it can encode nothing: `camera_start_stream` then accepts any of `H264`, `H265`, `H266` and `AV1` and lets the device answer.

`audio`:

| Field | Type | Meaning |
|---|---|---|
| `codecs` | array of names | Microphone codecs |
| `channels` | number, optional | Largest channel count the camera accepts |
| `sample_rates` | array of numbers | Sample rates the camera accepts |
| `bit_depths` | array of numbers | Bit depths the camera accepts |
| `two_way_talk_support` | name, optional | `NotSupported`, `HalfDuplex` or `FullDuplex` |

`snapshot.capabilities` is an array of `{ resolution, max_frame_rate, image_codec, requires_encoded_pixels, requires_hardware_encoder }`. A capability takes one of the camera's encoders only when both flags are true. `requires_hardware_encoder` is always present as a boolean: the underlying Matter field is optional, and a camera that leaves it unstated is reported as `false`.

`limits`:

| Field | Type | Meaning |
|---|---|---|
| `max_encoded_pixel_rate` | number, optional | Pixel-rate budget across all streams |
| `max_concurrent_encoders` | number, optional | How many encoders the camera has |
| `max_network_bandwidth` | number, optional | Bits per second; the server caps a stream's `max_bit_rate` at it |
| `supported_stream_usages` | array of names | Usages the camera accepts |
| `stream_usage_priorities` | array of names | The camera's own ordering of them |

`allocated` lists what is on the camera now, per kind:

| Group | Fields |
|---|---|
| `allocated.video[]` | `video_stream_id`, `stream_usage`, `video_codec`, `min_resolution`, `max_resolution`, `min_frame_rate`, `max_frame_rate`, `min_bit_rate`, `max_bit_rate`, `reference_count`, `allocated_by_server`, `watermark_enabled`, `osd_enabled` |
| `allocated.audio[]` | `audio_stream_id`, `stream_usage`, `audio_codec`, `channel_count`, `sample_rate`, `bit_rate`, `bit_depth`, `reference_count`, `allocated_by_server` |
| `allocated.snapshot[]` | `snapshot_stream_id`, `image_codec`, `min_resolution`, `max_resolution`, `reference_count`, `allocated_by_server`, `frame_rate`, `encoded_pixels`, `hardware_encoder`, `watermark_enabled`, `osd_enabled` |

- `reference_count` is the device's own count of listeners.
- `allocated_by_server` says this server allocated the stream during its current run. When the server must make room, it frees its own idle streams before another controller's of the same kind; for a snapshot stream it also requires the camera's report to match what it asked for. It never protects a stream from being freed. It is not a precondition for `camera_release_stream`, and it is `false` again after a server restart. It is this server's own record, not something the camera confirms. A camera that reports its allocations late, or never, can reuse a stream id this server still has recorded as its own. The flag is then `true` for a stream another controller allocated.
- `encoded_pixels` on a snapshot stream is the camera's statement that the stream counts towards `max_encoded_pixel_rate` (spec §11.2.6.13.8). It reserves `max_resolution` times `frame_rate` of that budget. The server subtracts those reservations, and every allocated video stream's `max_resolution` times `max_frame_rate`, from `max_encoded_pixel_rate` before it asks for a video stream (see **The encoder budget** under `camera_start_stream`). A client doing its own budgeting can compute the same figure.
- `hardware_encoder` on a snapshot stream is the camera's statement that the stream uses one of its `max_concurrent_encoders`. Such a stream holds that encoder for as long as it exists, whatever its `reference_count` says. It is what a client releases when `camera_start_stream` or `camera_snapshot` answers error 103, and error 103's `allocated` names it for that reason. The server counts it when choosing a snapshot capability, and `camera_start_stream` may take it under the rules in **Making room** under `camera_start_stream`.
- `watermark_enabled` and `osd_enabled` are the camera's statement of which overlays it draws on that stream: a manufacturer watermark (spec §11.2.5.7), and text such as date, time and device name (spec §11.2.5.8). Both are always present as booleans. `false` means the camera states no such overlay for that stream; a camera advertising neither `Watermark` nor `OnScreenDisplay` in `features` states that for every stream, since it has none to draw. How these flags affect reuse is described under **The overlays** in `camera_start_stream`. For a snapshot stream this field is the final answer, not the request. At a capability whose `requires_hardware_encoder` is false, the camera may ignore what `camera_snapshot` asked for and copy the source video stream's setting (spec §11.2.8.8.6). Read the result here; do not assume the request was honoured.

`sessions` lists the WebRTC sessions the camera itself holds, read from its `CurrentSessions` attribute:

| Group | Fields |
|---|---|
| `sessions[]` | `webrtc_session_id`, `peer_node_id`, `peer_endpoint_id`, `stream_usage`, `video_stream_ids`, `audio_stream_ids`, `established_by_this_server` |

- This list, not this server's own tracking, is what holds a `reference_count` above zero.
- It is the only place to learn a session id after this server restarted. The server tracks sessions in memory, so a restart loses them, while the camera keeps holding them. Only `EndSession` decrements a stream's reference count. The server therefore ends such leftover sessions itself (see **Leftover sessions** under `camera_stop_stream`), so after a restart this list shows them until a later report from the camera no longer lists them.
- A session listed here can be ended with `camera_stop_stream` whether or not this server established it in its current run. The stream it pins can then be released.
- The attribute is fabric-sensitive, so only sessions on this server's own fabric appear.
- Within the fabric, `established_by_this_server` says the camera recorded this server as the session's peer. That is exactly when `camera_stop_stream` can end it: a camera answers `NOT_FOUND` for any other peer's session.
- A session another controller on the fabric holds is still listed, because it explains a reference count this server cannot free.

#### camera_start_stream

Allocate or reuse a stream and open a WebRTC session on it.

##### Minimal request

Required: `node_id`, `endpoint_id` and `stream_usage` — the same data the Matter `ProvideOffer` command takes, without the stream ids: the server chooses those. `stream_usage` is `LiveView`, `Recording` or `Analysis` (not `Internal`). Send your SDP offer in `sdp` as well: without it the server sends `SolicitOffer` and the camera writes the offer (see below).

```json
{
  "message_id": "1",
  "command": "camera_start_stream",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "stream_usage": "LiveView",
    "sdp": "v=0\r\n..."
  }
}
```

What the client gets: the best video stream the camera can serve, within what the offer can decode and within the camera's free encoder capacity, and an audio stream if one can be served.

- **Video.** The codec is the first one the camera states that the offer can decode. The resolution goes up to the sensor size, cut to the decode ceiling in the offer's `a=fmtp` lines. A browser's offer (H.264 level 3.1) therefore gets at most 1280x720, unless the caller states `max_resolution`. The frame rate is one value, not a range: 30 fps, or lower when the offer cannot decode 30 at that size or `max_fps` is lower. A caller-stated `max_frame_rate` replaces the 30 and allows up to `max_fps`; a `min_frame_rate` above 30 raises it. Cameras accept frame rates they cannot deliver: a tested camera accepted 640x480 at 90 fps and sent black video. The bit rate starts at 8000000 bit/s, or lower when the offer's bit-rate ceiling (`max-br`, or the level's) or the camera's `max_network_bandwidth` is lower. `max_network_bandwidth` is the network link's capacity, not what the encoder serves, so it never raises the start. A caller-stated `max_bit_rate` or `min_bit_rate` can. The key frame interval is 4000 ms. No overlay is asked for.
- **Retries.** A camera can refuse a request that is inside every limit it publishes. The server then retries with smaller requests (see **Retries** below).
- **Capacity.** A stream already on the camera that fits is reused. A new stream is sized to the camera's free encoder capacity, giving up frame size before frame rate. When the camera reports it is full, the server may deallocate a stream nothing references, possibly another controller's (`allow_eviction`, below). When streams the server cannot free already hold every encoder the camera states (`MaxConcurrentEncoders`), the server asks once, for its best request only, since only a stream the camera already has can match it. If the camera refuses, the server hands out the best existing stream within the caller's bounds as `degraded`, or fails with error 103 (no capacity), also when the camera refused that request as unservable.
- **Audio.** The first microphone codec the offer can receive, with the camera's largest channel count, its highest sample rate and bit depth, and 64000 bit/s. If no audio stream can be served, `audio` is `null` and the session still opens.
- **Without `sdp`.** The server sends `SolicitOffer`. No offer bounds the stream, so only the camera and its encoder capacity do. The camera's offer arrives as a `webrtc_callback` `offer` event; answer it with `camera_provide_answer`.

**Response:** `{ webrtc_session_id, mode, video, audio, talkback }`. `mode` is `"provide_offer"` or `"solicit_offer"`. Each of `video` and `audio` is the stream the session carries, with `stream_id`, `codec` and the allocated values, or `null` (all fields are listed under **Response fields** below). `talkback` says whether the server expects the camera to play the client's audio: it needs `talkback: true`, an offer that sends audio, a camera that states it can talk back and an audio stream in the session (see **Response fields** below).

**Signalling.** The camera's half of the signalling arrives on the `webrtc_callback` ([Server Events](#server-events)) event. For a session opened with this command it reaches the connection that opened it and no other. `mode` says what the client owes next:

- After `"provide_offer"` the camera answers with an `answer` event, and the client only trickles candidates with `camera_provide_ice_candidates`.
- After `"solicit_offer"` the camera sends an `offer` event, and the client owes the SDP answer through `camera_provide_answer`.

**Signalling arrives after this response.** The camera can send its `answer`, `offer`, ICE candidates or `end` while `camera_start_stream` is still in flight. The server holds these `webrtc_callback` events of the new session, and a `camera_session_ended` for it, and sends them right after the response, in the order they arrived. So the response carrying `webrtc_session_id` reaches the connection before the first event of its session. A client library that handles several frames of one socket read without yielding (Node's `ws`, possibly others) must record the id while it handles the response, not after the caller's `await` resumes. On an error response the held events are discarded: the server sends `EndSession` for the session before it answers with the error, and the client never learned its id. Events of every other session, and events on other connections, are not held. `send_webrtc_provider_command` holds the `webrtc_callback` events of a session its `ProvideOffer` or `SolicitOffer` opens the same way, on the connection that sent it. The answer to a re-offer is not held: it can arrive before or after that command's response.

**A key of your own.** `client_session_key` is a string of 1 to 128 characters the client chooses. With it, the client never has to learn the id before it can act on the session:

- Every `webrtc_callback` and `camera_session_ended` event of the session carries it as `client_session_key`. A handler can match events by the key, so it does not matter whether the client library dispatches an event before or after the code that awaits the response runs.
- `camera_provide_ice_candidates` and `camera_stop_stream` take it in place of `webrtc_session_id`, also while this command is still running. Candidates sent that early are queued and sent to the camera right after this response; `camera_stop_stream` cancels the start (see those commands).
- The key is scoped to the connection. Events of the session reach only the connection that started it, and only that connection can name the session by the key. Two connections may use the same key.
- A key already in use on the connection, by a session that is starting or open on any camera, is refused with error 8, because events and commands naming it would be ambiguous. The key is free again once its session ended, or once its `camera_start_stream` failed.
- A re-offer through `send_webrtc_provider_command` keeps the session's key. A session the camera gave a reused id belongs to the new start, so its events carry the new start's key, never the old one.
- Without a key, the events carry none, and commands name the session by its id. Sessions opened on the raw `send_webrtc_provider_command` route never have a key.

##### More control

Every optional argument, stated or not:

| Argument | Type | What it controls |
|---|---|---|
| `sdp` | string, optional | The offer; absent means `SolicitOffer`. Its media sections decide which tracks can be carried, and its `a=fmtp` lines bound the stream. See **The offer's media sections** and **The offer's decode ceiling** below |
| `video` | object or `false` | Left out: the server decides. An object of range hints: hard bounds the stream must meet. `false`: no video track |
| `audio` | object or `false` | Left out: the server decides. An object of exact-value hints: hard requirements. `false`: no audio track |
| `ice_servers` | array of objects, optional | ICE servers for the session; limits below |
| `ice_transport_policy` | string, optional | Passed to the WebRTC session setup unchanged. Length 1 to 16: `ProvideOffer`'s `ICETransportPolicy` field states the ceiling of 16, and this server refuses an empty string. Anything else is error 8 before the camera is asked |
| `metadata_enabled` | boolean, optional | Passed to the WebRTC session setup; absent is `false` |
| `allow_eviction` | boolean, optional | Whether the server may deallocate a stream nothing references to serve this request. Absent is `true`; `false` skips that step. See **Making room** below |
| `talkback` | boolean, optional | Whether the offer may ask the camera to play the client's audio. Absent is `false`: the server makes the offer's audio sections not send. `true` requires `sdp`. See **The offer's media sections** below |
| `client_session_key` | string, optional | The client's own name for the session, 1 to 128 characters, unique among the connection's starting and open sessions. See **A key of your own** above |

`video` hints are **ranges**:

| Key | What it controls |
|---|---|
| `codecs` | Acceptable codecs, in order of preference. The caller's order wins over the camera's |
| `min_resolution`, `max_resolution` | Frame-size floor and ceiling. A `max_resolution` above the offer's frame size raises that limit, see **The offer's decode ceiling** below. A stated `max_resolution` is also the size reuse aims for: a smaller existing stream is not reused (see **The encoder budget**) |
| `min_frame_rate`, `max_frame_rate` | Frame-rate floor and ceiling. The server still asks for one frame rate, the highest these allow; the floor is how low a retry or the encoder budget may go. Without `max_frame_rate` the ceiling is 30, or `min_frame_rate` if higher |
| `min_bit_rate`, `max_bit_rate` | Bit-rate floor and ceiling |
| `watermark_enabled`, `osd_enabled` | Whether the camera burns in its watermark or a date/time/name banner. See **The overlays** below |

`audio` hints are **exact values**, not ranges:

| Key | What it controls |
|---|---|
| `codecs` | Acceptable codecs |
| `channel_count` | Channel count, at most `audio.channels` from `camera_get_capabilities` |
| `sample_rate` | Sample rate, one of `audio.sample_rates` |
| `bit_rate` | Bit rate |

A request using most of them:

```json
{
  "message_id": "1",
  "command": "camera_start_stream",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "stream_usage": "LiveView",
    "sdp": "v=0\r\n...",
    "video": { "codecs": ["H264"], "max_resolution": { "width": 1920, "height": 1080 } },
    "audio": false,
    "ice_servers": [{ "urls": "stun:stun.example.org:3478" }],
    "ice_transport_policy": "all",
    "metadata_enabled": false,
    "allow_eviction": true
  }
}
```

The server never goes outside a limit the caller sets, and never swaps a codec. If no stream fits the stated limits, the call fails with error 102. `min_resolution == max_resolution` pins an exact value and reserves that capacity against every other client sharing the camera (spec §11.2.1.2.2). Leave a bound unset unless you need an exact value.

##### camera_start_stream details

**Track statements.** `video` and `audio` each make one of three statements, and both keys work the same way:

- **Present with an object** (`{}` included) asks for the track. If it cannot be resolved, the call fails with the error that says why; the response never answers `null` for it.
- **`false`** declines the track.
- **Left out** leaves the track to the server. `audio` then reports `null` for any reason no audio stream could be resolved. `video` reports `null` only when the camera does not advertise `Video` (see `features`), when the offer rejects the video section or states a direction that will not receive it (`a=sendonly`, `a=inactive`), or when the offer carries no video section at all. A camera that refuses a video allocation still fails the call, since video is what the session is for.

A track that was asked for and could not be resolved fails with:

- error 102 when the camera, the offer or the request rules the track out; `reason` says which;
- error 103 when the camera refused the allocation for lack of capacity, or when every encoder is held by streams the server cannot free (see **Capacity**);
- error 7 (`SDKStackError`) when the device accepts the allocation but never returns a stream id;
- error 0 (`UnknownError`) for a device status the allocation ladder does not recognize — anything other than `DynamicConstraintError`, `ResourceExhausted` or `ConstraintError`.

A request that leaves nothing for the offer to carry fails with error 102, `reason: "no_media"`, no `track`, and `device` and `requested` both empty; no offer with neither track is sent. That happens when:

- `video: false` and `audio: false` are both stated;
- one track is declined and the other was left to the server and could not be resolved. No microphone, no codec match, a section the offer rejects or will not receive, and a refused allocate all end there the same way.

A track the caller *asked for* that the offer refuses is `reason: "offer"` instead, naming the track. Asking for at least one track succeeds with everything else about the request unchanged.

**Hints.** The keys are listed under **More control** above.

- Any other key under either object is refused with error 8. A range hint sent at the top level instead of under `video` is refused as an unknown argument, not dropped.
- Every numeric hint must be a positive integer, the same rule a resolution's `width` and `height` follow. A negative, zero, fractional, `NaN` or infinite value is refused with error 8.
- Each is bounded by the range of the cluster field it becomes: `channel_count` 1 to 8, `min_frame_rate` and `max_frame_rate` 1 to 65535, `min_bit_rate`, `max_bit_rate`, `bit_rate` and `sample_rate` 1 to 4294967295. A value outside its range is refused with error 8 naming the field and both ends of it.
- `channel_count` has two different refusals: above 8 it is error 8; within 8 but above the `audio.channels` the camera reports it is error 102.
- A floor above its own ceiling — `min_bit_rate` above `max_bit_rate`, `min_frame_rate` above `max_frame_rate` — is a relation between two arguments, not a bound on one value. It passes these checks, and the camera refuses it.

**`ice_servers`:**

- The list takes 0 to 10 entries, the ceiling `ProvideOffer`'s `ICEServers` field states. This is separate from the URL limit per entry, so a client combining several TURN providers is refused with error 8 above ten of them.
- Each entry is `{ urls, username?, credential?, caid? }`.
- `urls` is one URL string or a list of 1 to 10 URLs, each 1 to 2000 characters.
- `username` is 1 to 508 characters, `credential` 1 to 512.
- `caid` is an integer 0 to 65534.
- The struct states the ceilings. The floor of one character is this server's: it refuses an empty string wherever the struct takes one.
- Any other key, an entry naming no URL, or a value past those limits is refused with error 8. The refusal names the field and both ends of its range.
- The server translates each entry into the cluster's `ICEServerStruct` (spec § 11.4.5.3), whose field is `URLs` and always a list.
- A camera refuses a `SolicitOffer` (spec § 11.5.6.1.10), and a `ProvideOffer` for a new session (`WebRTCSessionID` null, § 11.5.6.3.12), with a `turns:` or `stuns:` URL while its UTC time is not set. A re-offer is not checked. The server sends such an offer as it is. When the camera refuses it with `INVALID_IN_STATE`, the server pushes its time (the regular time sync, which also sets the time zone on a camera that supports it) and sends the same offer once more. The server cannot check the clock first: the subscribed `UTCTime` can be stale, because the attribute's changes are not reported (quality `C X`, table in § 11.17.8). An offer the camera accepts costs no extra request. A refused offer creates no session on the camera (§ 11.5.6.1.10, § 11.5.6.3.12), so the second offer cannot open a second one. If the push fails, or the second offer fails without a status from the camera, the client gets the camera's first refusal, as it would without this step. If the camera refuses the second offer, the client gets that refusal. For `camera_start_stream` either refusal becomes the privacy error 106 when a privacy switch covers it. This holds for `camera_start_stream` and for `send_webrtc_provider_command` with `ProvideOffer` or `SolicitOffer`.

**Debug-log masking:**

- In the offer, the `a=ice-ufrag` and `a=ice-pwd` values are masked in the server's debug log. Every other line of the offer is logged as sent.
- `username` and `credential` of each ICE server are masked in the server's debug log.
- The TypeScript client library masks the offer a `webrtc_callback` reports the same way in its console output, together with its `ice_servers` credentials.

**The offer's media sections.** Talkback is the camera playing audio the client sends. An audio section can send when it states `a=sendrecv` or `a=sendonly`, or states no direction: a session-level direction applies then (RFC 4566 §5), and without one the section is `sendrecv` (RFC 4566 §6). Browsers offer audio as `sendrecv` by default, so the server forwards such a section only when the client asks for talkback:

- `talkback` absent or `false`: before `ProvideOffer`, the server rewrites the direction of every audio section that can send. `a=sendrecv` becomes `a=recvonly`, and `a=sendonly` becomes `a=inactive`. A section stating no direction gets the new line added at its end. That overrides a session-level direction for that section only; the session-level line stays for the other sections. Nothing else in the offer changes.
- The client keeps its own local description. A camera that follows the rewritten direction answers a section the client offered `sendrecv` with `a=sendonly` or `a=inactive`, and a section the client offered `sendonly` with `a=inactive`. Each is a valid answer to the client's original section (RFC 3264 §6.1), so the client applies the answer unchanged.
- Some cameras answer `a=sendrecv` whatever was offered (the Matter SDK example camera does). Before the `answer` event, the server narrows the direction of each media section of the camera's answer to what the offer it sent allows (RFC 3264 §6.1). A section's direction is its own line, else the session-level line, else `sendrecv`; a narrowed section gets a direction line of its own. Such an answer reaches the client as `a=sendonly`, so the client's audio sender does not negotiate sending. This applies to answers for offers sent with `camera_start_stream` or `send_webrtc_provider_command` (re-offers included), not with `device_command`. The offer is kept only while the camera can still answer it: the server drops it when the camera refuses the offer, when the session cannot be tracked, and when the session ends.
- `talkback: true`: the offer goes to the camera unchanged. The call does not fail when the camera does not state `TwoWayTalkSupport` `HalfDuplex` or `FullDuplex` (the server logs it), or when no audio section can send, or when the session gets no audio stream. The response's `talkback` is `false` in these cases.
- Only `camera_start_stream` applies this. A re-offer through `send_webrtc_provider_command` goes to the camera as given (see **Re-offers** below), so a client that re-offers from its own `sendrecv` local description asks for talkback again.
- An audio section the client only sends on (`a=sendonly`) refuses the camera's audio, so such a section gets no audio stream, with or without `talkback`.
- An `sdp` with no section of a kind refuses that kind as well. The answer carries exactly the m-lines of the offer it answers (RFC 3264 §6), so there is nothing to send such a track in.
- Without `sdp` the camera writes the offer itself, and no kind is refused. The camera's offer and the client's answer through `camera_provide_answer` then decide talkback, and the server changes neither. `talkback: true` is refused with error 8 there, because the server cannot act on it; `talkback: false` is accepted. The response's `talkback` is always `false` for `mode: "solicit_offer"`.

**The offer's decode ceiling.** The offer's `a=fmtp` lines are read as the peer's decode ceiling, per codec, and every rung of the allocation is bound by them, raised by a larger `max_resolution` as described below. Both the explicit parameters and the codec's own level are read, each under that codec's own payload format:

- H.264: `profile-level-id` (mapped through ITU-T H.264 Table A-1 MaxFS / MaxMBPS / MaxBR), plus `max-fs` and `max-mbps` in macroblocks and `max-br` in units of 1000 bits per second (RFC 6184 §8.1). `max-fr` in frames per second is read on an H.264 record as well; RFC 6184 does not define it, it is the VP8 parameter of RFC 7741 §6.1.
- H.265: `level-id` (mapped through ITU-T H.265 Table A.8 MaxLumaPs and Table A.9 MaxLumaSr), plus `max-lps` and `max-lsr` in luma samples, `max-fps` in frames per 100 seconds and `max-br` in the same units (RFC 7798 §7.1).
- Where a record states both a level and an explicit parameter, the explicit one wins: both RFCs define it as signalling a capability at or above the level's.
- A name one codec defines is never read on another codec's record.
- The frame is counted in whole coding blocks, as the decoder counts it: 16x16 macroblocks for H.264, blocks of at least 8x8 samples for H.265.
- Every browser offers H.264 at level 3.1 with no `max-fs`, so an offer from a browser bounds the stream at 1280x720 for a 16:9 camera and at 1104x830 for a 4:3 camera.
- A `max_resolution` whose coded frame is larger than the offer's frame size limit (the level's, `max-fs` or `max-lps`) raises that limit to it, for every rung including reuse. The pixel rate limit rises in the same proportion, so the stated size keeps the frame rate the offer allows at its own frame size: 30 fps for H.264 level 3.1. Browsers usually decode larger frames than the level they offer, so a client that wants more than 1280x720 states the size it shows. A client that cannot decode the stated size gets no picture. The offer's frame rate (`max-fr`, `max-fps`) and bit rate limits are unchanged. A `max_resolution` within the offer's frame size changes nothing. The server logs at info level when it raises the limits. A codec whose level the server cannot read stays unselectable.
- A codec whose stated decode ceiling the server cannot read is not selectable for that session. That covers a level the tables do not map — a `profile-level-id` that is not three bytes of base16, or a level value the tables do not list — and a capability parameter whose value is not a whole number, such as `max-fs=8160px`. The parameter overrides the level, so the level does not bound the codec either, and treating the parameter as absent would leave the codec unbounded.
- If that leaves no codec the camera and the peer share, the call fails with error 102 and `reason: "level"`, instead of serving a stream with no bound held against it.
- A codec that states no level and no explicit parameter is unbounded by the offer. The RFC defaults for an absent level are not applied: H.264's is Baseline level 1, and inferring it would refuse offers no peer meant to restrict.

**The encoder budget.** `max_encoded_pixel_rate` (spec §11.2.7.2) minus what the camera's allocated streams reserve is the camera's free encoder capacity: `max_resolution` times `max_frame_rate` per video stream, plus the same for a snapshot stream whose `encoded_pixels` is set. The budget only chooses which request to send first: when a request costs more, the server sends the largest smaller size that fits, at the same frame rate, and a lower frame rate only when no size fits. When nothing fits, it sends the smallest size and lets the camera decide (spec §11.2.1.2.2), since the camera's own list of streams may be newer than the one the server has.

- No request goes below a floor the caller stated.
- The server takes a stream only after the camera itself answered `ResourceExhausted`, never on the budget alone.
- If the camera refuses a frame rate the budget chose, the server goes back to the higher rate and asks the camera.
- A stream already on the camera is never measured against the budget, because it already draws on it. It is reused when it is at least as fast as what a new stream could get within the budget. When the caller states `max_resolution`, it must also be at least as large. When no new stream fits the budget, any stream within the bounds is reused. Without `max_resolution` a smaller stream is reused.

**The rung order.** The server tries, in this order:

1. Reuse a stream the camera already produces, or one this server allocated that the camera has not reported yet.
2. Allocate inside the encoder budget.
3. Retry with a smaller range when the camera refuses one (see **Retries** below).
4. Take a stream nothing references and allocate again with the freed capacity (see **Making room** below).
5. Hand out an existing stream that meets every bound the caller stated, but not the range the server computed (`degraded`).

- `stream_usage` is not a bound. Rungs 1 and 5 take a stream allocated for any usage, for example a `Recording` stream for a `LiveView` session, as a camera may share one itself (see **Retries**). A stream of the caller's usage is taken first; among those, rung 1 prefers one already in use and rung 5 the largest. A new allocate asks for the caller's `stream_usage`, and the session keeps it, so the privacy switches act on the session's usage.
- Smaller ranges are tried before anything is taken: the range is the server's to give up, while an idle stream is somebody's reservation. Spec §11.2.1.1 asks commissioners to pre-allocate streams and keep them.
- Another controller's stream that rung 5 could hand out — one meeting every bound the caller stated — is never taken. Destroying it and then failing would cost its holder an id for a request that very stream would have served.
- This server's own idle streams can be taken, also one rung 5 could hand out, but those go last among its own (see **Making room** below). A WebSocket client that holds such a stream's id loses it and gets `camera_stream_evicted`. If the request then still finds no stream, the server allocates the taken stream again with the same range and usage, and hands it out with `degraded: true` and `provenance: "allocated"` under its new id. `evicted_stream_ids` still lists the old id. When that allocate fails, or the camera answers it with a stream it already had, the call fails as it would have without the taken stream (error 103, or 102).
- Once a stream has been taken, the server starts again from the best range the camera refused only for lack of capacity. Paying for capacity and not using it therefore cannot cost the caller picture size or frame rate.

**Retries.** Cameras accept a `VideoStreamAllocate` only when the whole requested range fits one of their internal stream profiles, and they do not publish all of a profile's limits. A tested camera, for example, refuses any frame rate range reaching below 30, any bit rate over 2 Mbit/s and any key frame interval other than 4000 ms, and its attributes state none of these. This is why the server always asks for one frame rate, never a range, and uses a key frame interval of 4000 ms. The spec recommends 4000 ms only for push transports; the value is used here because it is the only one this camera accepted.

- When the camera answers `DynamicConstraintError` (it cannot serve that range), the server gives up quality in this order: bit rate first (halved until it reaches the camera's minimum bit rate for that frame size, from the `rate_distortion_points` entry at or just below that size, or the lowest bit rate any entry states when the size is below every entry), then frame rate (halved up to two times), and frame size last (each side halved up to two times, with a stop at each `rate_distortion_points` size of the stream's codec that lies between the start and the second halving, is not larger than the start and not smaller than the request's minimum size on either side, since a camera may refuse every range whose maximum is not one of its sizes). A stream keeps its frame size longest, so a camera that serves its full size only at a lower frame rate gets the full size. After a smaller size, the frame rate starts again at the highest the frame rate ceiling and the offer allow at that size, and the bit rate goes on halving from where it was, down to the smaller size's minimum.
- When the camera answers `ResourceExhausted` (it has no capacity), the server first tries a smaller size at the same frame rate, then takes a stream (see **Making room** below), and lowers the frame rate only when nothing can be taken. A lower bit rate does not free encoder capacity, so it is not tried for this. If the camera answers `DynamicConstraintError` to that lower frame rate, the server has found the camera's lowest frame rate and does not go lower. After a stream was taken, sizes the camera refused for lack of capacity are tried again, since the freed capacity may carry them, and at least one more allocate is always tried: if no smaller range is left, the range the camera refused for lack of capacity is asked again as it was.
- No step goes below a floor or above a ceiling the caller stated, or past the offer's decode ceiling.
- The camera may answer an allocate with the id of a stream it already has (§11.2.8.4). The server reads that stream back from the camera's list after the allocate. It hands it out only if it meets every bound the caller stated. The response describes the stream as the camera lists it then; a camera may narrow the stream's range to the request. A stream within those bounds but outside the range the server computed comes back with `degraded: true`. A stream outside the bounds stays on the camera; no smaller range is tried, because the camera would answer with the same stream, and the server goes on to rung 5 without that stream. The call fails with error 102 `reason: "bounds"` (without `bound`) only when rung 5 finds nothing either. The audio track follows the same rule (codec, `bit_rate`, `sample_rate`, `channel_count`); when the caller did not demand audio, the session continues without it.
- If the camera has answered `DynamicConstraintError` to every request, the last request is the one the Matter certification tests use (the bit rate of the codec's first `rate_distortion_points` entry as both minimum and maximum; a frame rate range from 30, or the caller's `min_frame_rate` if higher, up to the highest rate allowed by `max_fps`, the caller's `max_frame_rate` and the offer; the full size range), which a certified camera accepts. It is left out when the codec has no `rate_distortion_points` entry, when the caller's or the offer's bit rate limits exclude that entry's bit rate, or when the highest frame rate allowed by `max_fps`, the caller and the offer is below 30 (or below the caller's `min_frame_rate`).
- A request makes at most 32 allocate attempts. A stream the server tried to take, and the camera refused to free, is not tried again.

**Making room (eviction).** With `allow_eviction` absent or `true`, the server may deallocate a stream nothing references:

- A video stream, whoever allocated it.
- A snapshot stream, whoever allocated it, that nothing references and whose loss frees capacity the refused allocate can use: an encoder (`hardware_encoder`), or a share of `max_encoded_pixel_rate` on a camera that states one. A snapshot stream this server allocated moments ago counts even before the camera reports it. Another controller that keeps a snapshot stream for repeated captures gets `NOT_FOUND` on its next capture and must allocate again.

Order: the server's own streams go first, since freeing them costs no other controller (see `allocated_by_server` under `camera_get_capabilities`). So: its own snapshot streams, then its own idle video streams that rung 5 could not hand out, then its own idle video streams that rung 5 could hand out, then another controller's snapshot streams, then another controller's video streams that rung 5 could not hand out. A snapshot stream another controller holds can be in use even at reference count 0, because `CaptureSnapshot` does not raise it. Among another controller's streams, a live view outranks a still frame, so its snapshot streams go first. After a server restart every stream counts as another controller's, so snapshot streams still go before video streams, and a video stream rung 5 could hand out is no longer taken. The camera's `stream_usage_priorities` orders the video streams within each group.

Reporting:

- A taken video stream comes back in the response's `video.evicted_stream_ids`.
- A taken snapshot stream is reported by the `camera_stream_evicted` event, not in `video.evicted_stream_ids`, which carries video stream ids.
- If the request then does not use the capacity a taken stream freed, the server allocates a stream of the same range back, under a new id. A video stream is allocated back at most once, also when the request already handed it out as its own degraded stream (see above).
- A stream the camera answers NOT_FOUND to was already gone. Its room counts as free, but it is neither reported nor restored.

`allow_eviction: false` skips this step, for a caller that must not disturb a long-lived allocation. The degraded rung still runs, so the call can still succeed with `degraded: true`; otherwise the camera's `ResourceExhausted` fails it with error 103. The flag governs this request alone: another client's request with the default still takes what it needs, and no record says which connection a stream belongs to.

**The overlays.** `video.watermark_enabled` and `video.osd_enabled` say whether the camera burns its watermark, or a date/time/name banner, into the picture.

- Both fields are mandatory on `VideoStreamAllocate` for a camera that advertises the matching feature, and forbidden for one that does not (spec §11.2.8.4, conformance `WMARK` / `OSD`). The server sends them exactly when `features` names `Watermark` / `OnScreenDisplay`.
- While the camera has not reported its `FeatureMap` (`features` absent), the server gates nothing: a flag the caller stated is sent as stated and the camera answers for itself, and a flag the caller left out is not sent.
- `true` for a feature the camera does not advertise fails with error 102, `reason: "feature"`, naming it in `feature`. `false` is accepted there, because such a camera has no overlay to apply.
- Left unset, the server asks for no overlay (`VideoStreamStruct`'s own fallback for both flags is 0).
- The server does not *reuse* a stream whose flags differ from what the request resolved to, for a camera that advertises the feature. On a camera advertising neither feature, and while `features` is absent, nothing about the overlays is compared, because there is nothing to compare against.
- Only the `degraded` rung may hand out a stream whose overlays differ, and it says so with `degraded: true`. State the field to have it honoured at every rung.
- In the response, `video.watermark_enabled` / `video.osd_enabled` are the camera's own statement for a reused or degraded stream, and what the server asked for on a freshly allocated one, which the camera accepted and applied. One exception: for an overlay the request did not state, the camera's deduplication may answer an allocate with an existing stream whose overlays differ, because the reference implementation's deduplication adjusts the range parameters only. A stated overlay is checked against that stream (see **Retries**). Read `allocated.video[]` from `camera_get_capabilities` if the distinction matters.

**Response fields.**

- A track is `null` when the caller declined it with `false`, or left it out and no stream could be resolved. A track the caller asked for is never `null`: the call fails instead.
- The `webrtc_session_id` names a session that had not ended when the server recorded it. A session ended between the camera answering the offer and that record — by the camera itself, or by another connection's `camera_stop_stream` or `EndSession` for the id the camera just issued — fails the call with error 7 and gives the streams back. An id whose signalling would reach nothing is never returned.
- Any failed call deallocates the streams it allocated for the attempt. The caller never receives their ids, so it could not release them itself. A stream allocated back in place of a taken one stays.
- `talkback` is always present. It is `true` when `talkback: true` was stated, an audio section of the offer can send, the camera states `TwoWayTalkSupport` `HalfDuplex` or `FullDuplex`, and `audio` is not `null`; otherwise `false`. The audio stream is required because the Matter SDK example camera (with its audio playback option on) plays the client's audio only while the session's audio stream runs. It is the server's reading of the offer and the camera's attributes. The audio direction in the camera's answer is the final word: `a=recvonly` or `a=sendrecv` means the camera takes the client's audio. The answer arrives after this response.

| Field | On | Meaning |
|---|---|---|
| `stream_id` | both | The id `camera_release_stream` takes for this track's `kind`. A stream this call allocated can also be found later through `camera_get_capabilities`'s matching `video_stream_id` / `audio_stream_id` |
| `codec` | both | Codec name |
| `resolution` | video | `{ min, max }`, each a resolution |
| `frame_rate` | video | `{ min, max }` |
| `bit_rate` | video | `{ min, max }` |
| `channel_count`, `sample_rate`, `bit_rate`, `bit_depth` | audio | The allocated values |
| `provenance` | both | `allocated` (this call allocated it on the camera), `reused` (already there, and this server allocated it earlier in this run) or `adopted` (already there, not allocated by this server; `camera_get_capabilities` reports it as `allocated_by_server: false`). None of the three decides whether `camera_release_stream` can free the stream: the camera decides, by reference count and by the `Internal` stream usage, never by who allocated it |
| `degraded` | video | `true` when the stream does not fit the range the server computed but meets every bound the caller stated. Always present, `false` when the stream fits. `camera_snapshot` uses the same name for the same class of decision |
| `watermark_enabled`, `osd_enabled` | video | Which overlays the stream carries; see **The overlays** above. Worth reading even when the request stated neither: unstated asks for no overlay, but the `degraded` rung may hand out a stream that has one. Both `false` for a camera advertising neither feature |
| `evicted_stream_ids` | video, optional | Video stream ids this request deallocated, whichever rung then served it. Absent when it took nothing. An id listed here may have belonged to another controller and is gone for good; that controller has to allocate again |
| `narrowed_by_encoder_budget` | video, optional | The ceilings the encoder budget lowered, as `{ "max_frame_rate"?, "max_resolution"? }`, each carrying what the server would have asked for with a free budget. See below |

`narrowed_by_encoder_budget`:

- Absent when the budget made the request give up nothing. Reported for a freshly allocated stream only: a reused or degraded stream carries the camera's own range, which the budget had no part in.
- `max_encoded_pixel_rate` is what the camera's encoders can produce in total, and every stream the camera holds spends it. Each field holds the ceiling of the first request that the stream ended up below, for example `{"max_resolution": {"width": 2560, "height": 1440}}` beside a smaller `resolution.max`. It is reported only when the budget made the server send a smaller request, so another stream's reservation is part of the reason, not only the camera's own limit.
- It is not `degraded`: the stream fits the range the server computed, and it is that range which was narrowed.
- A caller that needs a frame rate states `min_frame_rate`, which the budget may not narrow past. Freeing one of its own streams with `camera_release_stream` or `camera_stop_stream` gives the budget back.
- Refusals by the camera may have lowered the range too. These values are the first request's ceilings, not a measure of what the budget alone cost.

**Re-offers.** An ICE restart, or a change to the tracks a live session carries, is a second `ProvideOffer` naming the existing session id (§11.5.6.3, with `WebRTCSessionID` stated instead of null). `camera_start_stream` always opens a new session, so a re-offer goes through `send_webrtc_provider_command` with `command_name: "ProvideOffer"` and the existing `webRtcSessionId` in the payload. The server sends a re-offer as given and returns the camera's `ProvideOfferResponse`. It never overwrites or ends a session the server tracks, so a re-offer may leave out `streamUsage`, `videoStreams` and `audioStreams`. When the server tracks no such session, a re-offer that states `streamUsage` and its streams adds the session, so the camera's answer is accepted. A session from before a server restart is usually gone by then: the server ends such sessions at the camera's first report (see **Leftover sessions** under `camera_stop_stream`). The camera answers NOT_FOUND for a session id it does not hold. Send a re-offer for a `camera_start_stream` session on the connection that opened it: the camera's answer and ICE candidates go only to that connection. For teardown the session stays the server's: `camera_stop_stream` still ends it, and `camera_session_ended` still reports another connection ending it.

#### camera_provide_answer

Answer the offer a camera sent. All four arguments are required.

```json
{
  "message_id": "1",
  "command": "camera_provide_answer",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "webrtc_session_id": 3,
    "sdp": "v=0\r\n..."
  }
}
```

The other half of a `camera_start_stream` that stated no `sdp`. The camera writes the offer and delivers it as a `webrtc_callback` `offer` event; this command sends the answer back. `webrtc_session_id` is the id that event carries, which is the one `camera_start_stream` answered with.

- `webrtc_session_id` and `sdp` are both required. A missing one is error 8 naming `camera_provide_answer`.
- Both are checked against the cluster's `ProvideAnswer` definition before the camera is asked: the id against its field's range — a uint16, so 0 to 65535 — and `sdp` for being a string (the field states no length).
- The id does not have to be one this server established in its current run, for the same reason as for `camera_stop_stream`: the camera holds the session and decides. It answers `NOT_FOUND` for anything that is not its own session with this server on this fabric.
- The sending connection does not have to be the one that opened the session. Session ownership decides which `webrtc_callback` events a connection receives, not which commands it may send.

Response: `null`. The cluster defines no response payload for `ProvideAnswer`. A session id the camera cannot resolve to one of its own comes back as the camera's own error.

#### camera_provide_ice_candidates

Trickle ICE candidates into a session. `node_id`, `endpoint_id` and `ice_candidates` are required, and exactly one of `webrtc_session_id` and `client_session_key` names the session.

```json
{
  "message_id": "1",
  "command": "camera_provide_ice_candidates",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "client_session_key": "living-room-1",
    "ice_candidates": [{ "candidate": "candidate:1 1 UDP 2130706431 192.0.2.1 50000 typ host", "sdpMid": "0", "sdpMLineIndex": 0 }]
  }
}
```

- An entry is `{ candidate, sdpMid, sdpMLineIndex }`, the W3C `RTCIceCandidateInit` spelling a `webrtc_callback` `ice_candidates` event reports. A candidate read from that event goes back unchanged.
- `sdpMid` and `sdpMLineIndex` are stated on every entry and may be `null`.
- The list takes at least one entry, the floor `ProvideIceCandidates`' own field states.
- `webrtc_session_id` and the sending connection follow the same rules as for `camera_provide_answer`.
- Both or neither of `webrtc_session_id` and `client_session_key` is error 8.
- `client_session_key` names a session this connection started with that key on this node and endpoint. While its `camera_start_stream` is still running, the candidates are queued, and sent with `ProvideIceCandidates` in the order they came, right after that command's response. The candidates of all commands queued by then go out together, in as few invokes as fit one Matter message. This command then answers once its own candidates were sent, with the camera's error if the camera refused an invoke that carried them (the first one, when they were split across invokes). At most 64 candidates wait per start; one more is error 8.
- For a session that is already open, the candidates of one command also go out in as few invokes as fit one Matter message, in order. Every invoke is tried, and the command answers the first error. With `client_session_key`, an invoke whose key no longer names the session is not sent and counts as error 8. The invokes of one command all go out before those of a later command for the same session, so candidates reach the camera in the order the commands came.
- Once a session is named by its key, keep naming it so. Only candidates sent with the key are kept in order behind the queued ones; a command naming the id goes out at once.
- A key that names no starting or open session of this connection is error 8, and so are candidates queued for a start that failed or was cancelled, or whose session ended while the queue was being sent. The camera is not asked, so no `NOT_FOUND` status comes back as it does for an unknown id.

Without trickled candidates a camera learns its peer's addresses from the initial SDP alone. That can decide whether a session connects through a relay after the first round or does not connect at all.

Response: `null`, as for `camera_provide_answer`.

#### camera_stop_stream

End the WebRTC session and keep the allocation. `node_id` and `endpoint_id` are required, and exactly one of `webrtc_session_id` and `client_session_key` names the session.

```json
{
  "message_id": "1",
  "command": "camera_stop_stream",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "webrtc_session_id": 3
  }
}
```

Response: `{ "ended": true }`. The session's streams stay allocated, so a later `camera_start_stream` can reuse them; `camera_release_stream` frees them.

- `webrtc_session_id` is a uint16, so an integer 0 to 65535. A value outside that names no session the camera can have and is refused with error 8, not answered as an unknown session.
- The id does not have to be one this server established in its current run. A session `camera_get_capabilities` lists can be ended too.
- Both or neither of `webrtc_session_id` and `client_session_key` is error 8.
- `client_session_key` names a session this connection started with that key on this node and endpoint. A key that names none is answered `ended: false`, as an unknown id is.
- A key whose `camera_start_stream` is still running cancels that start. If the start has not sent its offer yet, it sends none: it stops before its audio stream or before the offer, whichever comes next. A stream it is already allocating is finished and then given back, together with the other streams it allocated. Otherwise the server ends the session the camera opened as soon as the offer is answered. That `camera_start_stream` fails with error 7, and its held events are discarded. This command answers once the start has given up: `ended` is `true` when the camera had opened the session and the server ended it, `false` when no session was opened or the camera answered `NOT_FOUND`. An `EndSession` the camera refuses otherwise is an error response, as for an id.

**Leftover sessions.** The server tracks sessions in memory and ends them on a clean shutdown. After a crash or a forced stop the camera still holds sessions whose peer is this server, and their streams stay pinned at `reference_count` above zero, so later starts can fail with error 103. When a camera's subscription delivers its first report after the server started, the server sends `EndSession` (reason `UnknownReason`) for every session in its `CurrentSessions` whose `PeerNodeID` is this server and which the server's WebRTC requestor does not hold. The requestor holds every session opened with `camera_start_stream` or `send_webrtc_provider_command` in the current run, so this ends the sessions from before a restart. It also ends a session a client opened with `device_command` `ProvideOffer` or `SolicitOffer` (the requestor never holds those, so their answers never reach a client), but only one that exists when the check runs. The server checks once per camera endpoint, and again for a new endpoint and for a session it gave up and could not end (for example a `camera_start_stream` cancelled while the camera made its session). While a `ProvideOffer` or `SolicitOffer` to that camera is in flight, it waits for the next report, because the camera can list the new session before the server records it. When an `EndSession` fails (other than `NOT_FOUND`, which means the session is gone), the server checks again at the first report 30 seconds later, up to three checks in all, and then logs a warning and leaves the endpoint. Each ended session is logged at notice level. Sessions another controller holds are not touched.
- The camera checks the server, not the WebSocket connection: any connection can end any session this server holds on that camera, including one another connection started.
- There is one `EndSession` per session, however many paths reach it. A closing connection and the shutdown pass end the sessions they own. A `camera_stop_stream` naming a session one of them is already ending waits on that same invoke and reports its outcome.
- `ended` is `false` when the camera answered `NOT_FOUND`: an id it could not resolve to one of its own sessions with this server — one the peer had already ended, one it never held, or one belonging to another controller. The server then drops its local records for the id as well.
- An `EndSession` the camera refuses for any other reason is an error response, not `ended: false`. Because of the shared invoke above, the error can report an `EndSession` this request did not send itself. Either way the session is still open on the camera, so sending `camera_stop_stream` again is the retry.

Ending a session with `device_command` and `EndSession` drops the same two local records, in this order: this server's camera session registry, then the requestor-side session tracking. A failure of the second is logged and does not fail the command: the `EndSession` already succeeded on the camera, and an error would invite a retry the camera can only answer with `NOT_FOUND`.

#### camera_snapshot

Capture one still frame.

##### Minimal request

Required: `node_id` and `endpoint_id`.

```json
{
  "message_id": "1",
  "command": "camera_snapshot",
  "args": {
    "node_id": 1,
    "endpoint_id": 1
  }
}
```

What the client gets: a frame from the largest snapshot capability the camera states, in any image codec, with no overlay asked for. A snapshot stream the camera already has is used when it is no smaller. When all of the camera's encoders are taken, a capability that needs no hardware encoder comes first. The snapshot stream stays allocated for the next call.

**Response:** `{ data, codec, resolution, degraded, stream_id, provenance }`.

- `data` is the image bytes, base64-encoded.
- `degraded: true` says the frame is smaller than the request allowed. Without `resolution`, that is the best capability within `max_resolution` and `codec`. With `resolution`, see **Asking for a size** below.
- `stream_id` names the snapshot stream the frame came from. A successful call always leaves that stream on the camera, so this is the id `camera_release_stream` takes. That release can still fail with error 104 while something references the stream.
- `provenance` says where that stream came from, with the values and meaning `camera_start_stream` uses: `allocated` (this call allocated it), `reused` (already there, and this server allocated it earlier in this run) or `adopted` (already there, not allocated by this server). A client that releases only the snapshot streams it caused releases the ones answered with `allocated`.

##### More control

| Argument | Type | What it controls |
|---|---|---|
| `max_resolution` | resolution, optional | Ceiling on the frame size. A capability larger in either dimension is not used |
| `resolution` | width and/or height, optional | The size you want, such as a thumbnail's. See **Asking for a size** below |
| `codec` | name, optional | Image codec, from `snapshot.capabilities[].image_codec` |
| `watermark_enabled` | boolean, optional | Whether the camera burns in its watermark. See the overlay rules below |
| `osd_enabled` | boolean, optional | Whether the camera burns in a date/time/name banner |

```json
{
  "message_id": "1",
  "command": "camera_snapshot",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "max_resolution": { "width": 1280, "height": 720 },
    "resolution": { "width": 320 },
    "codec": "JPEG",
    "watermark_enabled": false,
    "osd_enabled": false
  }
}
```

`max_resolution`, `resolution`, `codec`, `watermark_enabled` and `osd_enabled` are the only arguments besides `node_id` and `endpoint_id`. Any other key is refused with error 8.

##### Asking for a size

`resolution` is `{ "width": n }`, `{ "height": n }` or both. Each side is an integer from 1 to 65535. An empty object, a zero, a negative or fractional number, or an unknown key is refused with error 8. A client that has only a width, as a thumbnail usually does, states only the width.

- Without `resolution`, the server uses the largest snapshot capability that `max_resolution` and `codec` allow, and the client scales the frame itself.
- With `resolution`, the server uses the smallest allowed capability that is at least as large as the target in every stated side. When none is that large, it uses the largest allowed one. `max_resolution` stays a ceiling and wins over the target.
- The server then asks the camera for the target scaled to fit inside that capability's aspect ratio (`CaptureSnapshot` `RequestedResolution`, spec §11.2.8.13.2). A stated width alone fixes the height, and the other way round. With both sides stated, the frame fits inside that box and keeps the capability's aspect ratio. The request is never larger than the capability.
- The camera **may** scale the image down to that size when it has the resources (spec §11.2.8.13.3). It may also return the full capability size. The response's `resolution` states what came back, so a client still scales when the frame is larger than it wanted.
- `degraded: true` means the frame is smaller than the target in every stated side and also smaller than the capability the target selected. A frame that reaches the target is never degraded, however much smaller it is than the camera's best capability. When no capability reaches the target, a frame of the largest allowed capability is not degraded.
- Already allocated snapshot streams are used when the smallest frame they can return is at least as large as the frame the selected capability would give: in every stated side of the target, or in both sides without one. The target is fitted to each stream's own aspect ratio, as the capture asks it. A larger stream than the selected capability can serve a thumbnail request this way, a stream of another aspect ratio can serve a width-only or height-only target, and with several fitting streams the smallest one that reaches the target is used.

##### camera_snapshot details

Overlays work as under `camera_start_stream`'s `video` (see **The overlays** there):

- Mandatory on `SnapshotStreamAllocate` for a camera advertising the matching feature, forbidden for one that does not (spec §11.2.8.8, conformance `WMARK` / `OSD`).
- `true` for a feature the camera does not advertise fails with error 102 naming it; `false` is accepted there; unset asks for no overlay.
- A snapshot stream whose overlays differ from what the request resolved to is not adopted.
- If the camera answers the allocate with a snapshot stream it already has, the server checks the stated `codec` and the stated overlays (an unstated overlay is not checked) and captures at the size it chose (the `resolution` target fitted into that capability, if one was stated). The call fails with error 102 `reason: "bounds"` when the stream breaks one of these, or when the returned frame is larger than `max_resolution`. The stream stays on the camera.
- Weaker than for video: at a capability whose `requires_hardware_encoder` is false the camera **may** ignore both fields and apply the source video stream's setting instead (spec §11.2.8.8.6). The request is not a guarantee; `camera_get_capabilities`'s `allocated.snapshot` reports what the camera actually did.

Choosing a stream:

- The call captures from a snapshot stream the camera already has, whoever allocated it, whenever one fits the request's own bounds and is no smaller than the capability it would otherwise allocate (than the size asked from it, when `resolution` is stated). Allocating a stream per call is what the cluster asks controllers to avoid.
- When the camera's encoders are all taken, the server prefers a capability that needs no hardware encoder, ahead of any ordering by `resolution`: a target never puts an encoder-using capability first. The camera can take the picture from the running video stream for such a capability, and it may scale it to the target. How many are taken is counted from the referenced video streams plus the snapshot streams with `hardware_encoder` set, against `max_concurrent_encoders`. So one viewer on a camera that states four encoders costs nothing.
- A stream the call allocates is left in place for the next call, whatever capability it came from. A call that fails deallocates the stream it allocated for the attempt. At most one such stream exists per snapshot capability, because `SnapshotStreamAllocate` answers a matching request with the id it already issued.
- A stream allocated at a capability that requires the hardware encoder holds one of `max_concurrent_encoders` while it exists. After a successful capture `camera_snapshot` never gives it back itself: a deallocate it cannot await to the end would make this response name a stream that is being removed. A later `camera_start_stream` that runs out of capacity takes it instead of failing, under the rules in **Making room** under `camera_start_stream`, and reports it in a `camera_stream_evicted` event. The client therefore does not have to release it to start a stream, and the next `camera_snapshot` allocates one again.
- A stream left in place shows under `camera_get_capabilities`'s `allocated.snapshot`, and `camera_release_stream` frees it. Both read what the camera reports: on a camera that never reports its allocated snapshot streams, the stream is there but neither command can name it.

#### camera_release_stream

Deallocate a stream nothing references. All four arguments are required.

```json
{
  "message_id": "1",
  "command": "camera_release_stream",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "kind": "video",
    "stream_id": 1
  }
}
```

- `kind` is `"video"`, `"audio"` or `"snapshot"`.
- `stream_id` is the `stream_id` a `camera_start_stream` or `camera_snapshot` response carried, or a `video_stream_id` / `audio_stream_id` / `snapshot_stream_id` from `camera_get_capabilities`. Every stream id is a uint16, so a `stream_id` outside 0 to 65535 is refused with error 8 before the camera is asked.
- The stream need not be one this server allocated. The cluster protects a stream by its reference count and by the `Internal` stream usage, not by who created it, so the command forwards to the camera and reports what it answers.
- The camera decides whether the stream can go: the deallocate always goes out. Its `INVALID_IN_STATE` is reported as error 104, because that is what the reference implementation answers for a reference count above 0, and for nothing else.
- The reference count the server holds is a cached, subscription-backed view that can be behind the device in either direction, so it decides nothing. It only fills in `reference_count` in the error detail when it is above zero, and is absent from the detail otherwise. A stream the server reads as referenced is still released when the camera accepts it.
- A missing AV Stream Management cluster is error 105, a malformed argument error 8. An id the camera does not know, or a video or audio stream marked `Internal`, comes back as the device's own error.

Response: `null`. A failure is an error response — error 104 while a listener still references the stream, the camera's own status otherwise — so a success has nothing to report.

#### Rules for all camera commands

##### Argument rules

- `args` must be an object when stated. A message that leaves it out or sends `null` has an empty argument set, so it fails with error 8 for the missing `node_id`. A string, number, boolean or array is refused with error 8 naming the command.
- An unknown argument key is refused with error 8, not dropped: a dropped key would answer a request the client did not make. The refusal names the key and lists the keys the command takes.
- `node_id` must name one node: an operational node id, or a test node id. A group id or another special id (Matter Core specification § 2.5.5, Table 4) is refused with error 8, because a camera command talks to one camera.
- Send a large `node_id` as an integer literal or a bigint, not in exponent form: a JSON number above 2^53 cannot hold every integer, so the server refuses it with error 8 instead of addressing a different node.
- `endpoint_id` is a valid endpoint number (0 to 65534).

##### Names

Codecs, stream usages and talkback modes are names, not numbers. All names are matched case-insensitively.

- Codecs: `H264`, `H265`, `H266`, `AV1` (video), `OPUS`, `AAC` (audio), `JPEG`, `HEIC` (snapshot). The codec set is open: a codec the cluster enum does not define is reported as its decimal digits and accepted back in that spelling.
- Stream usages: `Internal`, `Recording`, `Analysis`, `LiveView`. They are closed for requests only. `camera_start_stream` refuses `Internal`, which marks a stream allocated for the device's own use, and any name not in this list. A session may still run on an existing `Internal` stream (§11.1.3.1.1). `camera_get_capabilities` still reports a usage the enum does not define as its decimal digits; a stream carrying it cannot be requested back.
- `two_way_talk_support`: `NotSupported`, `HalfDuplex`, `FullDuplex`. A value the enum does not define is reported as its decimal digits. It has no request side: talkback is asked for with `camera_start_stream`'s `talkback` argument and an offer whose audio can send, not by a hint (see **The offer's media sections** under `camera_start_stream`).

A client can send these reported values back in a request (the key name can differ):

| Reported by `camera_get_capabilities` | Send back as |
|---|---|
| `video.codecs` | `camera_start_stream`'s `video.codecs` |
| `audio.codecs` | `camera_start_stream`'s `audio.codecs` |
| `audio.channels` | `camera_start_stream`'s `audio.channel_count`, at most the reported number |
| `audio.sample_rates` | `camera_start_stream`'s `audio.sample_rate`, one of the reported rates |
| `limits.supported_stream_usages` | `camera_start_stream`'s `stream_usage`, any name but `Internal` |
| `snapshot.capabilities[].image_codec` | `camera_snapshot`'s `codec` |

Everything else the command reports is a fact about the camera, not a value to send back. `audio.bit_depths` has no hint: `AudioStreamAllocate` takes one bit depth and the server picks it from that list. A key a hint object does not take is refused with error 8 instead of being ignored, so a bound is never dropped without the caller hearing about it.

##### Resolutions

Every `resolution`, `min_resolution`, `max_resolution` and `sensor` on these commands is an object `{ "width": number, "height": number }`. On an argument — `camera_start_stream`'s `video.min_resolution` / `max_resolution` and `camera_snapshot`'s `max_resolution` — both fields must be an integer 1 to 65535, the range `VideoResolutionStruct` encodes them in. A negative, zero, fractional, `NaN`, infinite or larger value is refused with error 8 instead of reaching the camera.

#### send_webrtc_provider_command

Send `ProvideOffer`, `SolicitOffer`, `ProvideAnswer` or `ProvideIceCandidates` yourself.

```json
{
  "message_id": "1",
  "command": "send_webrtc_provider_command",
  "args": {
    "node_id": 1,
    "endpoint_id": 1,
    "command_name": "ProvideOffer",
    "payload": {
      "webRtcSessionId": null,
      "sdp": "v=0\r\n...",
      "streamUsage": 3,
      "videoStreams": [1],
      "ice_servers": [{ "urls": "stun:stun.example.org:3478" }]
    }
  }
}
```

The official WebRTC Provider commands, for a client that allocates its own streams, and for the signalling of any session, whichever command opened it.

`command_name` is one of:

- `ProvideOffer`, `SolicitOffer` (schema 12+): establish a session. The server fills in the originating endpoint, reconciles the stream fields against the camera's cluster revision and registers the session with its local WebRTC requestor. The response carries the camera's answer. On the sending connection, the new session's `webrtc_callback` events come after this response, as for `camera_start_stream`; other connections receive them as they arrive.
- `ProvideAnswer`, `ProvideIceCandidates` (schema 14+): signal for a session the camera already holds. They establish nothing. The response is `null`, because the cluster defines no response payload for either. An id the camera cannot resolve to one of its own sessions comes back as the camera's own error. A server below schema 14 refuses them as an unsupported `command_name`.

No other provider command is reachable this way. `EndSession` is not: `camera_stop_stream` owns it, because one session gets one `EndSession` and this server's local records for the session go with that invoke. A client that opened its session with `camera_start_stream` does not need this command for signalling: `camera_provide_answer` and `camera_provide_ice_candidates` send the same two commands with the same checks.

**Top-level arguments.** Only `node_id`, `endpoint_id`, `command_name` and `payload` are accepted. Any other key is refused with error 8, and so is an `args` that is not an object. A missing or `null` `args` is an empty argument set and fails with error 8 for the missing `command_name`. `node_id` and `endpoint_id` follow the [argument rules of the camera commands](#argument-rules): a fractional, negative or out-of-range `node_id` is error 8. An `endpoint_id` the node does not have, or one without the WebRTC Provider cluster, is error 8 too.

**Payload keys.** `payload` carries the command's own fields.

- A key is matched to a field with case and word separators ignored. `ice_servers`, `iceServers` and `IceServers` name the same field. So do `webrtc_session_id` (the spelling the rest of this API uses), `webRtcSessionId` and the Python Matter Server's `webRtcSessionID`.
- The same matching applies inside an `ice_candidates` entry, which is how the event's `sdpMLineIndex` reaches the cluster's `SDPMLineIndex`. Entries take the form described under `camera_provide_ice_candidates`.
- `ice_servers` takes the shape `camera_start_stream` and the `webrtc_callback` `offer` event use — `{ urls, username?, credential?, caid? }` with the limits listed under `camera_start_stream` — so ICE servers read from an offer can be sent straight back.
- `originatingEndpointId` is the server's own and is dropped.
- A key naming no field of the command is refused with error 8. So is a second key resolving to a field another key already filled. matter.js drops what it cannot place, and a duplicate would overwrite silently, so the caller would get a session it did not ask for.

**Field checks.** Every field is checked against the cluster's own definition before the camera is asked:

- each number against the range its field encodes in;
- each string against the length its field states: 1 to the ceiling where it states one, at least the floor where it states only that; a field stating neither, such as `sdp` and a candidate's `candidate`, takes any string;
- each list against the entry count its field takes;
- each field the command states as mandatory for being present.

A value that fails is refused with error 8 naming the key as sent, instead of failing in the TLV encoder. What the cluster makes conditional stays the camera's to answer: `streamUsage` is optional on `ProvideOffer`, because a re-offer of an existing session does not restate it, so the server refuses a new-session offer (null `webRtcSessionId`) that omits it only after the camera has answered. `streamUsage` is bounded by its width, not by the enum's defined values: on this route the client owns the allocation, so the camera answers for a usage it does not serve.

**Stream forms.** `ProvideOffer` and `SolicitOffer` state the session's streams in one of two forms, never both: the `videoStreams` / `audioStreams` lists of cluster revision 2, or the `videoStreamId` / `audioStreamId` the lists deprecate.

- A camera fails the command with `INVALID_COMMAND` when a list is present beside a singular id, and the test spans both media kinds, not each on its own (§11.5.6.1 and §11.5.6.3, Effect on Receipt). A payload stating both forms is refused with error 8, instead of having one of them dropped: `{"videoStreams": [5], "audioStreamId": null}` asks for video stream 5 and auto-selected audio, and sending the list alone would open a video-only session.
- A form the camera takes is sent as stated.
- The one conversion: a list sent to a camera whose WebRTC Provider does not state cluster revision 2, or whose revision this server has not read yet. Such a camera drops a list on receipt, and the session comes up with streams nobody chose. It carries a single id per media kind, so a one-entry list is converted to the singular id. Any other length is refused with error 8 instead of being cut to its first entry; the refusal says whether the camera stated a revision below 2 or none has been read.
- An empty list is refused at every revision, because the field takes 1 to 16 entries.

**Changes for existing clients.** These payloads reached the camera on servers below schema 14 and are now refused with error 8: a key the command does not state, the same field twice under two spellings, a missing mandatory field, a payload that is not an object, and an ICE server spelled with the cluster's `URLs` instead of `urls`. A `node_id` that is fractional, negative or out of range was an uncaught conversion failure, or a node lookup reporting a node this server does not hold.

**Not through `device_command`.** The generic `device_command` route is not an alternative way to start a session or to signal for one. It serves every cluster and takes each payload in that cluster's own field names, so an ICE server sent that way uses the cluster's `URLs` spelling and a candidate its `SDPMLineIndex`. It invokes nothing else: it does not fill in the originating endpoint, does not reconcile the singular `videoStreamId` against the `videoStreams` list, and does not register the session with the local WebRTC requestor. A `ProvideOffer` sent that way produces a session no `webrtc_callback` can be routed for, and streams that stay referenced with no way to end them but `EndSession` by hand.

### Door Lock Schedules (schema 16+)

Week Day (WDSCH), Year Day (YDSCH) and Holiday (HDSCH) schedules of a Door Lock endpoint, without the cluster's
encodings. The same Matter commands remain available through `device_command`.

- **Times are the lock's local wall-clock time.** The Door Lock cluster keeps them as local time, not UTC, so the
  server applies no time zone. A week day time is `"HH:MM"` (24-hour). A year day or holiday time is
  `"YYYY-MM-DDTHH:MM:SS"` with no offset; requests may leave out the seconds. `end` must be later than `start`.
- **Days** are `monday` … `sunday`, each at most once; answers list them Monday first.
- **Operating modes** are `normal`, `vacation`, `privacy`, `no_remote_lock_unlock` and `passage`.
- **Indexes** start at 1. When the lock reports its capacity (`NumberOfTotalUsersSupported`,
  `NumberOf*Schedules*Supported*`), a larger index is refused with error 8 before anything is sent. The Clear
  commands take `"all"` in place of the index to clear every entry (the cluster's `0xFE`).
- **Feature check.** Before sending, the server checks the lock's `FeatureMap` and refuses a schedule type the lock
  does not support with error 107, naming the missing feature.
- **Get** answers `null` when the lock holds no such entry (`NOT_FOUND`), and error 8 when the lock refuses the index
  as out of range (`INVALID_COMMAND`). Set and Clear answer `null`; a status the lock answers is reported as by
  `device_command`.

Every command takes `node_id` and `endpoint_id`; any other key than those listed is refused with error 8.

**lock_get_schedule_capabilities** - What the lock supports, from the server's cache (sends nothing)

```json
{
  "message_id": "1",
  "command": "lock_get_schedule_capabilities",
  "args": { "node_id": 5, "endpoint_id": 1 }
}
```

```json
{
  "total_users": 10,
  "week_day": { "supported": true, "per_user": 5 },
  "year_day": { "supported": true, "per_user": 5 },
  "holiday": { "supported": false, "total": null }
}
```

A count is `null` when the lock does not report it or does not support the schedule type.

**lock_set_week_day_schedule** - Args: `user_index`, `week_day_index`, `days`, `start`, `end`

```json
{
  "message_id": "2",
  "command": "lock_set_week_day_schedule",
  "args": {
    "node_id": 5,
    "endpoint_id": 1,
    "user_index": 2,
    "week_day_index": 1,
    "days": ["monday", "tuesday", "wednesday", "thursday", "friday"],
    "start": "08:00",
    "end": "18:30"
  }
}
```

**lock_get_week_day_schedule** - Args: `user_index`, `week_day_index`. Answers the same fields as the Set args, or `null`.

**lock_clear_week_day_schedule** - Args: `user_index`, `week_day_index` (an index or `"all"`).

**lock_set_year_day_schedule** - Args: `user_index`, `year_day_index`, `start`, `end`

```json
{
  "message_id": "3",
  "command": "lock_set_year_day_schedule",
  "args": {
    "node_id": 5,
    "endpoint_id": 1,
    "user_index": 2,
    "year_day_index": 1,
    "start": "2026-12-24T00:00:00",
    "end": "2027-01-02T23:59:59"
  }
}
```

**lock_get_year_day_schedule** - Args: `user_index`, `year_day_index`. Answers the same fields as the Set args, or `null`.

**lock_clear_year_day_schedule** - Args: `user_index`, `year_day_index` (an index or `"all"`).

**lock_set_holiday_schedule** - Args: `holiday_index`, `start`, `end`, `operating_mode`

```json
{
  "message_id": "4",
  "command": "lock_set_holiday_schedule",
  "args": {
    "node_id": 5,
    "endpoint_id": 1,
    "holiday_index": 1,
    "start": "2026-12-24T00:00:00",
    "end": "2026-12-26T23:59:59",
    "operating_mode": "vacation"
  }
}
```

**lock_get_holiday_schedule** - Args: `holiday_index`. Answers the same fields as the Set args, or `null`.

**lock_clear_holiday_schedule** - Args: `holiday_index` (an index or `"all"`).

### Vendor Information

**get_vendor_names** - Get vendor names by ID

```json
{
  "message_id": "1",
  "command": "get_vendor_names",
  "args": {
    "filter_vendors": [4874, 65521]
  }
}
```

### Test Nodes

**import_test_node** - Import test node(s) from a diagnostic dump

Import nodes from Home Assistant diagnostic dumps for testing purposes. Test nodes have node IDs >= 0xFFFFFFFE00000000.

The dashboard's "Export node" button on a node page writes a dump in this format (`matter_<node id in hex>.json`); `@matter-server/ws-client` exports `createNodeDump(node)` for it. The dump writes `**REDACTED**`, the value a Home Assistant diagnostics download uses, for the attributes that identify a location, device or network, on every endpoint: NodeLabel, Location, SerialNumber and UniqueID (Basic Information), NodeLabel, SerialNumber and UniqueID (Bridged Device Basic Information), Networks and LastNetworkID (Network Commissioning), NetworkInterfaces (General Diagnostics), NetworkName, PanId, ExtendedPanId and MeshLocalPrefix (Thread Network Diagnostics), BSSID (Wi-Fi Network Diagnostics), PointOfDelivery and MeterSerialNumber (Meter Identification). This covers all attributes the Home Assistant download redacts, and more. The import gives the node a new test node ID and does not keep `matter_version`.

```json
{
  "message_id": "1",
  "command": "import_test_node",
  "args": {
    "dump": "{\"data\":{\"node\":{...}}}"
  }
}
```

## HTTP Endpoints

Some functionality is exposed over plain HTTP instead of the WebSocket command channel,
served by the same listener/port as `/ws`.

**POST /ota-upload/&lt;upload_id&gt;** *(schema 13+)* - Store a local `.ota` firmware file in the OTA image store

Uploading is a two-step process. First call the `initiate_ota_upload` WebSocket command (see
Firmware Updates above) to reserve an `upload_id`; this also claims one of the server's limited
in-flight upload slots, so the POST must follow within `expires_in` seconds. Then POST the raw
`.ota` file bytes (no base64/JSON envelope) to that id. The id is single-use, only accepted from
the client that reserved it, and is discarded once the POST is received, whether the upload
succeeds or fails. The image is stored by vendor ID / product ID / software version parsed from
its header, not tied to any particular node — `check_node_update` will surface it for any node
whose vendor/product matches. The endpoint exists only while OTA support is enabled; with
`--disable-ota` it is not registered at all.

The OTA provider only serves local images to a node when the server runs with
`--enable-test-net-dcl`, the same restriction as for test images and for `--ota-provider-dir`.
Without that option, `initiate_ota_upload` fails.

```
POST /ota-upload/3f9a1c2e8b7d4a10f6c9e0b2d4a17853
Content-Type: application/octet-stream

<raw .ota file bytes>
```

Responses:

- `200` with a JSON body matching the `MatterSoftwareVersion` shape (see `update_node`/
  `check_node_update` above) on success.
- `400` with `{ "error_code": number, "message": string }` on a corrupt image, an unknown/
  expired/already-used upload id, or disabled OTA support (`error_code` 101, `OtaUploadError` —
  see Error Codes below).
- `404` with `{ "error": string }` if the path doesn't carry a well-formed upload id.
- `405` with an `Allow: POST` header for any other method.
- `413` with `{ "error": string }` if the upload exceeds the server's size limit
  (`--ota-upload-max-size-mb`, default 64 MB). The remaining body is not read; the connection is
  closed with the response.
- `503` with `{ "error": string }` while the server is shutting down.

## Events

Events are sent to clients that have called `start_listening`. Events have this format:

```json
{
  "event": "event_name",
  "data": { ... }
}
```

### Delivery to slow clients

When a connection does not read fast enough, the server queues the events for it. When the queue is full, the oldest
queued `node_event` and `subscription_report` frames are dropped. `node_added`, `node_removed`, `endpoint_added` and
`endpoint_removed` are never dropped and keep their order; a `node_updated` that carries an added endpoint is sent
before its `endpoint_added`. A queued `node_updated` holds the state at send time, so it can lack an endpoint that
was added and removed again meanwhile. If more of these four are waiting than the queue holds, the server closes the
connection, and the client gets the current state again when it reconnects and calls `start_listening`.

### Node Events

**node_added** - A new node was commissioned or imported

```json
{
  "event": "node_added",
  "data": {
    "node_id": 1,
    "date_commissioned": "2024-01-01T00:00:00.000000",
    "last_interview": "2024-01-01T12:00:00.000000",
    "interview_version": 6,
    "available": true,
    "is_bridge": false,
    "attributes": { ... },
    "attribute_subscriptions": [],
    "endpoint_parents": { "1": 0, "2": 1 }
  }
}
```

`endpoint_parents` *(schema 14+)* maps endpoints in `attributes` other than 0 to their direct parent endpoint; a top-level endpoint has parent `0`. An endpoint whose parent the server does not know has no entry, and the map is `{}` when `attributes` is empty. A server that sends the field sends it with every message that carries node data; a test node imported from a dump without the field has none. The PartsList of the Descriptor cluster does not say this by itself: Root Node, Aggregator and Bridged Node endpoints may list every descendant, not only their children. The field states only where an endpoint sits; whether it is a bridged device or a part of a composed device is for the client to decide from the device types.

**node_updated** - A node's structure, availability or set of attributes changed. After a server restart, a node is unavailable until the device's first report has been applied, and then becomes available in a `node_updated` carrying the reported values. Other `node_updated` events with `available: false` can arrive while it waits. A node whose first report arrived before the server registered it is available at once, without such an update. After commissioning, a node can be sent once more when its first report has been applied

```json
{
  "event": "node_updated",
  "data": { ... }
}
```

**node_removed** - A node was decommissioned

```json
{
  "event": "node_removed",
  "data": 1
}
```

### Attribute Events

**attribute_updated** - An attribute value changed. Values from a node's first report, after a server restart or after commissioning, are not sent this way. A removed attribute is sent with the value `null`, the same as a `null` value of a nullable attribute, also when the server only finds the removal while it rebuilds the node data (after a first report, a reconnect from unavailable or a structure change). Later `node_updated` events no longer contain it. Attributes of an endpoint the device no longer has are not sent this way

```json
{
  "event": "attribute_updated",
  "data": [1, "1/6/0", true]
}
```

Format: `[node_id, "endpoint/cluster/attribute", value]`

### Endpoint Events

**endpoint_added** - An endpoint was added to a node (bridges)

```json
{
  "event": "endpoint_added",
  "data": {
    "node_id": 1,
    "endpoint_id": 3
  }
}
```

**endpoint_removed** - An endpoint was removed from a node

```json
{
  "event": "endpoint_removed",
  "data": {
    "node_id": 1,
    "endpoint_id": 3
  }
}
```

### Matter Events

**node_event** - A Matter event occurred (e.g., button press, switch position)

```json
{
  "event": "node_event",
  "data": {
    "node_id": 1,
    "endpoint_id": 1,
    "cluster_id": 59,
    "event_id": 1,
    "event_number": 12345,
    "priority": 1,
    "timestamp": 1704067200000,
    "timestamp_type": 1,
    "data": { "newPosition": 1 }
  }
}
```

### Subscription Events

**subscription_report** *(schema 14+)* - A report after the priming report of a subscription opened with `subscribe`

Sent only to the connection that opened the subscription, also when it has not called `start_listening`.

```json
{
  "event": "subscription_report",
  "data": {
    "node_id": 1,
    "subscription_id": 2864434397,
    "attributes": { "1/6/0": true },
    "events": []
  }
}
```

`attributes`, `events`, `attribute_status`, `event_status` and `data_versions` have the shapes of the `read` result.

Like `node_event`, `subscription_report` is queued under backpressure: when a connection does not read fast enough
and its outgoing queue passes the limit, the oldest queued node events and reports are dropped.
`subscription_ended` is never dropped; it is sent ahead of reports still queued. A report for a subscription can
therefore arrive after its `unsubscribe` response or after its `subscription_ended`. Ignore reports for
subscriptions you no longer track.

**subscription_ended** *(schema 14+)* - A subscription opened with `subscribe` ended without `unsubscribe`

Sent only to the owning connection, for example when the node was removed or the device stopped reporting.

```json
{
  "event": "subscription_ended",
  "data": { "node_id": 1, "subscription_id": 2864434397 }
}
```

### Server Events

**server_info_updated** - Server configuration changed (e.g., credentials set)

```json
{
  "event": "server_info_updated",
  "data": {
    "fabric_id": 1234567890,
    "compressed_fabric_id": 9876543210,
    "schema_version": 15,
    "min_supported_schema_version": 11,
    "sdk_version": "matter-server/1.1.7 (matter.js/0.17.5-alpha)",
    "wifi_credentials_set": true,
    "thread_credentials_set": true,
    "bluetooth_enabled": true
  }
}
```

**server_shutdown** - Server is shutting down

```json
{
  "event": "server_shutdown",
  "data": {}
}
```

**thread_diagnostics_updated** - A Thread network's diagnostics batch changed (schema 12)

Streamed as diagnostics are collected from Border Routers. On first collection for a network the
batch arrives incomplete and is refined over the ~20 s window (a `partialReason` marks incomplete /
failed batches; it is absent once complete). **Delivered only to connections that have issued a
Thread request** (`get_thread_diagnostics` / `get_thread_border_routers`) during their lifetime, so
older clients that don't understand the event never receive it.

```json
{
  "event": "thread_diagnostics_updated",
  "data": {
    "extPanIdHex": "1122334455667788",
    "networkName": "MyThreadNet",
    "collectedAt": 1730000000000,
    "source": "meshcop",
    "nodes": [],
    "partialReason": "in_progress"
  }
}
```

**network_topology_updated** *(schema 13+)* - The derived network graph changed

Carries the same `NetworkTopology` payload as `get_network_topology`, debounced and latest-wins
coalesced, plus a slow periodic refresh so sleepy-device drift is eventually reflected.
**Delivered only to connections that have issued `get_network_topology`** during their lifetime, so
pre-schema-13 clients never receive it.

**webrtc_callback** *(schema 12+)* - A camera signalled for a WebRTC session

The camera's half of the WebRTC signalling: its offer, its answer, its ICE candidates and its end of
the session, each carrying `event_type`, `webrtc_session_id`, `node_id`, `endpoint_id`, `fabric_index`
and a per-type `data`, which is `null` on a callback that carried no payload. An event of a session
started with a `client_session_key` also carries that key as `client_session_key`.

```json
{
  "event": "webrtc_callback",
  "data": {
    "event_type": "offer",
    "webrtc_session_id": 3,
    "node_id": 1,
    "endpoint_id": 1,
    "fabric_index": 1,
    "data": {
      "sdp": "v=0\r\n...",
      "ice_servers": [{ "urls": ["stun:stun.example.org:3478"] }],
      "ice_transport_policy": "all"
    }
  }
}
```

| `event_type` | `data` |
|---|---|
| `offer` | `{ sdp, ice_servers?, ice_transport_policy? }`. Answer it with `camera_provide_answer` |
| `answer` | `{ sdp }` |
| `ice_candidates` | `{ ice_candidates: [{ candidate, sdpMid, sdpMLineIndex }] }`. Send yours with `camera_provide_ice_candidates` |
| `end` | `{ reason }`, the cluster's `WebRTCEndReasonEnum` as a number |

**Delivered only to connections that have issued a WebRTC command** — `camera_start_stream`,
`camera_provide_answer`, `camera_provide_ice_candidates` or `send_webrtc_provider_command` — during
their lifetime, so a client that never asked for a session never receives an event type it does not
know.

Among those connections it is **routed to the one that owns the session**: a session opened by
`camera_start_stream` reaches the connection that opened it and no other, for every event type,
including the camera's `end`. Its events wait until the `camera_start_stream` response is sent. Such a
client does not need the `end` event: `camera_session_ended` reports every end of its session, the
camera's own included.

A session this server holds no record of reaches every opted-in connection instead: nothing names an
owner for it, and withholding the signalling would strand a session no client could complete. Three
cases reach that. A session opened on the raw `send_webrtc_provider_command` route registers nothing
with the camera subsystem, so its signalling is broadcast — including to a client driving a managed
session on the same camera. An event for a session whose record has already been dropped is broadcast
too. So is an event that arrives in the window between the server registering a session with its local
WebRTC requestor and recording it — the requestor delivers no signalling command naming a session it has
not registered, the camera's offer included (it holds such a command while the server asks for a new
session, else refuses it with `NOT_FOUND`), so nothing arrives before that registration.

**camera_session_ended** *(schema 14+)* - A session this connection opened ended without its own command

```json
{
  "event": "camera_session_ended",
  "data": { "node_id": 1, "endpoint_id": 1, "webrtc_session_id": 3, "cause": "peer", "reason": 2 }
}
```

A client that opens sessions with `camera_start_stream` can listen here alone to learn that a session ended. The event is sent for every end the client did not ask for itself, the camera's own `End` included. The camera's `End` still arrives as a `webrtc_callback` `end` event as well, for clients of the raw route. A session started with a `client_session_key` carries that key as `client_session_key`; a session the camera lost because it gave the id to a new session carries the old session's key.

| `cause` | What happened |
|---|---|
| `peer` | The camera sent `End`. `reason` is its `WebRTCEndReasonEnum` value, present when the camera stated one. |
| `other_connection` | Another connection sent `camera_stop_stream`, or `EndSession` through `device_command`. Any connection may end any of this server's sessions: the camera's own `PeerNodeID` and fabric check decides that, not this server's records. |
| `camera_restarted` | The camera restarted. Either the camera reported a `StartUp` event and then, within 30 seconds, the first change of that endpoint's `CurrentSessions` no longer lists the session, or the camera gave the session's id to a new session. A `CurrentSessions` the server reads from its own copy of the camera's state, without a change from the camera, does not count. A camera hands out only an id it no longer holds: the Matter SDK camera numbers sessions from 0 again after a reboot. An id can also come back after the camera's counter wrapped, so this cause can name a session that ended without a restart. From then on the id's signalling goes to whoever opened the new session. |
| `camera_dropped` | A report of the camera's `CurrentSessions` no longer lists the session, without an `End` and not counted as a restart (see `camera_restarted`). |
| `node_removed` | The node was removed from the fabric. |

The server reads `CurrentSessions` from the node's subscription. It ends a session there only after a report listed the session and a later report no longer does, because a report built before the camera answered the offer does not list the new session yet. The attribute has no N (non-volatile) quality (§11.5.5), so it is not persistent data (§7.12.1) and a camera can start with an empty list after a reboot. A node that goes unavailable does not end its sessions: media can still flow, and the browser detects a failed connection itself. Without a subscription (`--disable-auto-subscription`) the server sees no reports, so neither cause comes from a report: only a reissued id ends a session, as `camera_restarted`.

Delivery:

- **Only to connections that have issued a camera command** — any `camera_*` command. `send_webrtc_provider_command` does not count: it exists since schema 12, so issuing it does not show that a client knows these events. A client that drives sessions only through `send_webrtc_provider_command` and wants these events sends any `camera_*` command once, for example `camera_get_capabilities`. A pre-schema-14 client never receives an event type it does not know.
- Among those, **to the connection that opened the session**.
- Never to the connection whose `camera_stop_stream` or `device_command` `EndSession` ended it. That connection has the answer to its own command, and a second report of the same fact would give it two messages with no order between them.
- A session this server holds no record of — one opened on the raw `send_webrtc_provider_command` route — is announced to every other such connection instead. Nothing names an owner, so withholding it would tell nobody; `webrtc_callback` broadcasts such a session's signalling for the same reason.

Three endings send nothing, because the client already knows or cannot be told:

| Ending | Why no event |
|---|---|
| The client's own `camera_stop_stream`, or its own `EndSession` on the `device_command` route | That command's response is the answer |
| The owning connection closed | The only connection this concerns is the one that went away |
| The server is shutting down | Every socket is closed before the sessions are ended; the `server_shutdown` event is what a client sees |

When `EndSession` fails:

- With anything but the camera's `NOT_FOUND`: the session is still open and is not announced. The next stop, disconnect or shutdown reaches it again. When a report or a peer `End` already showed the session gone, it ends with that cause (`camera_dropped`, `camera_restarted` or `peer`) and is announced to its owner.
- With `NOT_FOUND`: the camera states it holds no such session. The server's records go, and the owner is told even though the command failed. When a report or a peer `End` already showed the session gone, the event names that cause, also to a requester that is the owner, because its command did not end the session.
- For an id no record named, nothing is announced, because there was no session on either side to report.

`send_webrtc_provider_command` cannot send `EndSession` at all.

**camera_stream_evicted** *(schema 14+)* - The server deallocated a stream to make room for a request

```json
{
  "event": "camera_stream_evicted",
  "data": { "node_id": 1, "endpoint_id": 1, "kind": "video", "stream_id": 7 }
}
```

- `kind` is `"video"` or `"snapshot"`, the two kinds the make-room step can take. An audio stream holds neither an encoder nor a share of the camera's encoded pixel rate.
- The id is gone for good. Where the server allocates a replacement for the same range, the camera issues a new id, and a client still holding the old one has to allocate again.
- Sent to every connection that has issued a camera command, including the one the room was made for: no record says which connection holds a stream.
- For a video stream, that caller also reads the same ids in its `camera_start_stream` response under `video.evicted_stream_ids`. For a snapshot stream this event is the only report, because that field carries video stream ids.

When the server takes a stream is described under **Making room** in `camera_start_stream`.

## Attribute Path Format

Attribute paths use the format: `endpoint/cluster/attribute`

- `1/6/0` - Endpoint 1, OnOff cluster (6), OnOff attribute (0)
- `0/40/1` - Endpoint 0, BasicInformation cluster (40), VendorName attribute (1)
- `*/6/*` - All endpoints, OnOff cluster, all attributes (wildcard)

A number that is not a valid id of its kind as matter.js defines it (for example cluster 32768, above the standard
cluster range that ends at 0x7fff) fails the command with `InvalidArguments`.

A value of a cluster, attribute or event that the server's data model does not know (for example a manufacturer
cluster without a custom cluster definition, or an attribute newer than the server) is sent as decoded from the TLV:
a structure becomes an object keyed by the member's tag number (`{"1": 5, "3": {"0": "a"}}`), bytes become base64,
lists become arrays. This also applies to the event data of `node_event`, which is otherwise keyed by field name.
Exception: the `FeatureMap` of an unknown cluster is sent as `{}`, because matter.js cannot decode its bits without the
cluster definition.

## Common Cluster IDs

| Cluster | ID | Description |
|---------|-----|-------------|
| Identify | 3 | Identify device |
| Groups | 4 | Group membership |
| OnOff | 6 | On/Off control |
| LevelControl | 8 | Dimming/level |
| Descriptor | 29 | Endpoint descriptor |
| BasicInformation | 40 | Device information |
| OtaSoftwareUpdateRequestor | 42 | OTA updates |
| ColorControl | 768 | Color/temperature |
| DoorLock | 257 | Door locks |
| WindowCovering | 258 | Blinds/shades |
| Thermostat | 513 | HVAC control |

## Schema Version

The current schema version is **16** (minimum supported **11**). Commands and events are marked with the schema that added them, for example **(schema 14+)**; see [the schema changelog](websocket-api-schema-changelog.md) for what each version added. The server reports `schema_version` and `min_supported_schema_version` in the initial connection message and via `server_info`. Clients should verify that the server's `schema_version` is within their supported range.

## BigInt Handling

Node IDs and some other fields (e.g., `fabric_id`, `compressed_fabric_id`, `event_number`, `timestamp`) may be BigInt values that exceed `Number.MAX_SAFE_INTEGER`. The server uses a custom JSON serializer that:

- Serializes BigInt values as unquoted numbers in JSON (e.g., `18446744069414584320` instead of `"18446744069414584320"`), at full 64-bit width for positive and negative values
- Because JSON has only a single numeric literal type, clients must use a parser or configuration that preserves large integer literals (or field-aware handling for known ID/counter fields) rather than relying on a drop-in `JSON.parse` replacement
- Standard JSON parsing that eagerly maps all numbers to IEEE-754 doubles may silently lose precision for these values instead of throwing an error; avoid using such parsers for Matter IDs and counters
- Non-JavaScript clients should use JSON parsing options/libraries that can keep large integers as big-integer types for these fields (for example: Python's `json` or `orjson`, which read 64-bit integers exactly — the bundled Python client uses `orjson` — Java's `BigInteger`-aware parsers, or Go's `encoding/json` with `UseNumber` combined with `math/big.Int`)
- The `@matter-server/ws-client` package handles this automatically

## Error Codes

Error codes match the [Python Matter Server](https://github.com/matter-js/python-matter-server) for API compatibility.

| Code | Name | Description |
|------|------|-------------|
| 0 | UnknownError | Generic/unknown error |
| 1 | NodeCommissionFailed | Node commissioning failed |
| 2 | NodeInterviewFailed | Node interview failed |
| 3 | NodeNotReady | Node is not ready (offline or not yet interviewed) |
| 4 | NodeNotResolving | Node not resolving (CASE session establishment failed) |
| 5 | NodeNotExists | Node does not exist |
| 6 | VersionMismatch | SDK version mismatch |
| 7 | SDKStackError | SDK/Stack error |
| 8 | InvalidArguments | Invalid command arguments |
| 9 | InvalidCommand | Invalid/unknown command |
| 10 | UpdateCheckError | OTA update check failed |
| 11 | UpdateError | OTA update failed |
| 100 | IcdMultiAdmin | OHF extension (not in Python Matter Server). ICD registration rejected because other-vendor administrator fabrics may not support LIT. `details` is a JSON string: `{"message": string, "admin_vendor_ids": number[]}` |
| 101 | OtaUploadError | OHF extension (not in Python Matter Server). `initiate_ota_upload` or `POST /ota-upload/<upload_id>` failed: corrupt image, unknown/expired/already-used upload id, disabled OTA support, or store failure |
| 102 | CameraStreamIncompatible | OHF extension. The camera, the offer or the request rules the stream out; `reason` says which. `details` is a JSON string: `{"message": string, "reason": "codec" \| "bounds" \| "feature" \| "capability" \| "offer" \| "no_media" \| "level", "track"?: "video" \| "audio", "feature"?: string, "device": string[], "requested": string[], "bound"?: {"field": string, "requested": string, "limit": string}, "device_status"?: number}`. See [camera error details](#camera-error-details) |
| 103 | CameraResourceExhausted | OHF extension. The camera refused the allocation for lack of capacity. `details` is a JSON string: `{"message": string, "allocated": [{"kind": "video" \| "audio" \| "snapshot", "stream_id": number, "reference_count": number}], "max_concurrent_encoders"?: number, "max_encoded_pixel_rate"?: number}`. See [camera error details](#camera-error-details) |
| 104 | CameraStreamInUse | OHF extension. `camera_release_stream` targeted a stream a listener still references. `details` is a JSON string: `{"message": string, "stream_id": number, "reference_count"?: number}`. See [camera error details](#camera-error-details) |
| 105 | CameraNotSupported | OHF extension. The endpoint lacks a cluster the camera command needs. `details` is a JSON string: `{"message": string, "missing_clusters": number[]}`. See [camera error details](#camera-error-details) |
| 106 | CameraPrivacyMode | OHF extension. The camera's privacy switch forbids the call. `details` is a JSON string: `{"message": string, "modes": string[], "device_status": number}`. See [camera error details](#camera-error-details) |
| 107 | LockScheduleNotSupported | OHF extension. The endpoint has no Door Lock cluster, or the lock does not support the schedule type. `details` is a JSON string: `{"message": string, "schedule"?: "week_day" \| "year_day" \| "holiday", "feature"?: "WeekDayAccessSchedules" \| "YearDayAccessSchedules" \| "HolidaySchedules"}`; `feature` is absent when the endpoint has no Door Lock cluster, `schedule` for `lock_get_schedule_capabilities` |

### Camera error details

**102 CameraStreamIncompatible.**

`reason` states one thing per value, so no other field has to be read to tell two failures apart. Where a client can act on each is fixed:

- `codec` and `bounds`: in the command's arguments.
- `offer` and `level`: in the SDP the client sends.
- `feature`, `capability` and `no_media`: in neither; no narrowing of this request reaches them.

| `reason` | Meaning |
|---|---|
| `codec` | The codec lists do not overlap |
| `bounds` | The requested range cannot be served. `bound` names the single caller bound when the server ruled it out before asking the camera |
| `feature` | The camera's `FeatureMap` does not advertise what the request needs. The `feature` field names it as `camera_get_capabilities`'s `features` spells it: `Video`, `Audio` or `Snapshot` for a demanded track, `Watermark` / `OnScreenDisplay` for a demanded overlay. An overlay refusal carries `track: "video"` on `camera_start_stream` and no `track` on `camera_snapshot`; it is answered by not asking for that overlay |
| `capability` | The camera advertises the feature but states no capability the request could use: an empty `snapshot.capabilities`, or `audio` capabilities naming no codec, sample rate or bit depth |
| `offer` | The `sdp` the caller sent rejects this track's media section (`m=` line with port 0), states a direction that will not receive it (`a=sendonly`, `a=inactive`), or carries no such section at all. `track` names the kind; `requested` carries the caller's own codec list for it, empty when it stated none |
| `no_media` | A `camera_start_stream` request left nothing for the offer to carry: `video: false` with `audio: false`, or one track declined while the other was left to the server and could not be resolved. No `track`; `device` and `requested` both empty. Answered by asking for at least one track — unless the camera advertises neither `Audio` nor `Video`: then the same shape answers a request that left both tracks to the server, and no track can be asked for at all. `features` from `camera_get_capabilities` tells the two apart |
| `level` | The camera and the peer share a codec, but for every shared one the `a=fmtp` record states a decode ceiling the server cannot read: a level outside the codec's level tables, or a capability parameter whose value is not a whole number. No ceiling could be held against the stream. `requested` names the offered codecs whose ceiling could not be read |

Fields:

- `feature` is carried by `reason: "feature"` only.
- `track` names which `camera_start_stream` track the failure is about. It is absent when the failure is about the request as a whole (`no_media`) or about a command that resolves no track.
- `device` / `requested` are codec names in the other cases. `requested` is the codec the request resolved to, which is the caller's own choice when it stated one.
- `bound` is reported by `camera_start_stream` only. A `camera_snapshot` ceiling that excludes every capability answers `reason: "bounds"` without it.
- `bound.field` is the hint key in the spelling `camera_start_stream` takes back: `min_resolution`, `min_frame_rate` or `min_bit_rate` under `video`, `sample_rate` or `channel_count` under `audio`.
- `bound.requested` is the value the caller stated. `bound.limit` is what it ran into: the ceiling in force after every narrowing, or the set of values the device lists when it answers with a set, such as for `sample_rate`.
- An offer's `a=fmtp` limits narrow only the codec that stated them, so the same offer can produce a different `bound.limit` for a different codec.
- `device_status` is the Matter status a device rejection answered with.

A caller that asks for audio and gets none can also see error 103 (capacity), error 7 (`SDKStackError`: the device answered with no stream id, or with the id of a stream it no longer lists), or error 0 (`UnknownError`: an unrecognized device status, or a request the server could not encode) instead of this code.

**103 CameraResourceExhausted.** The camera answered `ResourceExhausted` and the allocation ladder found nothing else to try.

- `ResourceExhausted` is all the camera states. Which resource ran out is not part of it, so the message names none.
- `max_concurrent_encoders` and `max_encoded_pixel_rate` are the camera's own attributes, reported whatever kind was refused, and only when the camera states them.
- `allocated` lists the streams that hold the capacity, which is not always the kind that was asked for:
  - A refused video or snapshot allocation lists every allocated video stream, referenced or not, plus the snapshot streams with `hardware_encoder` set. For a video allocation, a stream the request itself deallocated is not listed.
  - A refused audio allocation lists the audio streams.

**104 CameraStreamInUse.** Raised by `camera_release_stream`.

- The refusal is always the camera's own `INVALID_IN_STATE`.
- `reference_count` is the count the server last read, present only when that cached count is above zero.
- Every other outcome about the stream is the camera's answer, forwarded.

**105 CameraNotSupported.**

- `camera_start_stream` requires both the AV Stream Management cluster and the WebRTC Provider cluster, and raises this when either is missing.
- `camera_get_capabilities`, `camera_snapshot` and `camera_release_stream` check only the AV Stream Management cluster. A camera missing just the WebRTC Provider cluster still answers those three normally.
- `camera_provide_answer` and `camera_provide_ice_candidates` check neither and never raise this code. They invoke a provider command on a session the camera already holds, through the same invoke path as `send_webrtc_provider_command`, so an endpoint without the WebRTC Provider cluster fails exactly as it does there.
- `missing_clusters` names the absent cluster ids, so one entry means the other cluster is there.
- An endpoint the node does not have lacks both clusters, and `missing_clusters` names both.

**106 CameraPrivacyMode.** Raised by `camera_start_stream` and `camera_snapshot`.

- `modes` names every switch from `camera_get_capabilities`'s `privacy` that forbids this call — `hard_mode_on`, `soft_livestream_mode_enabled`, `soft_recording_mode_enabled` — not only the one the camera answered on. The device reports one status for all of them and states no order between them.
- It is a device state, not a request the client can change: no other codec or bound succeeds while the switch is on. That is why it is not error 102.
- The refusal is always the camera's own `INVALID_IN_STATE`, reported in `device_status`. The server checks no switch before the invoke: the switches are read from a subscription-backed view that can lag in either direction, and a refusal decided on a stale "on" would leave no path that reaches the device.
- `INVALID_IN_STATE` also answers several things that are not privacy — a `turns:` ICE server on a camera whose `UTCTime` is null, among others. An `INVALID_IN_STATE` that no reported switch covers is answered as error 0 with the device's own status, not blamed on privacy.

## Python Matter Server Compatibility

This API is designed to be compatible with the [Python Matter Server](https://github.com/matter-js/python-matter-server) WebSocket API.

### Stub Commands

| Command | Status | Notes |
|---------|--------|-------|
| `subscribe_attribute` | Not supported | Answers `InvalidCommand`. The server subscribes to all attributes on its own (unless it runs with `--disable-auto-subscription`); use `subscribe` (schema 14) for a subscription of your own |

### Matter.js-Only Commands

These commands are available only in the Matter.js server and not in the Python Matter Server:

| Command | Description |
|---------|-------------|
| `get_loglevel` | Get current console and file log levels |
| `set_loglevel` | Temporarily change log levels (resets on restart) |
| `get_icd_state` | Get ICD Check-In state for a node |
| `register_icd` | Register this controller as an ICD Check-In client |
| `unregister_icd` | Drop this controller's ICD Check-In registration |
| `resync_icd` | Drop the local ICD registration and reconnect (with `--disable-auto-subscription`: only drop it, unless the node's auto subscription is enabled) |
| `get_network_topology` | Return the Thread/Wi-Fi network as a graph (schema 13+) |
| `initiate_ota_upload` | Reserve an id for the `POST /ota-upload/<upload_id>` HTTP endpoint (schema 13+) |
| `send_webrtc_provider_command` | Send `ProvideOffer`, `SolicitOffer`, `ProvideAnswer` or `ProvideIceCandidates` to a camera endpoint yourself (schema 12+) |
| `camera_get_capabilities` | Report a camera endpoint's stated capabilities and current stream allocations (schema 14+) |
| `camera_start_stream` | Allocate or reuse a video/audio stream and open a WebRTC session on it (schema 14+) |
| `camera_provide_answer` | Answer the offer a camera sent for a session, as `ProvideAnswer` (schema 14+) |
| `camera_provide_ice_candidates` | Trickle ICE candidates into a session, as `ProvideIceCandidates` (schema 14+) |
| `camera_stop_stream` | End a WebRTC session, keeping the stream allocation (schema 14+) |
| `camera_snapshot` | Capture one still frame from a camera endpoint (schema 14+) |
| `camera_release_stream` | Deallocate a stream nothing references (schema 14+) |
| `read` | Read attributes and events in one Matter Read request (schema 14+) |
| `subscribe` | Open a Matter subscription owned by the connection (schema 14+) |
| `unsubscribe` | End a subscription opened with `subscribe` (schema 14+) |
| `enable_auto_subscription` | Switch the server's own subscription to one node on, with `--disable-auto-subscription` (schema 14+) |
| `disable_auto_subscription` | Switch the server's own subscription to one node off again (schema 14+) |
| `parse_onboarding_payload` | Decode a QR code or manual pairing code without contacting a device (schema 14+) |
| `batched_device_commands` | Send several commands to one node in a single InvokeRequest (schema 14+) |
| `write_atomic_attribute` | Write an attribute with the Atomic quality inside one atomic write (schema 15+) |
| `lock_get_schedule_capabilities` | Report which Door Lock schedule types a lock supports and how many entries each holds (schema 16+) |
| `lock_set_week_day_schedule`, `lock_get_week_day_schedule`, `lock_clear_week_day_schedule` | Door Lock Week Day schedules (schema 16+) |
| `lock_set_year_day_schedule`, `lock_get_year_day_schedule`, `lock_clear_year_day_schedule` | Door Lock Year Day schedules (schema 16+) |
| `lock_set_holiday_schedule`, `lock_get_holiday_schedule`, `lock_clear_holiday_schedule` | Door Lock Holiday schedules (schema 16+) |

### Data Differences

| Field | Python | Matter.js |
|-------|--------|-----------|
| `MatterNode.attribute_subscriptions` | Tracks per-node subscriptions | Always empty array |
| Test node IDs | `>= 900000` | `>= 0xFFFF_FFFE_0000_0000` |
| `MatterNode.endpoint_parents` | Not sent | Direct parent endpoint of each endpoint whose parent is known |

### Behavioral Differences

- **Fabric Label**: `set_default_fabric_label` with null or an empty label resets to "HomeAssistant" instead of clearing. The argument itself is required: a message that states no `label` is refused with error 8 rather than resetting
- **Attribute Subscriptions**: All attributes are subscribed automatically (unless the server runs with `--disable-auto-subscription`); the `attribute_subscriptions` field is not used
- **Test Nodes**: Use high bigint range to prevent collision with real Matter node IDs
- **Malformed `args`**: An `args` that is not a JSON object is refused with error 8. The Python Matter
  Server fails while decoding the frame instead, with an error its message handler does not catch, and
  closes the connection without answering the request
- **Unknown argument keys**: The `camera_*` commands and `send_webrtc_provider_command` refuse an
  argument key they do not know with error 8, listing the keys they accept. The Python Matter Server
  ignores unknown keys (`parse_arguments` is called with `strict=False`). The difference is confined to
  commands the Python server does not have, and it is deliberate: a request whose argument was ignored
  gets a result nobody asked for
- **A missing required argument**: The Python server converts each argument against the handler's type
  hints, so a missing or mistyped one is error 8 for every command. Here each command checks its own
  arguments: the `camera_*` commands, `send_webrtc_provider_command`, `set_thread_dataset`,
  `set_wifi_credentials`, `set_default_fabric_label`, `read`, `subscribe` and `unsubscribe` answer error 8, while a command that hands
  `node_id` straight to the Matter conversion — `get_node`, `interview_node`, `ping_node` and the
  other node-targeted ones — reports a missing or non-numeric one as error 0 (`UnknownError`)
- **Node ID classes**: every node-targeted command refuses a `node_id` whose class can never name a
  node, with error 8 naming the class. Accepted are the Operational range (a commissioned node) and
  the Temporary Local range (this server's imported test nodes); a CASE Authenticated Tag, a PAKE key
  identifier, the Unspecified Node ID and the reserved ranges are refused (Matter Core specification
  § 2.5.5, Table 4). A Group Node ID is accepted by `write_attribute` and `device_command`, which
  multicast to the group, and refused by every other command, which needs one node's answer. Group id
  `0` is refused everywhere: the specification calls it the Null or unspecified Group ID, so it names
  no group (§ 2.5.4, Table 2). The
  Python Matter Server hands all of them to the node lookup and answers `NODE_NOT_EXISTS`, which says
  the node is not commissioned rather than that the argument could never name one
- **Commands that read no arguments**: `server_info`, `get_all_credentials`, `get_thread_border_routers`,
  `discover`, `get_loglevel` and `initiate_ota_upload` still require `args` to be an object when the
  message states one, although they read nothing from it
