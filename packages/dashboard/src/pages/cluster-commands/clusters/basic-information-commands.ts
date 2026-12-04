/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/button/filled-button";
import "@material/web/button/text-button";
import { MdOutlinedTextField } from "@material/web/textfield/outlined-text-field.js";
import { css, html, nothing, type CSSResultGroup } from "lit";
import { customElement } from "lit/decorators.js";
import { showAlertDialog } from "../../../components/dialog-box/show-dialog-box.js";
import { handleAsync } from "../../../util/async-handler.js";
import { errorText } from "../../../util/error-text.js";
import { NodeLabelEditor } from "../../../util/node-label-editor.js";
import {
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    NODE_LABEL_CLUSTER_ID,
    NODE_LABEL_MAX_BYTES,
} from "../../../util/node-label.js";
import { onEnter } from "../../../util/on-enter.js";
import { BaseClusterCommands } from "../base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

/** Panel of a {@link NodeLabelEditor}; one subclass per cluster that carries a NodeLabel. */
abstract class NodeLabelClusterCommands extends BaseClusterCommands {
    protected abstract readonly editor: NodeLabelEditor;

    override willUpdate(changed: Map<string, unknown>) {
        super.willUpdate(changed);
        if (this.node) this.editor.show(this.node, this.endpoint);
    }

    override render() {
        if (!this.node || this.cluster !== this.editor.clusterId) return nothing;
        const view = this.editor.view(this.node, this.endpoint);
        if (view === undefined) return nothing;

        return html`
            <details class="command-panel">
                <summary>Node Label</summary>
                <div class="command-content">
                    ${
                        this.node.available
                            ? nothing
                            : html`<div class="offline-warning">Node is offline - cannot edit label</div>`
                    }
                    <div class="command-row">
                        <md-outlined-text-field
                            label="Node Label"
                            .value=${view.value}
                            @input=${this._handleInput}
                            @keydown=${onEnter(handleAsync(() => this._save()))}
                            ?disabled=${!view.editable}
                            supporting-text="Max ${NODE_LABEL_MAX_BYTES} bytes"
                            ?error=${view.lengthError !== undefined}
                            error-text=${view.lengthError ?? ""}
                        ></md-outlined-text-field>
                        <md-filled-button @click=${handleAsync(() => this._save())} ?disabled=${!view.canSave}>
                            ${view.busy ? "Saving..." : "Save"}
                        </md-filled-button>
                        ${
                            view.canCancel
                                ? html`<md-text-button @click=${() => this.editor.cancel()}>Cancel</md-text-button>`
                                : nothing
                        }
                    </div>
                </div>
            </details>
        `;
    }

    private _handleInput(e: Event) {
        if (e.target instanceof MdOutlinedTextField) this.editor.input(e.target.value);
    }

    private async _save() {
        const result = await this.editor.save(this.client, this.node, this.endpoint);
        if (result?.kind === "saved") {
            await showAlertDialog({ title: "Success", text: `Node label set to "${result.label}"` });
        } else if (result?.kind === "failed") {
            await showAlertDialog({ title: "Failed to set node label", text: errorText(result.error) });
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

@customElement("basic-information-cluster-commands")
class BasicInformationClusterCommands extends NodeLabelClusterCommands {
    protected readonly editor = new NodeLabelEditor(NODE_LABEL_CLUSTER_ID, () => this.requestUpdate());
}

@customElement("bridged-device-basic-information-cluster-commands")
class BridgedDeviceBasicInformationClusterCommands extends NodeLabelClusterCommands {
    protected readonly editor = new NodeLabelEditor(BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID, () =>
        this.requestUpdate(),
    );
}

registerClusterCommands(NODE_LABEL_CLUSTER_ID, "basic-information-cluster-commands", { renderWhenOffline: true });
registerClusterCommands(
    BRIDGED_DEVICE_BASIC_INFORMATION_CLUSTER_ID,
    "bridged-device-basic-information-cluster-commands",
    {
        renderWhenOffline: true,
    },
);

declare global {
    interface HTMLElementTagNameMap {
        "basic-information-cluster-commands": BasicInformationClusterCommands;
        "bridged-device-basic-information-cluster-commands": BridgedDeviceBasicInformationClusterCommands;
    }
}
