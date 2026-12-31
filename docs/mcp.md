# MCP endpoint

The Matter Server can serve tools to AI assistants over the [Model Context Protocol](https://modelcontextprotocol.io) (MCP). An assistant uses the tools to look at the Matter network, for example to find out why a device is unavailable.

The endpoint is off by default.

## Enable the endpoint

Start the server with `--enable-mcp`, or set the environment variable `ENABLE_MCP=true`.

The endpoint then answers on the `/mcp` path of the web server, for example `http://localhost:5580/mcp`. It uses the Streamable HTTP transport and is stateless: every request is answered on its own, and the server keeps no session.

## Access

The endpoint has no authentication, like the WebSocket API. Everyone who can reach the port of the server can call the tools. Restrict access with `--listen-address` or with the firewall of the host.

A request from a web page of another origin is refused with status 403. This does not protect against DNS rebinding, where a web page makes its own host name point at the server. The WebSocket API has the same exposure.

## Tools

Most tools only read. Four tools change something, and they are marked as not read-only, so an MCP client can ask for a confirmation:

- `check_node_update` can ask the update source on the internet and download the update file to the server. An update that was already approved for the node can then continue.
- `interview_node` updates what the server has stored for a node.
- `resync_icd` removes the stored check-in registration of a node. The server then sends a new registration to the device.
- `set_log_level` changes the log level of the server.

`resync_icd` is also marked as destructive, because it removes the stored registration.

No tool commissions or removes a node, approves a software update or changes credentials.

Most read tools return what the server already knows. `ping_node` and `get_node_fabrics` also send a request to the node, and so do `read_attribute` and `get_network_topology` with `refresh`. `get_node_fabrics`, `read_attribute` and `interview_node` fail at once for a node that is not available or that sleeps now, so that the client does not wait until the node answers. `get_network_topology` with `refresh` waits at most 20 seconds for the nodes and then returns the stored topology.

| Tool                   | What it returns or does                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_server_info`      | The server version, the node ID of the controller, the number of nodes and of unavailable nodes, and whether Bluetooth and credentials are set |
| `list_nodes`           | Every node with its ID, availability, vendor, product, label, software version and Matter version. `unavailable_only` filters the list         |
| `get_node`             | The data of the list for one node, plus its endpoints with their device types and clusters                                                     |
| `ping_node`            | Whether one node answers an ICMP ping from the server host, for every IP address the server finds for it                                       |
| `get_node_fabrics`     | The smart home systems that control one node, each with its label and vendor                                                                   |
| `get_icd_state`        | The sleep behaviour of a battery-powered node, and when it is expected to check in next                                                        |
| `get_network_topology` | The Thread mesh and the Wi-Fi access points: the nodes, the border routers that a node has a link to, and the links with their strength        |
| `read_attribute`       | The raw attribute values of one cluster of one node, for what the other tools do not return                                                    |
| `check_node_update`    | Whether there is a software update for one node, with the new version                                                                          |
| `interview_node`       | Makes the server read all data of one node again                                                                                               |
| `resync_icd`           | Renews the check-in registration of a sleepy node that can use LIT mode                                                                        |
| `set_log_level`        | Sets the log level of the console, the log file or both                                                                                        |

The tools leave out the fabric IDs, the Wi-Fi name and the credentials. For that reason `read_attribute` does not read the Network Commissioning, Operational Credentials, Wi-Fi Network Management and Joint Fabric Datastore clusters.

A node ID above 2^53 does not fit a JSON number. The results write such an ID as plain digits, and the tools also accept it as a string of digits. `read_attribute` also writes an attribute value above 2^53, for example a Thread extended address, as plain digits.
