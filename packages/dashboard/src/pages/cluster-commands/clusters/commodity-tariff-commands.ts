/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { css, html, nothing, type CSSResultGroup, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import {
    COMMODITY_TARIFF_CLUSTER_ID,
    commodityTariffInfo,
    formatMinutesOfDay,
    formatPowerThreshold,
    formatRandomization,
    formatTariffPrice,
    type RandomizationInfo,
    type ScheduleRow,
    type TariffComponentInfo,
    type TariffRange,
} from "../../../util/commodity-tariff.js";
import { formatEpochTime } from "../../../util/time.js";
import { BaseClusterCommands } from "../base-cluster-commands.js";
import { registerClusterCommands } from "../registry.js";

const CLOCK_REFRESH_MS = 60_000;

/**
 * Read-only decoding panel for the CommodityTariff cluster (ID: 0x700 / 1792).
 */
@customElement("commodity-tariff-cluster-commands")
export class CommodityTariffClusterCommands extends BaseClusterCommands {
    private _clockRefresh?: ReturnType<typeof setInterval>;

    override connectedCallback() {
        super.connectedCallback();
        // "Now"/"Next" can be resolved from the clock, which moves on without any attribute update.
        this._clockRefresh = setInterval(() => this.requestUpdate(), CLOCK_REFRESH_MS);
    }

    override disconnectedCallback() {
        super.disconnectedCallback();
        clearInterval(this._clockRefresh);
        this._clockRefresh = undefined;
    }

    override render() {
        if (!this.node || this.cluster !== COMMODITY_TARIFF_CLUSTER_ID) return nothing;
        const info = commodityTariffInfo(this.node.attributes, this.endpoint);
        if (!info.supported) return nothing;

        const { label, providerName } = info.tariffInfo ?? {};
        const defaultRandomization = formatRandomization(info.defaultRandomization);

        return html`
            <details class="command-panel" open>
                <summary>Commodity Tariff</summary>
                <div class="command-content">
                    ${
                        label !== undefined || providerName !== undefined
                            ? html`<p class="tariff-header">
                                  ${label !== undefined ? html`<b>${label}</b>` : nothing}
                                  ${providerName !== undefined ? html` — ${providerName}` : nothing}
                              </p>`
                            : nothing
                    }

                    <div class="now-next">
                        ${this._renderPriceLine(
                            "current",
                            info.currentComponent,
                            info.currentComponents,
                            info.currentRange,
                            info.currentRandomization,
                            info.tariffUnit,
                        )}
                        ${this._renderPriceLine(
                            "next",
                            info.nextComponent,
                            info.nextComponents,
                            info.nextRange,
                            info.nextRandomization,
                            info.tariffUnit,
                        )}
                    </div>
                    ${
                        info.calculated
                            ? html`<p class="calculated-note">
                                  Calculated from the tariff calendar and this browser's clock where the device reports
                                  no current value.
                              </p>`
                            : nothing
                    }
                    ${this._renderSchedule("Today", info.todaySchedule, info.todayType, info.tariffUnit)}
                    ${this._renderSchedule("Tomorrow", info.tomorrowSchedule, info.tomorrowType, info.tariffUnit)}

                    <dl class="info-grid">
                        ${
                            info.startDate !== undefined
                                ? html`<dt>Valid since</dt>
                                      <dd>${formatEpochTime(info.startDate)}</dd>`
                                : nothing
                        }
                        ${
                            info.tariffUnit
                                ? html`<dt>Unit</dt>
                                      <dd>${info.tariffUnit}</dd>`
                                : nothing
                        }
                        ${
                            info.tariffInfo?.blockMode
                                ? html`<dt>Block mode</dt>
                                      <dd title=${info.tariffInfo.blockModeDescription ?? nothing}>
                                          ${info.tariffInfo.blockMode}
                                      </dd>`
                                : nothing
                        }
                        ${
                            defaultRandomization
                                ? html`<dt>Default start shift</dt>
                                      <dd>${defaultRandomization}</dd>`
                                : nothing
                        }
                    </dl>
                </div>
            </details>
        `;
    }

    private _renderPriceLine(
        kind: "current" | "next",
        component: TariffComponentInfo | undefined,
        components: TariffComponentInfo[],
        range: TariffRange | undefined,
        randomization: RandomizationInfo | undefined,
        tariffUnit: string | undefined,
    ): TemplateResult {
        if (!component && !range) return html``;
        const text = component?.label ?? component?.price?.priceType ?? "Unknown period";
        const price = formatTariffPrice(component?.price);
        const rangeText = range
            ? range.end !== undefined
                ? html`${formatEpochTime(range.start)}–${formatEpochTime(range.end)}`
                : html`from ${formatEpochTime(range.start)}`
            : nothing;
        return html`
            <div class="tariff-row ${kind}">
                <span class="tag">${kind === "current" ? "Now" : "Next"}</span>
                <span class="text">${text}${price ? html` — ${price}` : nothing}</span>
                <span class="range">${rangeText}</span>
            </div>
            ${this._renderBadges(this._badges(component, components, randomization, tariffUnit))}
        `;
    }

    /** Threshold and Predicted qualify the price, so only the priced component contributes them. */
    private _badges(
        priced: TariffComponentInfo | undefined,
        components: TariffComponentInfo[],
        randomization: RandomizationInfo | undefined,
        tariffUnit: string | undefined,
    ): string[] {
        const badges = new Array<string>();
        if (priced?.predicted) badges.push("Predicted");
        if (priced?.threshold !== undefined) {
            badges.push(`Threshold ${priced.threshold}${tariffUnit ? ` ${tariffUnit}` : ""}`);
        }
        for (const { friendlyCredit, auxiliaryLoad, peakPeriod, powerThreshold } of components) {
            if (friendlyCredit) badges.push("Friendly credit");
            if (auxiliaryLoad) badges.push(`Aux load ${auxiliaryLoad.number}: ${auxiliaryLoad.requiredState}`);
            if (peakPeriod) badges.push(`Peak ${peakPeriod.peakPeriod}: ${peakPeriod.severity}`);
            if (powerThreshold) {
                const parts = new Array<string>();
                if (powerThreshold.powerThreshold !== undefined) {
                    parts.push(formatPowerThreshold(powerThreshold.powerThreshold, "W"));
                }
                if (powerThreshold.apparentPowerThreshold !== undefined) {
                    parts.push(formatPowerThreshold(powerThreshold.apparentPowerThreshold, "VA"));
                }
                if (powerThreshold.source !== undefined) parts.push(powerThreshold.source);
                if (parts.length > 0) badges.push(`Power threshold ${parts.join(", ")}`);
            }
        }
        const startShift = formatRandomization(randomization);
        if (startShift) badges.push(`Start shifted ${startShift}`);
        return badges;
    }

    private _renderBadges(badges: string[]): TemplateResult | typeof nothing {
        if (badges.length === 0) return nothing;
        return html`<div class="component-badges">
            ${badges.map(badge => html`<span class="badge">${badge}</span>`)}
        </div>`;
    }

    private _renderSchedule(
        day: string,
        rows: ScheduleRow[],
        dayType: string | undefined,
        tariffUnit: string | undefined,
    ): TemplateResult | typeof nothing {
        if (rows.length === 0) return nothing;
        return html`
            <details class="schedule">
                <summary>${day}'s schedule${dayType ? html` — ${dayType}` : nothing}</summary>
                ${this._renderScheduleTable(rows, tariffUnit)}
            </details>
        `;
    }

    private _renderScheduleTable(rows: ScheduleRow[], tariffUnit: string | undefined): TemplateResult {
        const badges = rows.map(row => this._badges(row.component, row.components, row.randomization, tariffUnit));
        const showDetails = badges.some(rowBadges => rowBadges.length > 0);
        return html`
            <table class="tariff-schedule">
                <thead>
                    <tr>
                        <th>Time</th>
                        <th>Period</th>
                        <th>Price</th>
                        ${showDetails ? html`<th>Details</th>` : nothing}
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(
                        (row, index) => html`
                            <tr>
                                <td>${formatMinutesOfDay(row.startMinutes)}–${formatMinutesOfDay(row.endMinutes)}</td>
                                <td>${row.label ?? "—"}</td>
                                <td>${formatTariffPrice(row.price) ?? "—"}</td>
                                ${showDetails ? html`<td>${this._renderBadges(badges[index])}</td>` : nothing}
                            </tr>
                        `,
                    )}
                </tbody>
            </table>
        `;
    }

    static override styles: CSSResultGroup = [
        BaseClusterCommands.styles,
        css`
            .command-content {
                font-size: 14px;
            }
            .tariff-header {
                margin: 0 0 12px 0;
                color: var(--text-color, rgba(0, 0, 0, 0.6));
            }
            .now-next {
                display: flex;
                flex-direction: column;
                gap: 4px;
                margin-bottom: 12px;
            }
            .tariff-row {
                display: flex;
                align-items: baseline;
                gap: 8px;
            }
            .tariff-row.current {
                font-weight: 700;
            }
            .tariff-row .tag {
                min-width: 40px;
                text-transform: uppercase;
                opacity: 0.6;
                font-weight: 500;
            }
            .tariff-row .range {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
                font-weight: 400;
            }
            .component-badges {
                display: flex;
                flex-wrap: wrap;
                gap: 4px;
                margin: 0 0 4px 48px;
            }
            .tariff-schedule .component-badges {
                margin: 0;
            }
            .component-badges .badge {
                font-size: 12px;
                font-weight: 400;
                color: var(--md-sys-color-on-surface-variant);
                background: var(--md-sys-color-surface-variant);
                border-radius: 4px;
                padding: 2px 6px;
            }
            .calculated-note {
                margin: -4px 0 12px 0;
                font-size: 12px;
                color: var(--text-color, rgba(0, 0, 0, 0.6));
            }
            details.schedule {
                margin-bottom: 12px;
            }
            details.schedule summary {
                cursor: pointer;
                color: var(--md-sys-color-primary);
            }
            .tariff-schedule {
                width: 100%;
                border-collapse: collapse;
                margin-top: 8px;
            }
            .tariff-schedule th {
                text-align: left;
                text-transform: uppercase;
                opacity: 0.6;
                padding: 6px 10px;
                border-bottom: 1px solid var(--md-sys-color-outline-variant);
            }
            .tariff-schedule td {
                padding: 6px 10px;
                border-bottom: 1px solid var(--md-sys-color-outline-variant);
            }
            .info-grid {
                display: grid;
                grid-template-columns: auto 1fr;
                gap: 6px 16px;
                margin: 0;
            }
            .info-grid dt {
                color: var(--text-color, rgba(0, 0, 0, 0.6));
            }
            .info-grid dd {
                margin: 0;
                font-weight: 500;
            }
        `,
    ];
}

registerClusterCommands(COMMODITY_TARIFF_CLUSTER_ID, "commodity-tariff-cluster-commands", {
    renderWhenOffline: true,
});

declare global {
    interface HTMLElementTagNameMap {
        "commodity-tariff-cluster-commands": CommodityTariffClusterCommands;
    }
}
