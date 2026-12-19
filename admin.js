// Logging in (password + authenticator code) returns a 12-hour session token.
// Only the token is kept, in sessionStorage (cleared when the tab closes).
let token = sessionStorage.getItem("adminToken");
let data = { friends: [], places: [], reviews: [], visits: [], guests: [] };
let latest = []; // each friend's most recent review per place
let newGuests = []; // people typed in for the next code who aren't friends yet
const LOVED = 4; // stars needed to count as "loved"
const msg = $("msg");

// ---------- load (names come only through the admin function) ----------
// Admin requests carry the token; an expired one sends you back to the login form.
async function adminApi(body) {
  try {
    return await callApi({ ...body, token });
  } catch (err) {
    if (err.message.includes("log in again")) logOut();
    throw err;
  }
}

function logOut() {
  token = null;
  sessionStorage.removeItem("adminToken");
  $("panel").hidden = $("otp-form").hidden = true;
  $("login-form").hidden = false;
}

async function load() {
  data = await adminApi({ action: "admin_data" });
  latest = latestReviews(data.reviews);
  renderWho();
  renderDecide();
  renderVisits();
  renderPlaceSelect();
  renderGuestChips();
  renderActive();
}

// Keep only each friend's most recent review of each place.
function latestReviews(reviews) {
  const byKey = new Map();
  for (const r of reviews) {
    const key = r.place_id + "|" + r.friend;
    const cur = byKey.get(key);
    if (!cur || r.created_at > cur.created_at) byKey.set(key, r);
  }
  return [...byKey.values()];
}

function showPanel() {
  $("login-form").hidden = $("otp-form").hidden = true;
  $("panel").hidden = false;
}

// ---------- decide (uses each friend's latest review) ----------
const reviewsFor = (placeId) => latest.filter((r) => r.place_id === placeId);
const reviewBy = (placeId, friend) => latest.find((r) => r.place_id === placeId && r.friend === friend);
const avg = (rs) => rs.reduce((s, r) => s + r.stars, 0) / rs.length;
const selectedFriends = () => [...document.querySelectorAll("#who input:checked")].map((i) => i.value);

function renderWho() {
  const checked = new Set(selectedFriends());
  $("who").innerHTML = data.friends.length
    ? data.friends
        .map((f) => `<label class="chip"><input type="checkbox" value="${esc(f)}" ${checked.has(f) ? "checked" : ""}>${esc(f)}</label>`)
        .join("")
    : `<p class="hint">No friends yet. They appear after their first review.</p>`;
}

function renderDecide() {
  const city = renderCityPicker($("decide-city"), data.places, renderDecide);
  const cityPlaces = data.places.filter((p) => cityKey(p) === city);
  const group = selectedFriends();
  if (!group.length) {
    $("loved").innerHTML = $("new").innerHTML = `<li class="empty">Tap the people who are going.</li>`;
    return;
  }

  // Everyone in the group has rated it, and all gave >= LOVED.
  const loved = cityPlaces
    .map((p) => ({ p, rs: group.map((f) => reviewBy(p.id, f)) }))
    .filter(({ rs }) => rs.every((r) => r && r.stars >= LOVED))
    .map(({ p, rs }) => ({ p, rs, score: avg(rs) }))
    .sort((a, b) => b.score - a.score);

  // Nobody in the group has rated it; the friends who have average >= LOVED.
  const fresh = cityPlaces
    .map((p) => ({ p, rs: reviewsFor(p.id) }))
    .filter(({ rs }) => rs.length && rs.every((r) => !group.includes(r.friend)))
    .map(({ p, rs }) => ({ p, rs, score: avg(rs) }))
    .filter(({ score }) => score >= LOVED)
    .sort((a, b) => b.score - a.score || b.rs.length - a.rs.length);

  $("loved").innerHTML = loved.length
    ? loved.map(resultItem).join("")
    : `<li class="empty">No place all of you rated 4★ or more. Try fewer people.</li>`;
  $("new").innerHTML = fresh.length
    ? fresh.map(resultItem).join("")
    : `<li class="empty">No new suggestions. Your friends need to rate more places.</li>`;
}

function resultItem({ p, rs, score }) {
  const who = rs.map((r) => `${esc(r.friend)} ${r.stars}★`).join(", ");
  return `<li><div><strong>${placeLabel(p)}</strong><div class="meta">${who}</div></div><span class="score">${score.toFixed(1)}</span></li>`;
}

// ---------- visits (average by group, with names) ----------
function renderVisits() {
  const placeById = new Map(data.places.map((p) => [p.id, p]));
  const rows = data.visits
    .map((v) => ({ v, rs: data.reviews.filter((r) => r.visit_code === v.code) }))
    .filter(({ rs }) => rs.length >= 2)
    .sort((a, b) => (b.v.created_at || "").localeCompare(a.v.created_at || ""));

  $("visit-list").innerHTML = rows.length
    ? rows
        .map(({ v, rs }) => {
          const who = rs.map((r) => `${esc(r.friend)} ${r.stars}★`).join(", ");
          return `<li>
            <div><strong>${placeLabel(placeById.get(v.place_id))}</strong>
              <div class="meta">${dateStr(v.created_at)}</div>
              <div class="meta">${who}</div></div>
            <span class="score">${avg(rs).toFixed(1)}</span>
          </li>`;
        })
        .join("")
    : `<li class="empty">No visits with 2 or more reviews yet.</li>`;
}

// ---------- new code ----------
function renderPlaceSelect() {
  const sorted = [...data.places].sort((a, b) => a.name.localeCompare(b.name));
  $("place-select").innerHTML =
    `<option value="">+ New place…</option>` +
    sorted.map((p) => `<option value="${p.id}">${esc(p.name)}${p.area ? " (" + esc(p.area) + ")" : ""}</option>`).join("");
  $("new-place").hidden = false;

  // City list for new places: existing cities, starting with the last one used.
  const last = localStorage.getItem("city");
  $("np-city").innerHTML =
    citiesOf(data.places)
      .map((c) => `<option value="${esc(c)}" ${c === last ? "selected" : ""}>${esc(c)}</option>`)
      .join("") + `<option value="__new">+ Add a city…</option>`;
  onCityChange();
}

function onCityChange() {
  $("np-new-city").hidden = $("np-city").value !== "__new";
}

// "Washington, DC" → { city: "Washington", state: "DC" }, or the typed new city.
function chosenCity() {
  if ($("np-city").value === "__new") return { city: $("np-city-name").value, state: $("np-state").value };
  const value = $("np-city").value;
  const cut = value.lastIndexOf(", ");
  return { city: value.slice(0, cut), state: value.slice(cut + 2) };
}

// ---------- who's at the table ----------
const checkedGuests = () => [...document.querySelectorAll("#guest-chips input:checked")].map((i) => i.value);

function renderGuestChips(alsoCheck = []) {
  const checked = new Set([...checkedGuests(), ...alsoCheck]);
  const names = [...data.friends, ...newGuests].sort((a, b) => a.localeCompare(b));
  $("guest-chips").innerHTML = names
    .map((n) => `<label class="chip"><input type="checkbox" value="${esc(n)}" ${checked.has(n) ? "checked" : ""}>${esc(n)}</label>`)
    .join("");
}

$("add-new-guest").addEventListener("click", () => {
  const typed = $("new-guest").value.trim().replace(/\s+/g, " ");
  if (!typed) return;
  // "nelson" matches the existing "Nelson" instead of making a second one.
  const existing = [...data.friends, ...newGuests].find((n) => n.toLowerCase() === typed.toLowerCase());
  if (!existing) newGuests.push(typed);
  renderGuestChips([existing || typed]);
  $("new-guest").value = "";
});
$("new-guest").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault(); // don't submit the form
    $("add-new-guest").click();
  }
});

// ---------- show a code and its QR ----------
// The QR opens the public page with ?code=..., which goes straight to "pick your name".
function showCode(code, info) {
  const link = new URL("./?code=" + encodeURIComponent(code), location.href).href;
  const qr = qrcode(0, "M"); // 0 = pick the size automatically
  qr.addData(link);
  qr.make();
  $("code-value").textContent = code;
  $("code-qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true, alt: "QR code for " + code });
  $("code-url").href = $("code-url").textContent = link; // tap it to rate it yourself (opens a new tab)
  $("copy-link").textContent = "Copy link";
  $("code-info").textContent = info;
  $("code-result").hidden = false;
}

$("copy-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("code-url").href);
    $("copy-link").textContent = "Copied ✓";
  } catch {
    $("copy-link").textContent = "Copy failed, press and hold the link";
  }
});

// ---------- active codes: add someone late ----------
function renderActive() {
  const now = new Date().toISOString();
  const placeById = new Map(data.places.map((p) => [p.id, p]));
  const active = data.visits.filter((v) => v.expires_at > now).sort((a, b) => b.expires_at.localeCompare(a.expires_at));
  $("active-list").innerHTML = active.length
    ? active
        .map((v) => {
          const who = data.guests.filter((g) => g.visit_code === v.code).map((g) => esc(g.friend)).join(", ");
          return `<li><div style="flex:1">
            <strong>${placeLabel(placeById.get(v.place_id))}</strong>
            <div class="meta">${esc(v.code)}, valid until ${timeStr(v.expires_at)}</div>
            <div class="meta">${who}</div>
            <button type="button" class="secondary" data-qr="${esc(v.code)}" data-info="${esc(placeById.get(v.place_id)?.name || "")}, valid until ${timeStr(v.expires_at)}">Show QR</button>
            <div class="add-row">
              <input placeholder="Add a name" autocomplete="off" data-for="${esc(v.code)}">
              <button type="button" class="secondary" data-code="${esc(v.code)}">Add</button>
            </div>
          </div></li>`;
        })
        .join("")
    : `<li class="empty">No codes are active right now.</li>`;
}

$("active-list").addEventListener("click", async (e) => {
  if (e.target.dataset.qr) {
    showCode(e.target.dataset.qr, e.target.dataset.info);
    $("code-result").scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  const code = e.target.dataset.code;
  if (!code) return;
  const name = document.querySelector(`#active-list input[data-for="${code}"]`).value;
  msg.textContent = "";
  try {
    await adminApi({ action: "add_guest", code, name });
    await load();
  } catch (err) {
    msg.textContent = err.message;
  }
});

$("place-select").addEventListener("change", () => {
  $("new-place").hidden = $("place-select").value !== "";
});
$("np-city").addEventListener("change", onCityChange);

$("code-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg.textContent = "";
  try {
    const placeId = $("place-select").value;
    const guests = checkedGuests();
    if (!guests.length) throw new Error("Tick who's at the table.");
    const body = placeId
      ? { action: "create_code", place_id: placeId, guests }
      : {
          action: "create_code",
          guests,
          name: $("np-name").value,
          area: $("np-area").value,
          kind: $("np-kind").value,
          price: $("np-price").value,
          ...chosenCity(),
        };
    const res = await adminApi(body);

    const placeName = placeId ? $("place-select").selectedOptions[0].textContent : $("np-name").value.trim();
    showCode(res.code, `${placeName} for ${res.guests.length} people, valid until ${timeStr(res.expires_at)}`);

    if (!placeId) {
      const { city, state } = chosenCity();
      localStorage.setItem("city", `${city.trim()}, ${state.trim()}`); // default next time
      ["np-name", "np-area", "np-kind", "np-price", "np-city-name", "np-state"].forEach((id) => ($(id).value = ""));
    }
    // Start the next code with nobody ticked; reload so new friends, places and the active code appear.
    newGuests = [];
    $("guest-chips").innerHTML = "";
    await load();
  } catch (err) {
    msg.textContent = err.message;
  }
});

// ---------- events ----------
// Step 1: password. If it's right, the server gives a 5-minute pass for step 2.
let pass = null;
$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg.textContent = "Checking…";
  try {
    pass = (await callApi({ action: "login", password: $("password").value })).token;
    $("password").value = "";
    $("login-form").hidden = true;
    $("otp-form").hidden = false;
    $("otp").focus();
    msg.textContent = "";
  } catch (err) {
    msg.textContent = err.message;
  }
});

// Step 2: authenticator code → 12-hour session token.
$("otp-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg.textContent = "Checking…";
  try {
    token = (await callApi({ action: "verify_code", pass, otp: $("otp").value })).token;
    sessionStorage.setItem("adminToken", token);
    $("otp").value = "";
    pass = null;
    await load();
    showPanel();
    msg.textContent = "";
  } catch (err) {
    msg.textContent = err.message;
    if (err.message.includes("too long")) logOut(); // pass expired: back to the password step
  }
});

$("who").addEventListener("change", renderDecide);

document.querySelectorAll("nav button").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav button, .tab").forEach((el) => el.classList.remove("active"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.add("active");
  })
);

$("logout").addEventListener("click", () => {
  logOut();
  location.reload();
});

// Stay logged in across reloads within the same tab, until the token expires.
if (token) load().then(showPanel).catch(logOut);
