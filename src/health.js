// Chain health from the anchor job heartbeat: reported recently, blocks advancing, recording succeeded.
export function chainHealthOf(hb, nowMs) {
  if (!hb) return { ok: false, reason: "no report yet" };
  const age = Math.round((nowMs - Date.parse(hb.value.at)) / 1000);
  const v = hb.value;
  if (age > 40 * 60) return { ok: false, reason: "no report for " + Math.round(age / 60) + " min", age_s: age, height: v.height };
  if (v.prev_height != null && v.height <= v.prev_height) return { ok: false, reason: "blocks not advancing", age_s: age, height: v.height };
  if (v.failed && v.failed.length) return { ok: false, reason: "recording failed: " + v.failed.join(", "), age_s: age, height: v.height };
  return { ok: true, reason: "producing blocks and recording", age_s: age, height: v.height };
}

