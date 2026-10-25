// Canary for proof.unykorn.org / chain.unykorn.ai (T8 item 9). Pure rules over inputs the Worker gathers.
// red = something that should have advanced did not; grey = could not be read this time (never counted as green proof).
export const LAG_MS = 35 * 60 * 1000; // anchor jobs run every 15 minutes; two missed runs plus slack
export const CHECKPOINT_MAX_MS = 26 * 3600 * 1000; // daily Base checkpoint, 2 h slack
export const MAX_FINALITY_LAG = 10; // blocks

const day = (iso) => (iso ? String(iso).slice(0, 10) : "unknown");
const older = (iso, now, ms) => !iso || now - Date.parse(iso) > ms;

function parity(streams, key, now) {
  const a = streams && streams[key], b = streams && streams["uny:" + key];
  if (!a || !b) return { state: "grey", detail: "stream counts not readable" };
  if (a.records === b.records) return { state: "green", detail: a.records + " records on both chains" };
  const newer = Date.parse(a.last_at) > Date.parse(b.last_at) ? a : b;
  if (!older(newer.last_at, now, LAG_MS)) return { state: "green", detail: "record chain " + a.records + ", UnyKorn Chain " + b.records + "; the other chain's next run is due" };
  return { state: "red", detail: "record chain has " + a.records + " records, UnyKorn Chain " + b.records + " (since " + newer.last_at + ")" };
}

export function evaluateCanary(x) {
  const now = x.now;
  const checks = [];
  const add = (key, label, state, detail) => checks.push({ key, label, state, detail });

  const job = x.record_job;
  add("record_job", "Anchor job", job && job.ok ? "green" : "red", job ? job.reason : "no report");

  const u = x.uny;
  add("uny_chain", "UnyKorn Chain finality", u && u.ok && u.lag <= MAX_FINALITY_LAG ? "green" : "red",
    u && u.ok ? "finalized #" + u.finalized + ", " + u.lag + " behind the head" : "not answering or not finalizing");

  // Rail: every paid receipt must be on chain within the lag window.
  if (!x.rail) add("rail", "Payment receipts", "grey", "the rail's receipt list could not be read");
  else {
    const late = x.rail.unanchored.filter((r) => older(r.at, now, LAG_MS));
    const waiting = x.rail.unanchored.length - late.length;
    const p = parity(x.streams, "rail", now);
    if (late.length) add("rail", "Payment receipts", "red", late.length + " receipt(s) not on chain after 35 min: " + late.slice(0, 3).map((r) => r.id).join(", "));
    else if (p.state === "red") add("rail", "Payment receipts", "red", p.detail);
    else add("rail", "Payment receipts", "green", "latest " + x.rail.checked + " receipts on chain; " + p.detail + (waiting ? "; " + waiting + " waiting for the next 15-minute run" : ""));
  }

  // Desk: private records; checked through the job's report and the two chains agreeing.
  const deskFailed = job && Array.isArray(job.failed) && job.failed.some((f) => /desk/.test(f));
  const dp = parity(x.streams, "desk", now);
  add("desk", "Desk records", deskFailed ? "red" : dp.state, deskFailed ? "the anchor job reported a desk failure" : dp.detail);

  // Agents: a quiet stream is fine. Red only if a live card is new or changed and still not anchored.
  if (!x.agents) add("agents", "Agent records", "grey", "agent cards could not be read");
  else {
    const stuck = x.agents.missing.filter((m) => older(m.first_seen, now, LAG_MS));
    const last = x.streams && x.streams.agents ? x.streams.agents.last_at : null;
    if (stuck.length) add("agents", "Agent records", "red", stuck.length + " new or changed agent card(s) not on chain after 35 min: " + stuck.slice(0, 3).map((m) => m.ref).join(", "));
    else if (x.agents.missing.length) add("agents", "Agent records", "green", x.agents.missing.length + " changed card(s) waiting for the next 15-minute run");
    else add("agents", "Agent records", "green", "no new agent records since " + day(last) + "; all " + x.agents.live_cards + " live agent cards match their recorded fingerprints");
  }

  const v = x.validators;
  const vOk = v && v.ok;
  add("validators", "Validator identities", vOk ? "green" : "red",
    v ? v.rows + " rows for " + (v.headline == null ? "an unreadable" : v.headline) + " live validators, " + v.unverified + " unverified" : "not readable");

  const c = x.checkpoint;
  if (!c) add("checkpoint", "Daily Base checkpoint", "red", "no checkpoint on file");
  else if (older(c.at, now, CHECKPOINT_MAX_MS)) add("checkpoint", "Daily Base checkpoint", "red", "last checkpoint " + c.at + " is more than 26 h old");
  else if (c.base_read && c.calldata_ok === false) add("checkpoint", "Daily Base checkpoint", "red", c.reason || "the Base transaction data does not match the published digest");
  else if (c.base_read && c.calldata_ok === true) add("checkpoint", "Daily Base checkpoint", "green", "written " + c.at + "; the checkpoint wallet's mined Base transaction carries the digest");
  else add("checkpoint", "Daily Base checkpoint", "grey", "written " + c.at + "; " + (c.reason || "Base not readable from the edge this time") + ", so the Base link is not confirmed");

  // Overall: green only if every check is green. Red outranks grey; grey (unread) is never counted as green.
  const red = checks.some((k) => k.state === "red");
  const grey = !red && checks.some((k) => k.state !== "green");
  const status = red ? "red" : grey ? "grey" : "green";
  return { ok: status === "green", status, checks, checked_at: new Date(now).toISOString() };
}
