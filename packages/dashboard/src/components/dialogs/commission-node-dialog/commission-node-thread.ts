/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { consume } from "@lit/context";
import "@material/web/progress/circular-progress";
import "@material/web/select/outlined-select";
import "@material/web/select/select-option";
import "@material/web/textfield/outlined-text-field";
import type { MdOutlinedTextField } from "@material/web/textfield/outlined-text-field.js";
import type { AllCredentialsSummary, MatterClient } from "@matter-server/ws-client";
import { mdiAccessPoint } from "@mdi/js";
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, query, state } from "lit/decorators.js";
import { clientContext } from "../../../client/client-context.js";
import { handleAsync } from "../../../util/async-handler.js";
import { errorText } from "../../../util/error-text.js";
import { fireEvent } from "../../../util/fire_event.js";
import { onEnter } from "../../../util/on-enter.js";
import { showAlertDialog } from "../../dialog-box/show-dialog-box.js";
import "../../ha-svg-icon.js";

@customElement("commission-node-thread")
export class CommissionNodeThread extends LitElement {
    static override styles = css`
        .cred-chip {
            display: flex;
            width: fit-content;
            align-items: center;
            gap: 6px;
            background: var(--md-sys-color-surface-container);
            color: var(--md-sys-color-on-surface-variant);
            border-radius: 16px;
            padding: 4px 10px 4px 6px;
            font-size: 0.85em;
            margin-bottom: 12px;
        }
        .cred-chip ha-svg-icon {
            width: 18px;
            height: 18px;
            flex-shrink: 0;
        }
        .cred-chip .sep {
            opacity: 0.5;
        }
        .cred-chip .edit-link {
            cursor: pointer;
            color: var(--md-sys-color-primary);
            background: none;
            border: none;
            padding: 0;
            font: inherit;
            font-size: inherit;
        }
    `;
    @consume({ context: clientContext, subscribe: true })
    @property({ attribute: false })
    public client!: MatterClient;

    @state()
    private _loading: boolean = false;

    @state()
    private _credentials: AllCredentialsSummary | null = null;

    @state()
    private _selectedId: string = "default";

    @query("md-outlined-text-field[label='Thread dataset']")
    private _datasetField!: MdOutlinedTextField;
    @query("md-outlined-text-field[label='Pairing code']")
    private _pairingCodeField!: MdOutlinedTextField;

    private _pairingFocused = false;
    private _credsFocused = false;

    override connectedCallback(): void {
        super.connectedCallback();
        void this._loadCredentials().catch(err => console.warn("Failed to load credentials:", err));
    }

    private async _loadCredentials(): Promise<void> {
        if (this._credentials !== null) return;
        if (!this.client || this.client.serverInfo.schema_version < 12) return;
        try {
            this._credentials = await this.client.getAllCredentials();
            // If the default entry isn't actually set, pre-select the first named entry so the picker
            // and commissioning don't default to the unset (empty) default network.
            if (!(this.client.serverInfo.thread_credentials_set ?? false)) {
                const firstNamed = this._credentials.thread.find(e => e.id !== "default");
                if (firstNamed !== undefined) this._selectedId = firstNamed.id;
            }
        } catch {
            // Leave _credentials null → no picker shown
        }
    }

    protected override updated(): void {
        void this._maybeAutofocus().catch(err => console.warn("Autofocus failed:", err));
    }

    private async _maybeAutofocus(): Promise<void> {
        if (this._pairingCodeField && !this._pairingFocused) {
            this._pairingFocused = true;
            await this._pairingCodeField.updateComplete;
            this._pairingCodeField.focus();
        } else if (this._datasetField && !this._credsFocused) {
            this._credsFocused = true;
            await this._datasetField.updateComplete;
            this._datasetField.focus();
        }
    }

    protected override render() {
        const defaultSet = this.client.serverInfo.thread_credentials_set ?? false;
        const threadList = this._credentials?.thread ?? [];
        // The server always returns a `default` entry; only offer it when it's actually set. A user
        // who cleared the default but kept named entries must still be able to pick one.
        const selectable = threadList.filter(e => e.id !== "default" || defaultSet);

        if (selectable.length === 0) {
            return html`<md-outlined-text-field
                    label="Thread dataset"
                    .disabled="${this._loading}"
                    supporting-text="Hex string (e.g. 0E080000...)"
                    @keydown=${onEnter(handleAsync(() => this._setThreadDataset()))}
                >
                </md-outlined-text-field>
                <br />
                <br />
                <md-outlined-button @click=${handleAsync(() => this._setThreadDataset())} .disabled="${this._loading}"
                    >Set Thread Dataset</md-outlined-button
                >${this._loading ? html` <md-circular-progress indeterminate></md-circular-progress> ` : nothing}`;
        }
        const showPicker = selectable.length > 1;
        return html`<div class="cred-chip">
                <ha-svg-icon .path=${mdiAccessPoint}></ha-svg-icon>
                <span>Thread network set</span>
                <span class="sep">·</span>
                <button class="edit-link" @click=${() => fireEvent(this, "request-settings", {})}>
                    Edit in Settings
                </button>
            </div>
            ${
                showPicker
                    ? html`<md-outlined-select
                              label="Thread network"
                              .disabled=${this._loading}
                              .value=${this._selectedId}
                              @change=${(e: Event) => {
                                  this._selectedId = (e.target as HTMLSelectElement).value;
                              }}
                          >
                              ${selectable.map(
                                  entry => html`
                                      <md-select-option value=${entry.id}>
                                          <div slot="headline">${entry.networkName || entry.id}</div>
                                      </md-select-option>
                                  `,
                              )}
                          </md-outlined-select>
                          <br />
                          <br />`
                    : nothing
            }
            <md-outlined-text-field
                label="Pairing code"
                .disabled="${this._loading}"
                @keydown=${onEnter(handleAsync(() => this._commissionNode()))}
            >
            </md-outlined-text-field>
            <br />
            <br />
            <md-outlined-button @click=${handleAsync(() => this._commissionNode())} .disabled="${this._loading}"
                >Commission</md-outlined-button
            >${this._loading ? html` <md-circular-progress indeterminate></md-circular-progress> ` : nothing}`;
    }

    private async _setThreadDataset() {
        if (this._loading) {
            return;
        }
        const dataset = this._datasetField.value.trim();
        if (!dataset) {
            showAlertDialog({ title: "Validation error", text: "Dataset is required" });
            return;
        }
        if (!/^[0-9a-fA-F]*$/.test(dataset) || dataset.length % 2 !== 0) {
            showAlertDialog({
                title: "Invalid Thread dataset",
                text: "Must be a hex string with even length (each byte is two hex characters)",
            });
            return;
        }
        this._loading = true;
        try {
            await this.client.setThreadOperationalDataset(dataset);
        } catch (err) {
            showAlertDialog({ title: "Error setting Thread dataset", text: errorText(err) });
        } finally {
            this._loading = false;
        }
    }

    private async _commissionNode() {
        if (this._loading) {
            return;
        }
        if (!this._pairingCodeField.value) {
            showAlertDialog({ title: "Validation error", text: "Pairing code is required" });
            return;
        }
        this._loading = true;
        try {
            const opts = this._selectedId !== "default" ? { threadDatasetId: this._selectedId } : undefined;
            const node = await this.client.commissionWithCode(this._pairingCodeField.value, false, opts);
            fireEvent(this, "node-commissioned", node);
        } catch (err) {
            showAlertDialog({ title: "Error commissioning node", text: errorText(err) });
        } finally {
            this._loading = false;
        }
    }
}

declare global {
    interface HASSDomEvents {
        "request-settings": Record<string, never>;
    }
}
