/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import "@material/web/button/filled-button";
import "@material/web/button/outlined-button";
import "@material/web/iconbutton/outlined-icon-button";
import { mdiPlus, mdiTrashCanOutline } from "@mdi/js";
import { css, html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import "../../../components/ha-svg-icon.js";
import {
    formatSystemMode,
    hasDay,
    newTransitionDraft,
    type ScheduleDraft,
    toggleDay,
    type TransitionDraft,
    type TransitionSource,
    transitionModeOptions,
    type ThermostatModeFeatures,
    transitionSetpointFields,
    type ThermostatScheduleType,
} from "../../../util/thermostat-schedule-edit.js";
import { DAY_LABELS, formatPresetLabel, type ThermostatPreset } from "../../../util/thermostat-schedule.js";

export interface ScheduleEditorProps {
    draft: ScheduleDraft;
    types: ThermostatScheduleType[];
    presets: ThermostatPreset[];
    features: ThermostatModeFeatures;
    errors: string[];
    busy: boolean;
    onChange: (draft: ScheduleDraft) => void;
    onSave: () => void;
    onCancel: () => void;
}

const SOURCE_LABELS: Record<TransitionSource, string> = {
    default: "Schedule default",
    preset: "Preset",
    setpoint: "Setpoints",
};

function inputValue(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value;
}

/** Edit form for one schedule; the caller owns the draft and validates it. */
export function renderScheduleEditor(props: ScheduleEditorProps): TemplateResult {
    const { draft, types, presets, errors, busy } = props;
    const type = types.find(t => t.systemMode === draft.systemMode);
    const update = (patch: Partial<ScheduleDraft>) => props.onChange({ ...draft, ...patch });
    const updateTransition = (index: number, patch: Partial<TransitionDraft>) =>
        update({ transitions: draft.transitions.map((t, i) => (i === index ? { ...t, ...patch } : t)) });

    return html`
        <div class="schedule-editor">
            <div class="transitions-header">
                ${draft.handle === null ? "NEW SCHEDULE" : `EDIT SCHEDULE · ${draft.name || "unnamed"}`}
            </div>
            <div class="command-row editor-fields">
                <label>
                    Mode:
                    <select
                        aria-label="Schedule system mode"
                        ?disabled=${busy}
                        @change=${(e: Event) => update({ systemMode: Number(inputValue(e)) })}
                    >
                        ${(type === undefined ? [draft.systemMode] : []).map(
                            mode => html`<option value=${mode} selected>${formatSystemMode(mode)}</option>`,
                        )}
                        ${types.map(
                            t => html`
                                <option value=${t.systemMode} .selected=${t.systemMode === draft.systemMode}>
                                    ${formatSystemMode(t.systemMode)}
                                </option>
                            `,
                        )}
                    </select>
                </label>
                ${
                    type?.supportsNames || draft.name !== ""
                        ? html`
                              <label>
                                  Name:
                                  <input
                                      type="text"
                                      maxlength="64"
                                      placeholder="(unnamed)"
                                      ?disabled=${busy}
                                      .value=${live(draft.name)}
                                      @input=${(e: Event) => update({ name: inputValue(e) })}
                                  />
                              </label>
                          `
                        : nothing
                }
                ${
                    (type?.supportsPresets && presets.length > 0) || draft.presetHandle !== null
                        ? html`
                              <label>
                                  Default preset:
                                  <select
                                      ?disabled=${busy}
                                      @change=${(e: Event) => update({ presetHandle: inputValue(e) || null })}
                                  >
                                      <option value="" .selected=${draft.presetHandle === null}>(none)</option>
                                      ${presets.map(
                                          p => html`
                                              <option value=${p.handle} .selected=${p.handle === draft.presetHandle}>
                                                  ${formatPresetLabel(p)}
                                              </option>
                                          `,
                                      )}
                                  </select>
                              </label>
                          `
                        : nothing
                }
            </div>

            <ul class="transitions-list">
                ${draft.transitions.map((t, index) =>
                    renderTransitionRow(
                        props,
                        type,
                        t,
                        index,
                        patch => updateTransition(index, patch),
                        () => update({ transitions: draft.transitions.filter((_, i) => i !== index) }),
                    ),
                )}
            </ul>

            <md-outlined-button
                ?disabled=${busy}
                @click=${() =>
                    update({ transitions: [...draft.transitions, newTransitionDraft(draft, type, presets)] })}
            >
                <ha-svg-icon slot="icon" .path=${mdiPlus}></ha-svg-icon>
                Add transition
            </md-outlined-button>

            ${
                errors.length > 0
                    ? html`<ul class="editor-errors">
                          ${errors.map(e => html`<li>${e}</li>`)}
                      </ul>`
                    : nothing
            }

            <div class="editor-actions">
                <md-filled-button ?disabled=${busy || errors.length > 0} @click=${props.onSave}>
                    ${draft.handle === null ? "Create schedule" : "Save schedule"}
                </md-filled-button>
                <md-outlined-button ?disabled=${busy} @click=${props.onCancel}>Cancel</md-outlined-button>
            </div>
        </div>
    `;
}

function renderTransitionRow(
    props: ScheduleEditorProps,
    type: ThermostatScheduleType | undefined,
    t: TransitionDraft,
    index: number,
    update: (patch: Partial<TransitionDraft>) => void,
    remove: () => void,
): TemplateResult {
    const { draft, presets, busy } = props;
    const sources = (["default", "preset", "setpoint"] as const).filter(
        source =>
            source === t.source ||
            (source === "default" && draft.presetHandle !== null) ||
            (source === "preset" && type?.supportsPresets && presets.length > 0) ||
            (source === "setpoint" && type?.supportsSetpoints),
    );
    const modes = transitionModeOptions(type, draft.systemMode, props.features);
    if (t.systemMode !== null && t.systemMode !== draft.systemMode && !modes.includes(t.systemMode)) {
        modes.push(t.systemMode);
    }
    const fields = transitionSetpointFields(draft, t);
    const row = `Transition ${index + 1}`;

    return html`
        <li class="transition-row transition-edit-row">
            <span class="day-toggles" role="group" aria-label="${row} days">
                ${DAY_LABELS.map(
                    (label, day) => html`
                        <button
                            type="button"
                            class="day-toggle ${hasDay(t.dayOfWeek, day) ? "on" : ""}"
                            aria-pressed=${hasDay(t.dayOfWeek, day) ? "true" : "false"}
                            ?disabled=${busy}
                            @click=${() => update({ dayOfWeek: toggleDay(t.dayOfWeek, day) })}
                        >
                            ${label.slice(0, 2)}
                        </button>
                    `,
                )}
            </span>
            <input
                type="time"
                aria-label="${row} time"
                required
                ?disabled=${busy}
                .value=${live(t.time)}
                @input=${(e: Event) => update({ time: inputValue(e) })}
            />
            <select
                aria-label="${row} source"
                ?disabled=${busy}
                @change=${(e: Event) => {
                    const source = inputValue(e) as TransitionSource;
                    update({
                        source,
                        presetHandle: source === "preset" ? (t.presetHandle ?? presets[0]?.handle ?? null) : null,
                    });
                }}
            >
                ${sources.map(
                    source =>
                        html`<option value=${source} .selected=${source === t.source}>
                            ${SOURCE_LABELS[source]}
                        </option>`,
                )}
            </select>
            ${
                t.source === "preset"
                    ? html`
                          <select
                              aria-label="${row} preset"
                              ?disabled=${busy}
                              @change=${(e: Event) => update({ presetHandle: inputValue(e) })}
                          >
                              ${
                                  presets.some(p => p.handle === t.presetHandle)
                                      ? nothing
                                      : html`<option value="" selected disabled>(pick a preset)</option>`
                              }
                              ${presets.map(
                                  p =>
                                      html`<option value=${p.handle} .selected=${p.handle === t.presetHandle}>
                                          ${formatPresetLabel(p)}
                                      </option>`,
                              )}
                          </select>
                      `
                    : nothing
            }
            ${
                t.source === "setpoint"
                    ? html`
                          ${
                              modes.length > 0
                                  ? html`
                                        <select
                                            aria-label="${row} system mode"
                                            ?disabled=${busy}
                                            @change=${(e: Event) => {
                                                const value = inputValue(e);
                                                update({ systemMode: value === "" ? null : Number(value) });
                                            }}
                                        >
                                            <option value="" .selected=${t.systemMode === null}>
                                                ${formatSystemMode(draft.systemMode)} (schedule)
                                            </option>
                                            ${modes.map(
                                                mode =>
                                                    html`<option value=${mode} .selected=${mode === t.systemMode}>
                                                        ${formatSystemMode(mode)}
                                                    </option>`,
                                            )}
                                        </select>
                                    `
                                  : nothing
                          }
                          ${
                              fields.heat
                                  ? html`<label>
                                        Heat:
                                        <input
                                            type="number"
                                            step="0.5"
                                            aria-label="${row} heating setpoint (°C)"
                                            ?disabled=${busy}
                                            .value=${live(t.heating)}
                                            @input=${(e: Event) => update({ heating: inputValue(e) })}
                                        />
                                    </label>`
                                  : nothing
                          }
                          ${
                              fields.cool
                                  ? html`<label>
                                        Cool:
                                        <input
                                            type="number"
                                            step="0.5"
                                            aria-label="${row} cooling setpoint (°C)"
                                            ?disabled=${busy}
                                            .value=${live(t.cooling)}
                                            @input=${(e: Event) => update({ cooling: inputValue(e) })}
                                        />
                                    </label>`
                                  : nothing
                          }
                      `
                    : nothing
            }
            <md-outlined-icon-button
                class="transition-remove"
                title="Remove transition"
                aria-label="Remove ${row.toLowerCase()}"
                ?disabled=${busy}
                @click=${remove}
            >
                <ha-svg-icon .path=${mdiTrashCanOutline}></ha-svg-icon>
            </md-outlined-icon-button>
        </li>
    `;
}

export const scheduleEditorStyles = css`
    .schedule-editor {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
        margin-top: 16px;
    }

    .schedule-editor .transitions-list {
        align-self: stretch;
    }

    .schedule-editor .transitions-header {
        margin-bottom: 0;
    }

    .transition-edit-row {
        flex-wrap: wrap;
        gap: 8px;
    }

    .transition-edit-row label {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 0.8rem;
        color: var(--md-sys-color-on-surface-variant);
    }

    .schedule-editor input,
    .schedule-editor select {
        padding: 6px 8px;
        border: 1px solid var(--md-sys-color-outline);
        border-radius: 4px;
        background: var(--md-sys-color-surface);
        color: var(--md-sys-color-on-surface);
        font: inherit;
    }

    .schedule-editor input[type="number"] {
        width: 64px;
    }

    .schedule-editor input[type="time"] {
        font-family: var(--monospace-font);
    }

    .schedule-editor input:invalid {
        border-color: var(--danger-color);
    }

    .day-toggles {
        display: inline-flex;
        gap: 2px;
    }

    .day-toggle {
        width: 30px;
        padding: 4px 0;
        border: 1px solid var(--md-sys-color-outline);
        border-radius: 4px;
        background: transparent;
        color: var(--md-sys-color-on-surface-variant);
        font: inherit;
        font-size: 0.75rem;
        cursor: pointer;
    }

    .day-toggle.on {
        background: var(--md-sys-color-primary);
        border-color: var(--md-sys-color-primary);
        color: var(--md-sys-color-on-primary);
    }

    .day-toggle:disabled {
        cursor: default;
        opacity: 0.6;
    }

    .transition-remove {
        margin-left: auto;
        --md-outlined-icon-button-container-height: 32px;
        --md-outlined-icon-button-container-width: 32px;
        --md-outlined-icon-button-icon-size: 16px;
    }

    .editor-errors {
        margin: 0;
        padding-left: 20px;
        color: var(--danger-color);
        font-size: 0.85rem;
    }

    .editor-actions {
        display: flex;
        gap: 8px;
    }
`;
