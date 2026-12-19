// Shared by index.html and admin.html.
const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Call the "api" Edge Function; throw with its error message on failure.
async function callApi(body) {
  const { data, error } = await db.functions.invoke("api", { body });
  if (error) {
    let msg = error.message;
    try {
      msg = (await error.context.json()).error || msg;
    } catch {}
    throw new Error(msg);
  }
  return data;
}

// Throw on Supabase read errors.
function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// "Los Hermanos  Dominicana in Columbia Heights  $"
const placeLabel = (p) => {
  const where = p.kind && p.area ? `${p.kind} in ${p.area}` : p.kind || p.area || "";
  const meta = esc(where) + (p.price ? `<span class="price">${esc(p.price)}</span>` : "");
  return esc(p.name) + (meta ? `<div class="meta">${meta}</div>` : "");
};
// ---------- cities ----------
const cityKey = (p) => `${p.city}, ${p.state}`;
const citiesOf = (places) => [...new Set(places.map(cityKey))].sort();

// Draw a row of city buttons and return the selected city ("Washington, DC").
// The choice is remembered across visits; clicking a city calls onChange().
function renderCityPicker(el, places, onChange) {
  const cities = citiesOf(places);
  let current = localStorage.getItem("city");
  if (!cities.includes(current)) current = cities[0];
  el.innerHTML = cities
    .map((c) => `<button type="button" class="city${c === current ? " on" : ""}" data-city="${esc(c)}">${esc(c)}</button>`)
    .join("");
  el.onclick = (e) => {
    if (!e.target.dataset.city) return;
    localStorage.setItem("city", e.target.dataset.city);
    onChange();
  };
  return current;
}

// Visit date; imported visits have no date.
const dateStr = (iso) =>
  iso ? new Date(iso).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : "Before the app";
const timeStr = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
