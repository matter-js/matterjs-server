/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/button/filled-button";
import { css, html, nothing, type CSSResultGroup, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { live } from "lit/directives/live.js";
import { handleAsync } from "../../../util/async-handler.js";
import {
    bridgedDeviceInfo,
    keepActive,
    parseKeepActiveForm,
    type BridgedDeviceInfo,
    type KeepActiveForm,
} from "../../../util/bridged-device-basic-information.js";
import { errorText } from "../../../util/error-text.js";
import { NodeLabelEditor } from "../../../util/node-label-editor.js";
import { BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID } from "../../../util/node-label.js";
import { registerClusterCommands } from "../registry.js";
import { NodeLabelClusterCommands } from "./basic-information-commands.js";

const DEFAULT_FORM: KeepActiveForm = { stayActive: "30", timeout: "3600" };

@customElement("bridged-device-basic-information-cluster-commands")
class BridgedDeviceBasicInformationClusterCommands extends NodeLabelClusterCommands {
    protected readonly editor = new NodeLabelEditor(BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID, () =>
        this.requestUpdate(),
    );

    @state() private _form: KeepActiveForm = { ...DEFAULT_FORM };
    @state() private _busy = false;
    @state() private _result?: { error: boolean; text: string };

    private _context?: string;
    private _invokeGeneration = 0;

    override willUpdate(changed: Map<string, unknown>) {
        super.willUpdate(changed);
        if (!this.node) return;
        const context = `${String(this.node.node_id)}/${this.endpoint}`;
        if (this._context === context) return;
        this._context = context;
        this._form = { ...DEFAULT_FORM };
        this._busy = false;
        this._result = undefined;
        this._invokeGeneration++;
    }

    override render() {
        if (!this.node || this.cluster !== BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID) return nothing;
        const info = bridgedDeviceInfo(this.node.attributes, this.endpoint);

        return html`
            <div class="panels">
                ${info.supported ? this._renderInfo(info) : nothing} ${super.render()}
                ${info.supportsKeepActive ? this._renderKeepActive() : nothing}
            </div>
        `;
    }

    private _renderInfo(info: BridgedDeviceInfo): TemplateResult {
        return html`
            <details class="command-panel" open>
                <summary>Bridged Device</summary>
                <div class="command-content">
                    <dl class="info-grid">
                        <dt>Reachable by bridge</dt>
                        <dd class=${info.reachable === false ? "unreachable" : ""}>
                            ${info.reachable === undefined ? "Not reported" : info.reachable ? "Yes" : "No"}
                            ${this.node.available ? nothing : "(last known, bridge is offline)"}
                        </dd>
                        ${info.details.map(
                            ({ label, value, href }) =>
                                html`<dt>${label}</dt>
                                    <dd>
                                        ${
                                            href === undefined
                                                ? value
                                                : html`<a href=${href} target="_blank" rel="noopener noreferrer"
                                                      >${value}</a
                                                  >`
                                        }
                                    </dd>`,
                        )}
                    </dl>
                </div>
            </details>
        `;
    }

    private _renderKeepActive(): TemplateResult {
        return html`
            <details class="command-panel">
                <summary>Keep Active</summary>
                <div class="command-content">
                    <p class="hint">
                        Asks the bridge to keep this sleepy device active once, the next time it wakes up. The request
                        expires if the device does not wake up before the timeout.
                    </p>
                    <div class="command-row">
                        <label>
                            Stay active (s)
                            <input
                                type="number"
                                min="1"
                                .value=${live(this._form.stayActive)}
                                @input=${(e: Event) =>
                                    this._updateForm({ stayActive: (e.target as HTMLInputElement).value })}
                            />
                        </label>
                        <label>
                            Request timeout (s)
                            <input
                                type="number"
                                min="30"
                                max="3600"
                                .value=${live(this._form.timeout)}
                                @input=${(e: Event) =>
                                    this._updateForm({ timeout: (e.target as HTMLInputElement).value })}
                            />
                        </label>
                        <md-filled-button
                            ?disabled=${this._busy || !this.node.available}
                            @click=${handleAsync(() => this._keepActive())}
                        >
                            ${this._busy ? "Sending..." : "Keep active"}
                        </md-filled-button>
                    </div>
                    ${
                        this._result === undefined
                            ? nothing
                            : html`<div class="result ${this._result.error ? "error" : ""}" role="status">
                                  ${this._result.text}
                              </div>`
                    }
                </div>
            </details>
        `;
    }

    private _updateForm(change: Partial<KeepActiveForm>) {
        this._form = { ...this._form, ...change };
        this._result = undefined;
    }

    private async _keepActive() {
        const parsed = parseKeepActiveForm(this._form);
        if ("error" in parsed) {
            this._result = { error: true, text: parsed.error };
            return;
        }
        const generation = ++this._invokeGeneration;
        this._busy = true;
        this._result = undefined;
        let result: { error: boolean; text: string };
        try {
            await keepActive(this.client, this.node.node_id, this.endpoint, parsed.params);
            result = { error: false, text: "The bridge accepted the request." };
        } catch (error) {
            result = { error: true, text: errorText(error) };
        }
        if (this._invokeGeneration !== generation) return;
        this._busy = false;
        this._result = result;
    }

    static override styles: CSSResultGroup = [
        NodeLabelClusterCommands.styles,
        css`
            .panels {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }

            .info-grid {
                display: grid;
                grid-template-columns: auto 1fr;
                gap: 6px 16px;
                margin: 0;
            }

            .info-grid dt {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
                font-size: 13px;
            }

            .info-grid dd {
                margin: 0;
                font-weight: 500;
                overflow-wrap: anywhere;
            }

            .info-grid a {
                color: var(--md-sys-color-primary);
            }

            .info-grid .unreachable {
                color: var(--danger-color, #d32f2f);
            }

            .hint {
                margin: 0 0 12px;
                font-size: 13px;
                color: var(--text-color, rgba(0, 0, 0, 0.6));
            }

            .command-row label {
                margin-top: 8px;
            }

            .result {
                margin-top: 12px;
                font-size: 14px;
            }

            .result.error {
                color: var(--danger-color, #d32f2f);
            }
        `,
    ];
}

registerClusterCommands(
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    "bridged-device-basic-information-cluster-commands",
    { renderWhenOffline: true },
);

declare global {
    interface HTMLElementTagNameMap {
        "bridged-device-basic-information-cluster-commands": BridgedDeviceBasicInformationClusterCommands;
    }
}
