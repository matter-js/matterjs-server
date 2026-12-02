/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/button/filled-button";
import "@material/web/textfield/outlined-text-field";
import { css, html, nothing, type CSSResultGroup } from "lit";
import { customElement, state } from "lit/decorators.js";
import { showAlertDialog } from "../../../components/dialog-box/show-dialog-box.js";
import { nodeIdKey } from "../../../util/access-control.js";
import { handleAsync } from "../../../util/async-handler.js";
import {
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    bridgedDeviceNodeLabelSupported,
    readBridgedDeviceNodeLabel,
    writeBridgedDeviceNodeLabel,
} from "../../../util/bridged-device-node-label.js";
import { errorText } from "../../../util/error-text.js";
import { NODE_LABEL_MAX_BYTES } from "../../../util/node-label.js";
import { onEnter } from "../../../util/on-enter.js";
import { BaseClusterCommands } from "../base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

// How long to protect a just-written label from being reverted by a device report that hasn't caught up
// yet (see `_pendingWrite`) before giving up and trusting the device's report regardless.
const PENDING_WRITE_TIMEOUT_MS = 5000;

/**
 * Command panel for BridgedDeviceBasicInformation cluster (ID: 0x39 / 57).
 * Provides ability to edit the NodeLabel attribute of a bridged device's own endpoint.
 */
@customElement("bridged-device-basic-information-cluster-commands")
export class BridgedDeviceBasicInformationClusterCommands extends BaseClusterCommands {
    private _loadedKey = "";
    /** Value of `_nodeLabel` as last loaded from the device; used to detect an unsaved edit. */
    private _pristineValue = "";
    /**
     * Label just written but not yet confirmed by a device attribute report. The write response and the
     * cache update that reflects it arrive on separate paths, so a report carrying the still-stale value
     * can land in between; held here instead of folding straight into `_pristineValue` so that race can't
     * make a successful save revert the field.
     */
    private _pendingWrite: string | undefined;
    private _pendingWriteSince = 0;

    @state()
    private _nodeLabel = "";

    @state()
    private _initialized = false;

    /**
     * Node/endpoint key of the save currently in flight, or undefined when none is. Scoped by key (not
     * a plain flag) because this panel is reused across endpoint navigation: a save started on one
     * bridged device must not show as "Saving..." on another's panel after the user navigates away.
     */
    @state()
    private _savingKey: string | undefined = undefined;

    override updated(changedProperties: Map<string, unknown>) {
        super.updated(changedProperties);
        this._ensureLoaded();
    }

    /**
     * Loads on node/endpoint change, then keeps refreshing from later reports as long as the field
     * hasn't been edited since - the panel is reused across endpoint navigation (one BridgedDeviceBasicInformation
     * instance per bridged device, all sharing this tag name), unlike BasicInformation's NodeLabel which is
     * always on endpoint 0.
     */
    private _ensureLoaded() {
        if (!this.node || this.endpoint === undefined) return;
        const key = `${nodeIdKey(this.node.node_id)}/${this.endpoint}`;
        if (this._loadedKey !== key) {
            this._loadedKey = key;
            this._initialized = false;
            this._pendingWrite = undefined;
        }
        const current = readBridgedDeviceNodeLabel(this.node, this.endpoint);

        if (this._pendingWrite !== undefined) {
            const confirmed = current === this._pendingWrite;
            const expired = Date.now() - this._pendingWriteSince > PENDING_WRITE_TIMEOUT_MS;
            if (!confirmed && !expired) return; // the device hasn't caught up to the write yet
            if (this._nodeLabel === this._pendingWrite) this._nodeLabel = current;
            this._pendingWrite = undefined;
            this._pristineValue = current;
            this._initialized = true;
            return;
        }

        if (this._initialized && this._nodeLabel !== this._pristineValue) return; // unsaved edit in progress
        this._nodeLabel = current;
        this._pristineValue = current;
        this._initialized = true;
    }

    private get _isNodeAvailable(): boolean {
        return this.node.available;
    }

    override render() {
        if (!this.node || this.cluster !== BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID) return nothing;
        // AttributeList is read during interview; an unread list isn't proof NodeLabel is unsupported,
        // so only hide once it positively says so.
        if (bridgedDeviceNodeLabelSupported(this.node, this.endpoint) === false) return nothing;
        const key = `${nodeIdKey(this.node.node_id)}/${this.endpoint}`;
        const saving = this._savingKey === key;
        const disabled = !this._isNodeAvailable || saving || !this._initialized;

        return html`
            <details class="command-panel">
                <summary>Node Label</summary>
                <div class="command-content">
                    ${
                        !this._isNodeAvailable
                            ? html`<div class="offline-warning">Node is offline - cannot edit label</div>`
                            : nothing
                    }
                    <div class="command-row">
                        <md-outlined-text-field
                            label="Node Label"
                            .value=${this._nodeLabel}
                            @input=${this._handleInput}
                            @keydown=${onEnter(handleAsync(() => this._handleSave()))}
                            ?disabled=${disabled}
                            supporting-text="Max ${NODE_LABEL_MAX_BYTES} bytes"
                        ></md-outlined-text-field>
                        <md-filled-button @click=${handleAsync(() => this._handleSave())} ?disabled=${disabled}>
                            ${saving ? "Saving..." : "Save"}
                        </md-filled-button>
                    </div>
                </div>
            </details>
        `;
    }

    private _handleInput(e: Event) {
        this._nodeLabel = (e.target as HTMLInputElement).value;
    }

    private async _handleSave() {
        const node = this.node;
        const endpoint = this.endpoint;
        const key = `${nodeIdKey(node.node_id)}/${endpoint}`;
        if (this._savingKey === key) return;
        const label = this._nodeLabel.trim();
        this._savingKey = key;
        try {
            await writeBridgedDeviceNodeLabel(this.client, node, endpoint, label);
            if (this.isSameContext(node, endpoint)) {
                this._pendingWrite = label;
                this._pendingWriteSince = Date.now();
                showAlertDialog({ title: "Success", text: `Node label set to "${label}"` });
            }
        } catch (error) {
            if (this.isSameContext(node, endpoint)) {
                showAlertDialog({ title: "Failed to set node label", text: errorText(error) });
            }
        } finally {
            if (this._savingKey === key) this._savingKey = undefined;
        }
    }

    static override styles: CSSResultGroup = [
        BaseClusterCommands.styles,
        css`
            .command-row {
                align-items: flex-start;
            }

            md-outlined-text-field {
                width: 36ch; /* 32 chars + some padding for field chrome */
            }

            md-filled-button {
                margin-top: 8px; /* Align with text field input area, accounting for label */
            }

            .offline-warning {
                color: var(--danger-color, #d32f2f);
                font-size: 14px;
                margin-bottom: 12px;
                padding: 8px 12px;
                background-color: var(--md-sys-color-error-container, #fdecea);
                border-radius: 4px;
            }
        `,
    ];
}

registerClusterCommands(
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    "bridged-device-basic-information-cluster-commands",
);

declare global {
    interface HTMLElementTagNameMap {
        "bridged-device-basic-information-cluster-commands": BridgedDeviceBasicInformationClusterCommands;
    }
}
