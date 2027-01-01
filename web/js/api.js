// Praten met de server.
export class ApiError extends Error {
  constructor(message, status, data = {}) { super(message); this.status = status; this.data = data; }
}

// Bij een verbroken verbinding stoppen de wachtende opvragingen, zodat de pagina daarna meteen weer ververst.
let reading = new AbortController();
export function dropReads() { reading.abort(); reading = new AbortController(); }

// Zonder body is het een opvraging, met body een wijziging. Een fout van de server komt als ApiError, in gewone taal.
export async function api(path, body) {
  const options = body === undefined ? { signal: reading.signal }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let response;
  try { response = await fetch(path, options); }
  catch { throw new ApiError("Geen verbinding met de server", 0); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== "/api/login") location.reload();
  if (!response.ok) throw new ApiError(data.error || "Er ging iets mis", response.status, data);
  return data;
}

// Antwoordt de server? Een server die uit staat geeft vaak geen fout maar helemaal niets, vandaar de tijdslimiet.
export async function alive() {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 6000);
  try { return (await fetch("/api/session", { cache: "no-store", signal: stop.signal })).ok; }
  catch { return false; }
  finally { clearTimeout(timer); }
}
