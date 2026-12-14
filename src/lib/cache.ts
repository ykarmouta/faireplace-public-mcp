/**
 * Reference data the API serves to everyone (lease types, rent-control
 * territories), kept for an hour in the isolate. A failed fetch is not cached.
 */
import type { Env } from "../env";
import { callPublicToolGet } from "./api";

const TTL_MS = 60 * 60 * 1000;
const store = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, load: () => Promise<T | null>): Promise<T | null> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await load();
  if (value !== null) store.set(key, { at: Date.now(), value });
  return value;
}

/** Test hook. */
export function clearCache(): void {
  store.clear();
}

export interface Ref {
  id: string;
  name?: string;
  code?: string;
}
export interface Referentials {
  lease_types: Ref[];
  estate_types: Ref[];
  place_types: Ref[];
  default_place_type_id: string;
  default_country_id: string;
}

export function getReferentials(env: Env): Promise<Referentials | null> {
  return cached("referentials", async () => {
    const r = await callPublicToolGet(env, "referentials");
    const j = r.json as Partial<Referentials>;
    if (!r.ok || !Array.isArray(j?.lease_types) || !j.default_country_id) return null;
    return j as Referentials;
  });
}

export interface Territory {
  code: string;
  label: string;
  postal_codes: string[];
}

export function getTerritories(env: Env): Promise<Territory[] | null> {
  return cached("territories", async () => {
    const r = await callPublicToolGet(env, "rent-control/territories");
    const j = r.json as { data?: Territory[] } | Territory[];
    const list = Array.isArray(j) ? j : j?.data;
    return r.ok && Array.isArray(list) ? list : null;
  });
}

export interface IrlValue {
  quarter: string;
  value: number;
  region?: string;
  region_label?: string;
}

export function getLatestIrl(env: Env, region: string): Promise<IrlValue | null> {
  return cached(`irl:${region}`, async () => {
    const r = await callPublicToolGet(env, "irl/latest", { region });
    const j = r.json as IrlValue;
    return r.ok && typeof j?.quarter === "string" && typeof j.value === "number" ? j : null;
  });
}

/** IRL region of a French postal code: Corsica and overseas have their own index. */
export function irlRegion(postalCode: string): "metropole" | "corse" | "outre_mer" {
  if (/^20\d{3}$/.test(postalCode)) return "corse";
  if (/^97\d{3}$/.test(postalCode)) return "outre_mer";
  return "metropole";
}
