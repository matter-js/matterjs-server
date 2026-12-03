/**
 * @license
 * Copyright 2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/button/filled-button";
import "@material/web/button/outlined-button";
import "@material/web/button/text-button";
import "@material/web/iconbutton/icon-button";
import { MdOutlinedTextField } from "@material/web/textfield/outlined-text-field.js";
import { mdiPencil, mdiPlus, mdiTrashCanOutline } from "@mdi/js";
import { css, html, nothing, type CSSResultGroup, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import "../../../components/ha-svg-icon.js";
import { showAlertDialog, showPromptDialog } from "../../../components/dialog-box/show-dialog-box.js";
import { handleAsync } from "../../../util/async-handler.js";
import { errorText } from "../../../util/error-text.js";
import { labelLengthError } from "../../../util/label-length.js";
import { USER_LABEL_CLUSTER_ID, type LabelListItem } from "../../../util/label-list.js";
import {
    readUserLabelEntries,
    sameUserLabelItem,
    USER_LABEL_MAX_BYTES,
    writeUserLabelEdit,
    type UserLabelEdit,
} from "../../../util/user-label.js";
import { BaseClusterCommands } from "../base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

/** The row being edited (`original` at row `index` when the form opened), or a new row when `original` is undefined. */
interface LabelForm {
    original?: LabelListItem;
    index?: number;
    label: string;
    value: string;
}

/** Where the edited row is now: at its old index if it is still there, else the first equal row, else -1. */
function formRowIndex(rows: LabelListItem[], form: LabelForm): number {
    const original = form.original;
    if (original === undefined) return -1;
    const atIndex = form.index === undefined ? undefined : rows[form.index];
    if (atIndex !== undefined && sameUserLabelItem(atIndex, original)) return form.index ?? -1;
    return rows.findIndex(row => sameUserLabelItem(row, original));
}

/**
 * Lists the UserLabel entries from the node's attribute cache and changes one entry per write. Each write reads the
 * list from the device first and changes only that entry, so the panel keeps no copy of the list that could go stale.
 */
@customElement("user-label-cluster-commands")
class UserLabelClusterCommands extends BaseClusterCommands {
    private _context?: string;
    private _operationCounter = 0;

    @state() private _form?: LabelForm;
    @state() private _writeOperation: number | null = null;

    override willUpdate(changed: Map<string, unknown>) {
        super.willUpdate(changed);
        if (!this.node) return;
        const context = `${String(this.node.node_id)}/${this.endpoint}`;
        if (this._context !== context) {
            this._context = context;
            this._form = undefined;
            this._writeOperation = null;
        }
    }

    override render() {
        if (!this.node || this.cluster !== USER_LABEL_CLUSTER_ID) return nothing;
        const entries = readUserLabelEntries(this.node, this.endpoint);
        const rows = (entries ?? []).flatMap(entry => (entry.kind === "label" ? [entry.item] : []));
        const rawCount = (entries?.length ?? 0) - rows.length;
        const editable = this.node.available && entries !== undefined;
        const busy = this._writeOperation !== null;
        const form = this._form;
        const editIndex = form === undefined ? -1 : formRowIndex(rows, form);

        return html`
            <details class="command-panel">
                <summary>User Labels (${rows.length})</summary>
                <div class="command-content">
                    ${
                        this.node.available
                            ? nothing
                            : html`<div class="offline-warning">Node is offline - cannot edit labels</div>`
                    }
                    ${
                        rawCount > 0
                            ? html`<div class="raw-note">
                                  ${rawCount} entr${rawCount === 1 ? "y" : "ies"} kept as-is (not a plain label/value
                                  pair, see the attribute list below)
                              </div>`
                            : nothing
                    }
                    ${
                        entries === undefined
                            ? html`<div class="empty">The device has not reported its user labels.</div>`
                            : entries.length === 0
                              ? html`<div class="empty">No user labels on this endpoint.</div>`
                              : rows.map((row, index) =>
                                    form !== undefined && index === editIndex
                                        ? this._renderForm(form, busy, false)
                                        : this._renderRow(row, index, editable && form === undefined && !busy),
                                )
                    }
                    ${
                        form !== undefined && form.original !== undefined && editIndex === -1
                            ? html`<div class="empty">
                                      This label changed on the device while you edited it. Cancel and edit it again.
                                  </div>
                                  ${this._renderForm(form, busy, true)}`
                            : nothing
                    }
                    ${
                        form !== undefined && form.original === undefined
                            ? this._renderForm(form, busy, false)
                            : html`<div class="row-actions">
                                  <md-outlined-button
                                      ?disabled=${!editable || form !== undefined || busy}
                                      @click=${() => (this._form = { label: "", value: "" })}
                                  >
                                      <ha-svg-icon slot="icon" .path=${mdiPlus}></ha-svg-icon>
                                      Add label
                                  </md-outlined-button>
                              </div>`
                    }
                </div>
            </details>
        `;
    }

    private _renderRow(row: LabelListItem, index: number, actionsEnabled: boolean): TemplateResult {
        return html`
            <div class="row">
                <span class="label" title=${row.label}>${row.label || "(empty)"}</span>
                <span class="value" title=${row.value}>${row.value || "(empty)"}</span>
                <md-icon-button
                    title="Edit label"
                    aria-label="Edit label"
                    ?disabled=${!actionsEnabled}
                    @click=${() => (this._form = { original: row, index, label: row.label, value: row.value })}
                >
                    <ha-svg-icon .path=${mdiPencil}></ha-svg-icon>
                </md-icon-button>
                <md-icon-button
                    title="Remove label"
                    aria-label="Remove label"
                    ?disabled=${!actionsEnabled}
                    @click=${handleAsync(() => this._remove(row))}
                >
                    <ha-svg-icon .path=${mdiTrashCanOutline}></ha-svg-icon>
                </md-icon-button>
            </div>
        `;
    }

    private _renderForm(form: LabelForm, busy: boolean, rowGone: boolean): TemplateResult {
        const labelError = labelLengthError(form.label, USER_LABEL_MAX_BYTES);
        const valueError = labelLengthError(form.value, USER_LABEL_MAX_BYTES, "value");
        const canSave =
            this.node.available && !busy && !rowGone && labelError === undefined && valueError === undefined;
        return html`
            <div class="form">
                <div class="form-fields">
                    <md-outlined-text-field
                        label="Label"
                        .value=${form.label}
                        supporting-text="Max ${USER_LABEL_MAX_BYTES} bytes"
                        ?error=${labelError !== undefined}
                        error-text=${labelError ?? ""}
                        ?disabled=${busy}
                        @input=${(e: Event) => this._setFormField("label", e)}
                    ></md-outlined-text-field>
                    <md-outlined-text-field
                        label="Value"
                        .value=${form.value}
                        supporting-text="Max ${USER_LABEL_MAX_BYTES} bytes"
                        ?error=${valueError !== undefined}
                        error-text=${valueError ?? ""}
                        ?disabled=${busy}
                        @input=${(e: Event) => this._setFormField("value", e)}
                    ></md-outlined-text-field>
                </div>
                <div class="row-actions">
                    <md-filled-button ?disabled=${!canSave} @click=${handleAsync(() => this._saveForm(form))}>
                        ${busy ? "Saving..." : "Save"}
                    </md-filled-button>
                    <md-text-button ?disabled=${busy} @click=${() => (this._form = undefined)}>Cancel</md-text-button>
                </div>
            </div>
        `;
    }

    private _setFormField(field: "label" | "value", e: Event) {
        if (this._form === undefined || !(e.target instanceof MdOutlinedTextField)) return;
        this._form = { ...this._form, [field]: e.target.value };
    }

    private async _saveForm(form: LabelForm) {
        const item = { label: form.label, value: form.value };
        const edit: UserLabelEdit =
            form.original === undefined ? { kind: "add", item } : { kind: "replace", original: form.original, item };
        await this._write(edit, "Saving user label failed", () => {
            if (this._form === form) this._form = undefined;
        });
    }

    private async _remove(row: LabelListItem) {
        const node = this.node;
        const endpoint = this.endpoint;
        const confirmed = await showPromptDialog({
            title: "Remove user label",
            text: `Remove the label "${row.label}" = "${row.value}" from this endpoint?`,
            confirmText: "Remove",
        });
        if (!confirmed || !this.isSameContext(node, endpoint)) return;
        await this._write({ kind: "remove", original: row }, "Removing user label failed");
    }

    private async _write(edit: UserLabelEdit, failureTitle: string, onSuccess?: () => void) {
        const node = this.node;
        const endpoint = this.endpoint;
        if (!node || this._writeOperation !== null) return;
        const operation = ++this._operationCounter;
        this._writeOperation = operation;
        try {
            await writeUserLabelEdit(this.client, node.node_id, endpoint, edit);
            if (this._writeOperation === operation) onSuccess?.();
        } catch (error) {
            if (this.isSameContext(node, endpoint)) {
                await showAlertDialog({ title: failureTitle, text: errorText(error) });
            } else {
                console.error(failureTitle, error);
            }
        } finally {
            if (this._writeOperation === operation) this._writeOperation = null;
        }
    }

    static override styles: CSSResultGroup = [
        BaseClusterCommands.styles,
        css`
            .row {
                display: flex;
                align-items: center;
                gap: 8px;
            }

            .row .label,
            .row .value {
                flex: 1;
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }

            .row .label {
                font-weight: 500;
            }

            .form {
                margin: 8px 0;
            }

            .form-fields {
                display: flex;
                gap: 8px;
            }

            .form-fields md-outlined-text-field {
                flex: 1;
                min-width: 0;
            }

            .row-actions {
                display: flex;
                gap: 12px;
                margin-top: 8px;
            }

            .empty {
                opacity: 0.6;
                padding: 8px 0 12px;
            }

            .raw-note {
                font-size: 13px;
                opacity: 0.7;
                margin-bottom: 12px;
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

registerClusterCommands(USER_LABEL_CLUSTER_ID, "user-label-cluster-commands", { renderWhenOffline: true });

declare global {
    interface HTMLElementTagNameMap {
        "user-label-cluster-commands": UserLabelClusterCommands;
    }
}
