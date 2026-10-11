// UnyKorn Chain explorer data: parse Aura block digests and shape blocks for the public network page.
export const SLOT_MS = 6000;

// Aura pre-runtime digest: 0x06 | "aura" (61757261) | compact len 8 (0x20) | slot u64 little-endian.
export function auraSlot(logs) {
  for (const l of logs || []) {
    const h = String(l).toLowerCase();
    if (h.startsWith("0x066175726120") && h.length >= 14 + 16) {
      const le = h.slice(14, 30);
      let v = 0n;
      for (let i = 14; i >= 0; i -= 2) v = (v << 8n) | BigInt(parseInt(le.slice(i, i + 2), 16));
      return v;
    }
  }
  return null;
}

// One block row: number, hash, time from the Aura slot, producing authority (slot mod live authority count, 1-based), extrinsics.
export function shapeBlock({ number, hash, header, extrinsics, finalized, authorities }) {
  const slot = auraSlot(header && header.digest && header.digest.logs);
  const n = Number(authorities) || 0;
  return {
    number, hash,
    time: slot != null ? new Date(Number(slot * BigInt(SLOT_MS))).toISOString() : null,
    validator: slot != null && n > 0 ? Number(slot % BigInt(n)) + 1 : null,
    extrinsics: Array.isArray(extrinsics) ? extrinsics.length : null,
    finalized: number <= finalized,
  };
}

// Blocks produced per authority index (0-based) in a list of shaped rows.
export function producedByAuthority(rows) {
  const out = {};
  for (const r of rows || []) if (r.validator) out[r.validator - 1] = (out[r.validator - 1] || 0) + 1;
  return out;
}

// Average seconds between the oldest and newest block in a list of shaped rows.
export function avgBlockSeconds(rows) {
  const t = rows.filter((r) => r.time).map((r) => ({ n: r.number, t: Date.parse(r.time) })).sort((a, b) => a.n - b.n);
  if (t.length < 2) return null;
  const span = (t[t.length - 1].t - t[0].t) / 1000, blocks = t[t.length - 1].n - t[0].n;
  return blocks > 0 ? Math.round((span / blocks) * 10) / 10 : null;
}
