/**
 * @license
 * Copyright 2025-2026 Open Home Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

/** Vendor-name cache shared by all views, filled from the server's `get_vendor_names` command. */

export interface VendorNameSource {
    getVendorNames(filterVendors?: number[]): Promise<Record<string, string>>;
}

/** `null`: asked without getting a name; not asked again, so a failing server is not polled on every render. */
const names = new Map<number, string | null>();
const pending = new Set<number>();
let version = 0;

export function vendorName(vendorId: number): string | undefined {
    return names.get(vendorId) ?? undefined;
}

/** Changes whenever names are added; for render caches (`guard`) that must refresh when a name arrives. */
export function vendorNamesVersion(): number {
    return version;
}

/** Fetches names not yet known or in flight. Resolves true when new names were added. Never rejects. */
export async function loadVendorNames(source: VendorNameSource, vendorIds: Iterable<number>): Promise<boolean> {
    const missing = [...new Set(vendorIds)].filter(id => !names.has(id) && !pending.has(id));
    if (missing.length === 0) return false;
    missing.forEach(id => pending.add(id));
    let added = false;
    let result: Record<string, string> = {};
    try {
        result = await source.getVendorNames(missing);
    } catch {
        // Fall back to the bare vendor id.
    }
    for (const id of missing) {
        const name = result[String(id)];
        names.set(id, name || null);
        pending.delete(id);
        if (name) added = true;
    }
    if (added) version++;
    return added;
}

export function resetVendorNames(): void {
    names.clear();
    pending.clear();
    version = 0;
}
