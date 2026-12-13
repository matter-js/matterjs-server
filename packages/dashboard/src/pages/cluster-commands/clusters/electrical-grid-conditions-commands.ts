/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { css, html, nothing, type CSSResultGroup, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import {
    ELECTRICAL_GRID_CONDITIONS_CLUSTER_ID,
    electricalGridConditionsInfo,
    formatCarbonIntensity,
    type GridConditionsEntryInfo,
    type ThreeLevel,
} from "../../../util/electrical-grid-conditions.js";
import { formatEpochTime } from "../../../util/time.js";
import { BaseClusterCommands } from "../base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

/**
 * Read-only decoding panel for the ElectricalGridConditions cluster (ID: 0xA0 / 160).
 */
@customElement("electrical-grid-conditions-cluster-commands")
export class ElectricalGridConditionsClusterCommands extends BaseClusterCommands {
    override render() {
        if (!this.node || this.cluster !== ELECTRICAL_GRID_CONDITIONS_CLUSTER_ID) return nothing;
        const info = electricalGridConditionsInfo(this.node.attributes, this.endpoint);
        if (!info.supported) return nothing;

        return html`
            <details class="command-panel" open>
                <summary>Electrical Grid Conditions</summary>
                <div class="command-content">
                    <dl class="info-grid">
                        <dt>Local generation</dt>
                        <dd>
                            ${
                                info.localGenerationAvailable === undefined
                                    ? "Unknown"
                                    : info.localGenerationAvailable
                                      ? "Available"
                                      : "Not available"
                            }
                        </dd>
                    </dl>
                    ${this._renderCurrent(info.currentConditions)}
                    ${info.forecasting ? this._renderForecast(info.forecastConditions) : nothing}
                </div>
            </details>
        `;
    }

    private _renderCurrent(entry: GridConditionsEntryInfo | undefined): TemplateResult {
        if (!entry) return html`<div class="current unknown">Current conditions unknown</div>`;
        return html`
            <div class="current">
                <div class="current-header">
                    <span class="tag">Now</span>
                    <span class="range">${this._renderRange(entry)}</span>
                </div>
                <div class="current-grid">
                    <span class="label">Grid</span>
                    ${this._renderLevel(entry.gridCarbonLevel)}
                    <span class="value">${formatCarbonIntensity(entry.gridCarbonIntensity) ?? "—"}</span>
                    <span class="label">Premises</span>
                    ${this._renderLevel(entry.localCarbonLevel)}
                    <span class="value">${formatCarbonIntensity(entry.localCarbonIntensity) ?? "—"}</span>
                </div>
            </div>
        `;
    }

    private _renderRange(entry: GridConditionsEntryInfo): TemplateResult {
        return entry.periodEnd !== undefined
            ? html`${formatEpochTime(entry.periodStart)}–${formatEpochTime(entry.periodEnd)}`
            : html`from ${formatEpochTime(entry.periodStart)}`;
    }

    private _renderLevel(level: ThreeLevel | undefined): TemplateResult {
        return level ? html`<span class="level ${level}">${level}</span>` : html`<span class="level">unknown</span>`;
    }

    private _renderForecast(entries: GridConditionsEntryInfo[]): TemplateResult {
        if (entries.length === 0) return html`<div class="unknown">No forecast reported</div>`;
        return html`
            <details class="forecast">
                <summary>Forecast (${entries.length})</summary>
                <table>
                    <thead>
                        <tr>
                            <th>Period</th>
                            <th>Grid</th>
                            <th>Premises</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${entries.map(
                            entry => html`
                                <tr>
                                    <td>${this._renderRange(entry)}</td>
                                    <td>
                                        ${this._renderLevel(entry.gridCarbonLevel)}
                                        ${formatCarbonIntensity(entry.gridCarbonIntensity) ?? ""}
                                    </td>
                                    <td>
                                        ${this._renderLevel(entry.localCarbonLevel)}
                                        ${formatCarbonIntensity(entry.localCarbonIntensity) ?? ""}
                                    </td>
                                </tr>
                            `,
                        )}
                    </tbody>
                </table>
            </details>
        `;
    }

    static override styles: CSSResultGroup = [
        BaseClusterCommands.styles,
        css`
            .command-content {
                font-size: 14px;
            }
            .info-grid {
                display: grid;
                grid-template-columns: auto 1fr;
                gap: 6px 16px;
                margin: 0 0 12px 0;
            }
            .info-grid dt {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
                font-size: 13px;
            }
            .info-grid dd {
                margin: 0;
                font-weight: 500;
            }
            .current {
                margin-bottom: 12px;
            }
            .current-header {
                display: flex;
                align-items: baseline;
                gap: 8px;
                margin-bottom: 6px;
            }
            .tag {
                text-transform: uppercase;
                opacity: 0.6;
                font-weight: 500;
            }
            .range,
            .unknown {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
            }
            .current-grid {
                display: grid;
                grid-template-columns: auto auto 1fr;
                align-items: center;
                gap: 6px 12px;
            }
            .current-grid .label {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
                font-size: 13px;
            }
            .current-grid .value {
                font-weight: 700;
            }
            .level {
                display: inline-block;
                padding: 1px 8px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 500;
                text-transform: uppercase;
                color: var(--text-color, rgba(0, 0, 0, 0.6));
                border: 1px solid var(--md-sys-color-outline-variant);
            }
            .level.low {
                color: var(--md-sys-color-on-surface);
                background: color-mix(in srgb, var(--success-color) 18%, transparent);
                border-color: color-mix(in srgb, var(--success-color) 40%, transparent);
            }
            .level.medium {
                color: var(--md-sys-color-on-surface);
                background: color-mix(in srgb, var(--signal-color-medium) 18%, transparent);
                border-color: color-mix(in srgb, var(--signal-color-medium) 40%, transparent);
            }
            .level.high {
                color: var(--md-sys-color-on-surface);
                background: color-mix(in srgb, var(--danger-color) 18%, transparent);
                border-color: color-mix(in srgb, var(--danger-color) 40%, transparent);
            }
            details.forecast summary {
                cursor: pointer;
                color: var(--md-sys-color-primary);
            }
            details.forecast table {
                width: 100%;
                border-collapse: collapse;
                margin-top: 8px;
            }
            details.forecast th {
                text-align: left;
                text-transform: uppercase;
                opacity: 0.6;
                padding: 6px 10px;
                border-bottom: 1px solid var(--md-sys-color-outline-variant);
            }
            details.forecast td {
                padding: 6px 10px;
                border-bottom: 1px solid var(--md-sys-color-outline-variant);
            }
        `,
    ];
}

registerClusterCommands(ELECTRICAL_GRID_CONDITIONS_CLUSTER_ID, "electrical-grid-conditions-cluster-commands", {
    renderWhenOffline: true,
});

declare global {
    interface HTMLElementTagNameMap {
        "electrical-grid-conditions-cluster-commands": ElectricalGridConditionsClusterCommands;
    }
}
