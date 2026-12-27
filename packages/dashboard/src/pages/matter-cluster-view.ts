/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { consume, provide } from "@lit/context";
import "@material/web/button/outlined-button";
import "@material/web/divider/divider";
import "@material/web/iconbutton/icon-button";
import "@material/web/iconbutton/outlined-icon-button";
import "@material/web/list/list";
import "@material/web/list/list-item";
import { isTestNodeId, type MatterClient, type MatterNode, toBigIntAwareJson } from "@matter-server/ws-client";
import { mdiAlertCircleOutline, mdiFilterOffOutline, mdiPencil, mdiPlay, mdiRefresh } from "@mdi/js";
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { clientContext, tickContext } from "../client/client-context.js";
import { clusters } from "../client/models/descriptions.js";
import { renderChipList } from "../components/chip-list.js";
import { showAlertDialog } from "../components/dialog-box/show-dialog-box.js";
import { showAttributeWriteDialog } from "../components/dialogs/dev/show-attribute-write-dialog.js";
import { showCommandInvokeDialog } from "../components/dialogs/dev/show-command-invoke-dialog.js";
import { renderSemanticTagChips } from "../components/semantic-tag-chips.js";
import "../components/ha-svg-icon";
import "../pages/components/node-details";
// Cluster command components (auto-register on import)
import { fireAndForget } from "../util/async-handler.js";
import { toNumber } from "../util/attribute-shapes.js";
import { computeActiveClusterFeatures } from "../util/cluster-features.js";
import { DevModeService } from "../util/dev-mode-service.js";
import { getEndpointLabel } from "../util/endpoint-label.js";
import { errorText } from "../util/error-text.js";
import {
    formatClusterIdLine,
    formatHex,
    formatNodeAddress,
    getEffectiveFabricIndex,
    mfrClusterVendorId,
} from "../util/format_hex.js";
import {
    decodeLabelList,
    describeLabelListEntry,
    FIXED_LABEL_CLUSTER_ID,
    LABEL_LIST_ATTR,
    USER_LABEL_CLUSTER_ID,
} from "../util/label-list.js";
import { decodeSemanticTagList, DESCRIPTOR_CLUSTER_ID, TAG_LIST_ATTR } from "../util/semantic-tags.js";
import { infoPanelStyles, notFoundStyles } from "../util/shared-styles.js";
import { loadVendorNames, vendorName } from "../util/vendor-names.js";
import {
    BaseClusterCommands,
    getClusterCommandsTag,
    rendersClusterCommandsWhenOffline,
} from "./cluster-commands/index.js";
import { bindingContext } from "./components/context.js";

declare global {
    interface HTMLElementTagNameMap {
        "matter-cluster-view": MatterClusterView;
    }
}

// Global attribute IDs range (0xFFF0-0xFFFF)
const GLOBAL_ATTRIBUTE_MIN = 0xfff0;
const GLOBAL_ATTRIBUTE_MAX = 0xffff;

// AcceptedCommandList global attribute (lists server-supported command IDs per cluster instance)
const ACCEPTED_COMMAND_LIST_ATTR = 0xfff9;

// FeatureMap global attribute (bitmap of cluster feature flags supported by this instance)
const FEATURE_MAP_ATTR = 0xfffc;

// How long to flash the refresh icon in success state.
const REFRESH_SUCCESS_MS = 600;

type RefreshState = "idle" | "loading" | "success";

function isGlobalAttribute(id: number): boolean {
    return id >= GLOBAL_ATTRIBUTE_MIN && id <= GLOBAL_ATTRIBUTE_MAX;
}

function clusterAttributes(attributes: { [key: string]: any }, endpoint: number, cluster: number) {
    // Extract attributes and sort by ID, with global attributes (0xFFF0-0xFFFF) always last
    return Object.keys(attributes)
        .filter(key => key.startsWith(`${endpoint}/${cluster}/`))
        .map(key => {
            const attributeKey = Number(key.split("/")[2]);
            return { key: attributeKey, value: attributes[key] };
        })
        .sort((a, b) => {
            const aIsGlobal = isGlobalAttribute(a.key);
            const bIsGlobal = isGlobalAttribute(b.key);

            // If one is global and the other isn't, non-global comes first
            if (aIsGlobal !== bIsGlobal) {
                return aIsGlobal ? 1 : -1;
            }
            // Otherwise sort by ID
            return a.key - b.key;
        });
}

@customElement("matter-cluster-view")
class MatterClusterView extends LitElement {
    @consume({ context: clientContext })
    public client!: MatterClient;

    @consume({ context: tickContext, subscribe: true })
    protected _tick = 0;

    @property()
    public node?: MatterNode;

    @provide({ context: bindingContext })
    @property()
    public endpoint!: number;

    @property()
    public cluster?: number;

    @state() private _devMode = DevModeService.active;

    // Per-attribute refresh state, keyed by attribute id (within the current ep/cluster)
    @state() private _refreshState: Record<number, RefreshState> = {};
    @state() private _unfilteredBusy: Record<number, boolean> = {};
    private _viewKey = "";

    private _unsubscribeDev?: () => void;

    override connectedCallback() {
        super.connectedCallback();
        this._unsubscribeDev = DevModeService.subscribe(active => {
            this._devMode = active;
        });
    }

    override disconnectedCallback() {
        super.disconnectedCallback();
        this._unsubscribeDev?.();
    }

    override render() {
        if (!this.node || this.endpoint == undefined || this.cluster == undefined) {
            return html`
                <dashboard-header title="Not found" backButton="#"></dashboard-header>
                <div class="not-found">
                    <ha-svg-icon .path=${mdiAlertCircleOutline}></ha-svg-icon>
                    <p>Node, endpoint, or cluster not found</p>
                    <md-outlined-button @click=${this._goBack}>Back</md-outlined-button>
                </div>
            `;
        }

        // Format node address for hex display
        const fabricIndex = getEffectiveFabricIndex(
            this.client.serverInfo.fabric_index,
            isTestNodeId(this.node.node_id),
        );
        const nodeHex = formatNodeAddress(fabricIndex, this.node.node_id);

        const clusterName = clusters[this.cluster]?.label ?? "Custom/Unknown Cluster";
        const vendorId = mfrClusterVendorId(this.cluster);
        if (vendorId !== undefined) {
            fireAndForget(loadVendorNames(this.client, [vendorId]).then(added => added && this.requestUpdate()));
        }
        const endpointLabel = getEndpointLabel(this.node, this.endpoint);

        return html`
            <dashboard-header
                .title=${`Node ${this.node.node_id} ${nodeHex}  |  Endpoint ${this.endpoint}${endpointLabel ? ` (${endpointLabel})` : ""}  |  Cluster ${this.cluster} (${clusterName})`}
                .backButton=${`#node/${this.node.node_id}/${this.endpoint}`}
            ></dashboard-header>

            <!-- node details section -->
            <div class="container">
                <node-details .node=${this.node}></node-details>
            </div>

            ${this._renderClusterInfoPanel()}

            <!-- Cluster commands section (if available for this cluster) -->
            ${this._renderClusterCommands()}

            <!-- Developer-mode commands panel -->
            ${this._devMode ? this._renderDevCommandsPanel() : nothing}

            <!-- Cluster attributes listing -->
            <div class="container">
                <md-list>
                    <md-list-item>
                        <div slot="headline">
                            <b
                                >Attributes of ${clusters[this.cluster]?.label ?? "Custom/Unknown"} Cluster on Endpoint
                                ${this.endpoint}</b
                            >
                        </div>
                        <div slot="supporting-text">${formatClusterIdLine(this.cluster, vendorName)}</div>
                    </md-list-item>
                    <md-divider></md-divider>
                    ${clusterAttributes(this.node.attributes, this.endpoint, this.cluster).map(
                        (attribute, index) => html`
                            <md-list-item class=${index % 2 === 1 ? "alternate-row" : ""}>
                                <div slot="headline">
                                    ${
                                        clusters[this.cluster!]?.attributes[attribute.key]?.label ??
                                        "Custom/Unknown Attribute"
                                    }
                                </div>
                                <div slot="supporting-text">
                                    AttributeId: ${attribute.key} (${formatHex(attribute.key)}) - Value type:
                                    ${clusters[this.cluster!]?.attributes[attribute.key]?.type ?? "unknown"}
                                </div>
                                <div slot="end" class="row-end">
                                    ${
                                        this._devMode
                                            ? this._renderAttributeDevActions(attribute.key, attribute.value)
                                            : nothing
                                    }
                                    ${
                                        toBigIntAwareJson(attribute.value).length > 30
                                            ? html`<md-outlined-button
                                                  @click=${() => {
                                                      this._showAttributeValue(attribute.value);
                                                  }}
                                              >
                                                  Show value
                                              </md-outlined-button>`
                                            : html`<code>${toBigIntAwareJson(attribute.value)}</code>`
                                    }
                                </div>
                            </md-list-item>
                        `,
                    )}
                </md-list>
            </div>
        `;
    }

    private _renderAttributeDevActions(attributeId: number, currentValue: unknown): TemplateResult {
        const meta = clusters[this.cluster!]?.attributes[attributeId];
        const online = this.node?.available === true;
        const state = this._refreshState[attributeId] ?? "idle";
        const refreshClasses = `dev-action refresh refresh-${state}`;

        return html`
            <span class="dev-actions">
                <md-outlined-icon-button
                    class=${refreshClasses}
                    title="Read attribute now"
                    aria-label="Read attribute now"
                    ?disabled=${!online || state === "loading"}
                    @click=${() => this._refreshAttribute(attributeId)}
                >
                    <ha-svg-icon .path=${mdiRefresh}></ha-svg-icon>
                </md-outlined-icon-button>
                <md-outlined-icon-button
                    class="dev-action unfiltered"
                    title="Read unfiltered (all fabrics) — shown only, not cached"
                    aria-label="Read attribute unfiltered"
                    ?disabled=${!online || this._unfilteredBusy[attributeId] === true}
                    @click=${() => this._readUnfiltered(attributeId)}
                >
                    <ha-svg-icon .path=${mdiFilterOffOutline}></ha-svg-icon>
                </md-outlined-icon-button>
                ${
                    meta?.writable
                        ? html`
                              <md-outlined-icon-button
                                  class="dev-action pencil"
                                  title="Write attribute…"
                                  aria-label="Write attribute"
                                  ?disabled=${!online}
                                  @click=${() => this._openAttributeWriteDialog(attributeId, currentValue, meta.label)}
                              >
                                  <ha-svg-icon .path=${mdiPencil}></ha-svg-icon>
                              </md-outlined-icon-button>
                          `
                        : nothing
                }
            </span>
        `;
    }

    private async _refreshAttribute(attributeId: number) {
        if (!this.node) return;
        // Snapshot the context at click time so a late-arriving response cannot leak
        // state into a different cluster view after navigation.
        const nodeId = this.node.node_id;
        const endpoint = this.endpoint;
        const cluster = this.cluster;
        const path = `${endpoint}/${cluster}/${attributeId}`;
        const isSameContext = () =>
            this.isConnected && this.node?.node_id === nodeId && this.endpoint === endpoint && this.cluster === cluster;

        this._refreshState = { ...this._refreshState, [attributeId]: "loading" };
        try {
            // Fabric-filtered to match the subscription: matter.js discards a read whose filtering
            // differs, so an unfiltered one would put values into the cache that nothing ever refreshes.
            const result = await this.client.readAttribute(nodeId, path, undefined, true);
            if (!isSameContext()) return;
            for (const [key, value] of Object.entries(result)) {
                this.node.attributes[key] = value;
            }
            this.requestUpdate();
            this._refreshState = { ...this._refreshState, [attributeId]: "success" };
            setTimeout(() => {
                if (!isSameContext()) return;
                if (this._refreshState[attributeId] === "success") {
                    this._refreshState = { ...this._refreshState, [attributeId]: "idle" };
                }
            }, REFRESH_SUCCESS_MS);
        } catch (err) {
            if (!isSameContext()) return;
            this._refreshState = { ...this._refreshState, [attributeId]: "idle" };
            const message = errorText(err);
            showAlertDialog({ title: "Read failed", text: message }).catch(alertErr =>
                console.error("Failed to show the read error", alertErr),
            );
        }
    }

    /**
     * Read across all fabrics for diagnostics. The result is displayed only — merging it would put
     * values into the attribute cache that the fabric-filtered subscription never refreshes.
     */
    private async _readUnfiltered(attributeId: number) {
        if (!this.node) return;
        const nodeId = this.node.node_id;
        const endpoint = this.endpoint;
        const cluster = this.cluster;
        const path = `${endpoint}/${cluster}/${attributeId}`;
        // The busy flag is cleared for the same view even while detached, since nothing resets it on
        // reconnect and the button would stay disabled forever.
        const isSameView = () =>
            this.node?.node_id === nodeId && this.endpoint === endpoint && this.cluster === cluster;
        const isSameContext = () => this.isConnected && isSameView();

        this._unfilteredBusy = { ...this._unfilteredBusy, [attributeId]: true };
        try {
            const result = await this.client.readAttribute(nodeId, path, undefined, false);
            if (!isSameContext()) return;
            showAlertDialog({
                title: "Unfiltered read (all fabrics)",
                text: path in result ? toBigIntAwareJson(result[path]) : "The device returned no value for this path.",
                asCodeBlock: true,
            }).catch(err => console.error("Failed to show the unfiltered read", err));
        } catch (err) {
            if (!isSameContext()) return;
            showAlertDialog({
                title: "Read failed",
                text: errorText(err),
            }).catch(alertErr => console.error("Failed to show the read error", alertErr));
        } finally {
            if (isSameView()) this._unfilteredBusy = { ...this._unfilteredBusy, [attributeId]: false };
        }
    }

    private _openAttributeWriteDialog(attributeId: number, currentValue: unknown, label: string) {
        if (!this.node || this.cluster === undefined) return;
        showAttributeWriteDialog({
            client: this.client,
            nodeId: this.node.node_id,
            endpointId: this.endpoint,
            clusterId: this.cluster,
            attributeId,
            label,
            currentValue,
        });
    }

    private _renderDevCommandsPanel(): TemplateResult {
        const clusterMeta = this.cluster !== undefined ? clusters[this.cluster] : undefined;
        const rawAcceptedList = this.node?.attributes[`${this.endpoint}/${this.cluster}/${ACCEPTED_COMMAND_LIST_ATTR}`];
        const acceptedList = Array.isArray(rawAcceptedList) ? (rawAcceptedList as number[]) : [];

        const commands = acceptedList
            .map(id => clusterMeta?.commands[id])
            .filter((cmd): cmd is NonNullable<typeof cmd> => cmd !== undefined)
            .sort((a, b) => a.id - b.id);

        const online = this.node?.available === true;

        return html`
            <div class="container">
                <details class="dev-commands-panel">
                    <summary>
                        <span class="dev-chip">DEV</span>
                        Commands
                    </summary>
                    <div class="dev-commands-content">
                        ${
                            commands.length === 0
                                ? html`<p class="empty">No invokable commands for this cluster.</p>`
                                : html`
                                      <ul class="command-list">
                                          ${commands.map(
                                              cmd => html`
                                                  <li class="command-row">
                                                      <div class="command-meta">
                                                          <span class="command-label">${cmd.label}</span>
                                                          <span class="command-sub"
                                                              >CommandId ${cmd.id} (${formatHex(cmd.id)}) ·
                                                              <code>${cmd.name}</code></span
                                                          >
                                                      </div>
                                                      <md-outlined-button
                                                          class="dev-invoke-button"
                                                          ?disabled=${!online}
                                                          @click=${() => this._openCommandInvokeDialog(cmd.id, cmd.name)}
                                                      >
                                                          <ha-svg-icon slot="icon" .path=${mdiPlay}></ha-svg-icon>
                                                          Invoke
                                                      </md-outlined-button>
                                                  </li>
                                              `,
                                          )}
                                      </ul>
                                  `
                        }
                    </div>
                </details>
            </div>
        `;
    }

    private _openCommandInvokeDialog(commandId: number, commandName: string) {
        if (!this.node || this.cluster === undefined) return;
        showCommandInvokeDialog({
            client: this.client,
            nodeId: this.node.node_id,
            endpointId: this.endpoint,
            clusterId: this.cluster,
            commandId,
            commandName,
        });
    }

    private _renderClusterInfoPanel(): TemplateResult | typeof nothing {
        const sections = new Array<TemplateResult>();
        for (const section of [
            this._renderFeaturesSection(),
            this._renderTagListSection(),
            this._renderLabelListSection(),
        ]) {
            if (section !== undefined) sections.push(section);
        }
        if (sections.length === 0) return nothing;

        return html`
            <div class="container">
                <div class="info-panel">${sections}</div>
            </div>
        `;
    }

    private _renderFeaturesSection(): TemplateResult | undefined {
        if (this.cluster === undefined || !this.node) return undefined;

        const clusterMeta = clusters[this.cluster];
        const knownFeatures = Object.values(clusterMeta?.features ?? {});
        if (knownFeatures.length === 0) return undefined;

        const featureMapValue = this.node.attributes[`${this.endpoint}/${this.cluster}/${FEATURE_MAP_ATTR}`];
        if (toNumber(featureMapValue) === undefined) return undefined;

        const activeFeatures = computeActiveClusterFeatures(featureMapValue, knownFeatures);

        return html`
            <div class="info-section">
                <div class="info-section-header">Active Features</div>
                ${
                    activeFeatures.length === 0
                        ? html`<p class="empty">No active features</p>`
                        : html`
                              <ul class="chip-list">
                                  ${activeFeatures.map(
                                      feature => html`
                                          <li class="chip" title="Bit ${feature.bit} (${feature.code})">
                                              ${feature.label}
                                          </li>
                                      `,
                                  )}
                              </ul>
                          `
                }
            </div>
        `;
    }

    private _renderTagListSection(): TemplateResult | undefined {
        if (this.cluster !== DESCRIPTOR_CLUSTER_ID || !this.node) return undefined;

        const tagListValue = this.node.attributes[`${this.endpoint}/${this.cluster}/${TAG_LIST_ATTR}`];
        const tagList = decodeSemanticTagList(tagListValue);
        if (tagList === undefined) return undefined;

        return html`
            <div class="info-section">
                <div class="info-section-header">Semantic Tags (TagList)</div>
                ${tagList.length === 0 ? html`<p class="empty">No semantic tags</p>` : renderSemanticTagChips(tagList)}
            </div>
        `;
    }

    private _renderLabelListSection(): TemplateResult | undefined {
        if (this.cluster !== USER_LABEL_CLUSTER_ID && this.cluster !== FIXED_LABEL_CLUSTER_ID) return undefined;
        if (!this.node) return undefined;

        const value = this.node.attributes[`${this.endpoint}/${this.cluster}/${LABEL_LIST_ATTR}`];
        const labelList = decodeLabelList(value);
        if (labelList === undefined) return undefined;

        const title = this.cluster === USER_LABEL_CLUSTER_ID ? "User Labels (LabelList)" : "Fixed Labels (LabelList)";

        return html`
            <div class="info-section">
                <div class="info-section-header">${title}</div>
                ${
                    labelList.length === 0
                        ? html`<p class="empty">No labels</p>`
                        : renderChipList(labelList.map(describeLabelListEntry))
                }
            </div>
        `;
    }

    private async _showAttributeValue(value: any) {
        showAlertDialog({
            title: "Attribute value",
            text: toBigIntAwareJson(value),
            asCodeBlock: true,
        });
    }

    private _renderClusterCommands() {
        if (this.cluster === undefined) return html``;
        if (!this.node?.available && !rendersClusterCommandsWhenOffline(this.cluster)) return html``;

        const tagName = getClusterCommandsTag(this.cluster);
        if (!tagName) return html``;

        // Dynamically render the registered cluster command component
        const componentHtml = `<${tagName}></${tagName}>`;
        const element = unsafeHTML(componentHtml);

        return html`
            <div class="container">
                <div id="cluster-commands-container">${element}</div>
            </div>
        `;
    }

    override updated(changedProperties: Map<string, unknown>) {
        super.updated(changedProperties);

        // Reset per-attribute read state when navigating to a different node/endpoint/cluster. Keyed on
        // the node id, not the property: `node` is a fresh object on every nodes_changed tick.
        const viewKey = `${this.node?.node_id ?? ""}/${this.endpoint}/${this.cluster}`;
        if (viewKey !== this._viewKey) {
            this._viewKey = viewKey;
            this._refreshState = {};
            this._unfilteredBusy = {};
            this._scrollCommandPanelIntoView();
        }

        // After render, find and configure the cluster commands component
        const container = this.shadowRoot?.getElementById("cluster-commands-container");
        if (container && this.node && this.endpoint !== undefined && this.cluster !== undefined) {
            const commandsElement = container.firstElementChild;
            if (commandsElement instanceof BaseClusterCommands) {
                commandsElement.node = this.node;
                commandsElement.endpoint = this.endpoint;
                commandsElement.cluster = this.cluster;
            }
        }
    }

    // Route change resets scroll to top; for clusters with a command panel land on the panel instead.
    private _scrollCommandPanelIntoView() {
        requestAnimationFrame(() => {
            const container = this.shadowRoot?.getElementById("cluster-commands-container");
            container?.scrollIntoView({ block: "start", behavior: "auto" });
        });
    }

    private _goBack() {
        history.back();
    }

    static override styles = [
        notFoundStyles,
        infoPanelStyles,
        css`
            :host {
                display: block;
                background-color: var(--md-sys-color-background);
                color: var(--md-sys-color-on-background);
            }

            .header {
                background-color: var(--md-sys-color-primary);
                color: var(--md-sys-color-on-primary);
                --icon-primary-color: var(--md-sys-color-on-primary);
                font-weight: 400;
                display: flex;
                align-items: center;
                padding-right: 8px;
                height: 48px;
            }

            md-icon-button {
                margin-right: 8px;
            }

            .flex {
                flex: 1;
            }

            .container {
                padding: 16px;
                max-width: 95%;
                margin: 0 auto;
            }

            .status {
                color: var(--danger-color);
                font-weight: bold;
                font-size: 0.8em;
            }

            md-list-item.alternate-row {
                background-color: var(--md-sys-color-surface-container-low);
            }

            .row-end {
                display: flex;
                align-items: center;
                gap: 8px;
            }

            /* Framed dev-mode actions, clearly separated from the value display. */
            .dev-actions {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding-right: 10px;
                margin-right: 2px;
                border-right: 1px solid var(--md-sys-color-outline-variant);
            }

            .dev-action {
                /* Compact, visible outlined frame in dev-mode accent (deep violet). */
                --md-outlined-icon-button-container-width: 32px;
                --md-outlined-icon-button-container-height: 32px;
                --md-outlined-icon-button-icon-size: 18px;
                --md-outlined-icon-button-outline-color: var(--dev-color);
                --md-outlined-icon-button-outline-width: 1px;
                --md-outlined-icon-button-icon-color: var(--dev-color);
                --md-outlined-icon-button-hover-state-layer-color: var(--dev-color);
                --md-outlined-icon-button-focus-state-layer-color: var(--dev-color);
                --md-outlined-icon-button-pressed-state-layer-color: var(--dev-color);
                --icon-primary-color: var(--dev-color);
                /* Round container kept constant so the success-fill transitions smoothly. */
                border-radius: 9999px;
                background: transparent;
                margin-right: 0;
                transition: background 300ms ease-out;
            }

            .dev-action.refresh-loading ha-svg-icon {
                animation: dev-spin 0.9s linear infinite;
            }

            .dev-action.refresh-success {
                --md-outlined-icon-button-icon-color: var(--dev-on-color);
                --icon-primary-color: var(--dev-on-color);
                background: var(--dev-color);
            }

            @keyframes dev-spin {
                from {
                    transform: rotate(0deg);
                }
                to {
                    transform: rotate(360deg);
                }
            }

            @media (prefers-reduced-motion: reduce) {
                .dev-action.refresh-loading ha-svg-icon {
                    animation: none;
                }
            }

            details.dev-commands-panel {
                background-color: var(--md-sys-color-surface-container);
                border: 1px solid var(--dev-color);
                border-radius: 12px;
                overflow: hidden;
            }

            details.dev-commands-panel summary {
                padding: 14px 16px;
                font-weight: 500;
                color: var(--md-sys-color-on-surface);
                cursor: pointer;
                user-select: none;
                display: flex;
                align-items: center;
                gap: 10px;
            }

            details.dev-commands-panel summary:hover {
                background-color: color-mix(in srgb, var(--dev-color) 8%, transparent);
            }

            details.dev-commands-panel summary::before {
                content: "▶";
                font-size: 12px;
                color: var(--dev-color);
                transition: transform 0.2s ease;
            }

            details.dev-commands-panel[open] summary::before {
                transform: rotate(90deg);
            }

            details.dev-commands-panel summary::-webkit-details-marker {
                display: none;
            }

            .dev-chip {
                font-family: var(--monospace-font);
                font-size: 0.7rem;
                font-weight: 600;
                letter-spacing: 0.08em;
                padding: 2px 6px;
                border-radius: 4px;
                background: var(--dev-color);
                color: var(--dev-on-color);
                line-height: 1;
            }

            .dev-commands-content {
                padding: 0 16px 16px 16px;
            }

            .empty {
                color: var(--md-sys-color-on-surface-variant);
                font-size: 0.9rem;
                margin: 0;
            }

            .command-list {
                list-style: none;
                margin: 0;
                padding: 0;
                display: flex;
                flex-direction: column;
                gap: 8px;
            }

            .command-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 16px;
                padding: 8px 12px;
                background: var(--md-sys-color-surface-container-low);
                border-radius: 8px;
                transition: background 120ms ease-out;
            }

            .command-row:hover {
                background: color-mix(in srgb, var(--dev-color) 12%, var(--md-sys-color-surface-container-low));
            }

            .dev-invoke-button {
                --md-outlined-button-outline-color: var(--dev-color);
                --md-outlined-button-label-text-color: var(--dev-color);
                --md-outlined-button-hover-state-layer-color: var(--dev-color);
                --md-outlined-button-focus-state-layer-color: var(--dev-color);
                --md-outlined-button-pressed-state-layer-color: var(--dev-color);
                --md-outlined-button-icon-color: var(--dev-color);
                --md-outlined-button-hover-label-text-color: var(--dev-color);
                --md-outlined-button-focus-label-text-color: var(--dev-color);
                --md-outlined-button-pressed-label-text-color: var(--dev-color);
            }

            .command-meta {
                display: flex;
                flex-direction: column;
                gap: 2px;
                min-width: 0;
            }

            .command-label {
                font-weight: 500;
                color: var(--md-sys-color-on-surface);
            }

            .command-sub {
                font-size: 0.825rem;
                color: var(--md-sys-color-on-surface-variant);
            }

            .command-sub code {
                font-family: var(--monospace-font);
                background: var(--md-sys-color-surface-container-high);
                padding: 0 4px;
                border-radius: 3px;
            }
        `,
    ];
}
