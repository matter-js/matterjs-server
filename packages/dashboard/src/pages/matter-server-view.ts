/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/divider/divider";
import "@material/web/iconbutton/icon-button";
import "@material/web/list/list";
import "@material/web/list/list-item";
import { consume } from "@lit/context";
import { MdOutlinedTextField } from "@material/web/textfield/outlined-text-field.js";
import { isTestNodeId, MatterClient, MatterNode } from "@matter-server/ws-client";
import { mdiChevronRight, mdiMagnify } from "@mdi/js";
import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { clientContext, tickContext } from "../client/client-context.js";
import "../components/ha-svg-icon";
import { getDeviceIcon } from "../util/device-icons.js";
import { formatNodeAddress, getEffectiveFabricIndex } from "../util/format_hex.js";
import { ICD_CLUSTER_ID, icdBadge } from "../util/icd.js";
import { nodeCountText, nodeMatchesSearch, nodeSearchFromUrl, urlWithNodeSearch } from "../util/node-search.js";
import { offlineStatus } from "../util/node-status.js";
import "./components/footer";
import "./components/header";
import type { ActiveView } from "./components/header.js";
import "./components/server-details";

declare global {
    interface HTMLElementTagNameMap {
        "matter-server-view": MatterServerView;
    }
}

@customElement("matter-server-view")
class MatterServerView extends LitElement {
    @consume({ context: clientContext })
    public client!: MatterClient;

    @consume({ context: tickContext, subscribe: true })
    protected _tick = 0;

    @property()
    public nodes!: MatterClient["nodes"];

    @property()
    public activeView?: ActiveView;

    @property({ type: Boolean })
    public hasThreadDevices?: boolean;

    @property({ type: Boolean })
    public hasWifiDevices?: boolean;

    @state()
    private _search = nodeSearchFromUrl(window.location.href);

    private _syncSearchFromUrl = () => {
        this._search = nodeSearchFromUrl(window.location.href);
    };

    override connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener("popstate", this._syncSearchFromUrl);
    }

    override disconnectedCallback(): void {
        super.disconnectedCallback();
        window.removeEventListener("popstate", this._syncSearchFromUrl);
    }

    private _cachedNodes?: MatterClient["nodes"];
    private _cachedNodeEntries?: [string, MatterNode][];

    private getNodeEntries(nodes: MatterClient["nodes"]): [string, MatterNode][] {
        if (nodes !== this._cachedNodes) {
            this._cachedNodes = nodes;
            this._cachedNodeEntries = Object.entries(nodes);
        }
        return this._cachedNodeEntries!;
    }

    private _nodeAddress(node: MatterNode): string {
        return formatNodeAddress(
            getEffectiveFabricIndex(this.client.serverInfo.fabric_index, isTestNodeId(node.node_id)),
            node.node_id,
        );
    }

    private _handleSearchInput(event: Event) {
        if (!(event.target instanceof MdOutlinedTextField)) return;
        this._search = event.target.value;
        history.replaceState(history.state, "", urlWithNodeSearch(window.location.href, this._search));
    }

    override render() {
        const allNodes = this.getNodeEntries(this.nodes);
        const nodes = allNodes.filter(([_id, node]) => nodeMatchesSearch(node, this._search));

        return html`
            <dashboard-header
                title="Open Home Foundation Matter Server"
                .activeView=${this.activeView}
                .hasThreadDevices=${this.hasThreadDevices}
                .hasWifiDevices=${this.hasWifiDevices}
            ></dashboard-header>

            <!-- server details section -->
            <div class="container">
                <server-details></server-details>
            </div>

            <!-- Nodes listing -->
            <div class="container">
                <div class="nodes-header">
                    <b>Nodes</b>
                    <span class="node-count" role="status"
                        >${nodeCountText(nodes.length, allNodes.length, this._search)}</span
                    >
                    <md-outlined-text-field
                        class="node-search"
                        type="search"
                        label="Search nodes"
                        placeholder="Name, ID, vendor, product, serial"
                        .value=${this._search}
                        @input=${this._handleSearchInput}
                    >
                        <ha-svg-icon slot="leading-icon" .path=${mdiMagnify}></ha-svg-icon>
                    </md-outlined-text-field>
                </div>
                <md-list>
                    ${
                        nodes.length === 0 && allNodes.length > 0
                            ? html`<md-list-item><div slot="headline">No node matches the search</div></md-list-item>`
                            : nothing
                    }
                    ${nodes.map(([_id, node]) => {
                        const badge = icdBadge(node.attributes, node.available, node.disabled);
                        const status = offlineStatus(node);
                        return html`
                            <md-list-item type="link" href=${`#node/${node.node_id}`}>
                                <ha-svg-icon
                                    slot="start"
                                    class="device-icon"
                                    .path=${getDeviceIcon(node)}
                                ></ha-svg-icon>
                                <div slot="headline">
                                    Node ${node.node_id}
                                    <span class="hex-id">(${this._nodeAddress(node)})</span>
                                    ${status === undefined ? "" : html` <span class="status">${status.toUpperCase()}</span>`}
                                    ${
                                        badge
                                            ? html`<a
                                                  class="icd-badge icd-${badge.state}"
                                                  href="#node/${node.node_id}/0/${ICD_CLUSTER_ID}"
                                                  title=${badge.hint}
                                                  @click=${(e: Event) => e.stopPropagation()}
                                                  >ICD</a
                                              >`
                                            : ""
                                    }
                                </div>
                                <div slot="supporting-text">
                                    ${node.nodeLabel ? `${node.nodeLabel} | ` : nothing} ${node.vendorName} |
                                    ${node.productName}
                                </div>
                                <ha-svg-icon slot="end" .path=${mdiChevronRight}></ha-svg-icon>
                            </md-list-item>
                        `;
                    })}
                </md-list>
            </div>
            <dashboard-footer />
        `;
    }

    static override styles = css`
        :host {
            display: flex;
            background-color: var(--md-sys-color-background);
            box-sizing: border-box;
            flex-direction: column;
        }

        .container {
            padding: 16px;
            max-width: 95%;
            margin: 0 auto;
            flex: 1;
            width: 100%;
        }

        @media (max-width: 600px) {
            .container {
                padding: 16px 0;
            }
        }

        .nodes-header {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 8px 16px;
            padding: 12px 16px 4px;
            background-color: var(--md-sys-color-surface);
            color: var(--md-sys-color-on-surface);
        }

        .node-count {
            color: var(--text-color, rgba(0, 0, 0, 0.6));
            font-size: 0.9em;
        }

        .node-search {
            margin-left: auto;
            width: 320px;
            max-width: 100%;
        }

        @media (max-width: 600px) {
            .node-search {
                margin-left: 0;
                width: 100%;
            }
        }

        .device-icon {
            --icon-primary-color: var(--md-sys-color-on-surface-variant, #666);
        }

        span[slot="start"] {
            width: 40px;
            text-align: center;
        }

        .status {
            color: var(--danger-color);
            font-weight: bold;
            font-size: 0.8em;
            margin-left: 8px;
        }

        .icd-badge {
            margin-left: 4px;
            padding: 0 4px;
            border: 1px solid;
            border-radius: 4px;
            font-weight: bold;
            font-size: 0.8em;
            text-decoration: none;
        }

        .icd-badge.icd-offline {
            color: var(--danger-color);
            border-color: var(--danger-color);
        }

        .icd-badge.icd-lit {
            color: var(--success-color);
            border-color: var(--success-color);
        }

        .icd-badge.icd-sit {
            color: var(--text-color);
            border-color: var(--text-color);
        }

        .hex-id {
            color: var(--text-color, rgba(0, 0, 0, 0.6));
            font-size: 0.85em;
            word-break: break-all;
        }

        @media (max-width: 400px) {
            .hex-id {
                display: block;
                margin-top: 2px;
            }
        }
    `;
}
