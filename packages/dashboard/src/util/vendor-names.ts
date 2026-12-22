/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

import { ConnectionClosedError } from "@matter-server/ws-client";

/** Vendor-name cache shared by all views, filled from the server's `get_vendor_names` command. */

export interface VendorNameSource {
    getVendorNames(filterVendors?: number[]): Promise<Record<string, string>>;
}

/** `null`: asked without getting a name; not asked again, so a failing server is not polled on every render. */
const names = new Map<number, string | null>();
const pending = new Map<number, Promise<void>>();
let version = 0;

export function vendorName(vendorId: number): string | undefined {
    return names.get(vendorId) ?? undefined;
}

/** Changes whenever names are added; for render caches (`guard`) that must refresh when a name arrives. */
export function vendorNamesVersion(): number {
    return version;
}

/**
 * Fetches names not yet known; an id already in flight is awaited, not requested again. Resolves true when any id that
 * was unknown at the call now has a name, so every waiting view can re-render. Never rejects.
 */
export async function loadVendorNames(source: VendorNameSource, vendorIds: Iterable<number>): Promise<boolean> {
    const unknown = [...new Set(vendorIds)].filter(id => !names.has(id));
    const missing = unknown.filter(id => !pending.has(id));
    if (missing.length > 0) {
        const request = fetchVendorNames(source, missing);
        missing.forEach(id => pending.set(id, request));
    }
    await Promise.all(unknown.map(id => pending.get(id)));
    return unknown.some(id => vendorName(id) !== undefined);
}

async function fetchVendorNames(source: VendorNameSource, vendorIds: number[]): Promise<void> {
    let result: Record<string, string> = {};
    try {
        result = await source.getVendorNames(vendorIds);
    } catch (error) {
        console.warn("Vendor name lookup failed:", error);
        if (error instanceof ConnectionClosedError) {
            // The dashboard reconnects without a page reload, so these ids must stay askable.
            vendorIds.forEach(id => pending.delete(id));
            return;
        }
    }
    let added = false;
    for (const id of vendorIds) {
        const name = result[String(id)];
        names.set(id, name || null);
        pending.delete(id);
        if (name) added = true;
    }
    if (added) version++;
}

export function resetVendorNames(): void {
    names.clear();
    pending.clear();
    version = 0;
}
