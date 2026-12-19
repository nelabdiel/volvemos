// Public page: per-place averages only. Names are never loaded here.
const MIN_PEOPLE = 2; // only list places rated by at least this many people

let places = []; // average by person (each friend's latest review)
let visits = []; // average by group (visits with 2+ reviews)
let stars = 0;
let food = 0; // 0 = no food score
let drinks = 0; // 0 = no drinks score
let code = null; // the meal code the friend entered
let entry = null; // the place that code unlocks

async function refresh() {
  const [p, v] = await Promise.all([db.from("place_scores").select("*"), db.from("visit_scores").select("*")]);
  places = check(p);
  visits = check(v);
  renderPlaces();
}

// ---------- all places ----------
function renderPlaces() {
  const city = renderCityPicker($("city-picker"), places, renderPlaces);
  $("places-hint").textContent = `Average scores for places at least ${MIN_PEOPLE} friends have rated.`;
  const rows = places
    .filter((p) => cityKey(p) === city && p.people >= MIN_PEOPLE)
    .sort((a, b) => b.overall - a.overall || b.people - a.people);

  $("place-list").innerHTML = rows.length
    ? rows
        .map(
          (p) => `<li>
            <div><strong>${placeLabel(p)}</strong>${groupSummary(p.id)}</div>
            <div class="stat">
              <span class="score">${Number(p.overall).toFixed(1)}</span>
              <span class="meta">${p.people} people</span>
              ${p.food ? `<span class="meta">food ${Number(p.food).toFixed(1)}★</span>` : ""}
              ${p.drinks ? `<span class="meta">drinks ${Number(p.drinks).toFixed(1)}★</span>` : ""}
            </div>
          </li>`
        )
        .join("")
    : `<li class="empty">No place in ${esc(city || "this city")} has ratings from ${MIN_PEOPLE} or more people yet.</li>`;
}

// Group stats for a place: how many groups, average group size, and the
// average of the group averages (each visit's average, then the mean of those).
function groupSummary(placeId) {
  const vs = visits.filter((v) => v.place_id === placeId);
  if (!vs.length) return "";
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const size = mean(vs.map((v) => v.people));
  const score = mean(vs.map((v) => Number(v.overall)));
  return `<div class="groups">
    <span>${vs.length} ${vs.length === 1 ? "group" : "groups"}</span>
    <span>${Number.isInteger(size) ? size : size.toFixed(1)} people per group</span>
    <span>Group average <b>${score.toFixed(1)}</b></span>
  </div>`;
}

// ---------- rate with a meal code ----------
const lightStars = (id, n) =>
  document.querySelectorAll(`#${id} button`).forEach((b) => b.classList.toggle("on", Number(b.dataset.v) <= n));

function setStars(n) {
  stars = n;
  lightStars("stars", n);
}

function setFood(n) {
  food = n;
  lightStars("food-stars", n);
}

function setDrinks(n) {
  drinks = n;
  lightStars("drinks-stars", n);
}

$("code-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("rate-msg");
  msg.textContent = "";
  try {
    const res = await callApi({ action: "check_code", code: $("code").value });
    code = res.code;
    entry = res.place;
    $("entry").innerHTML = placeLabel(entry);
    $("entry-expires").textContent = `Code valid until ${timeStr(res.expires_at)}`;
    // Names come from the guest list the organizer picked; pre-select the one used last on this device.
    const last = localStorage.getItem("name");
    $("guest-picker").innerHTML = res.guests
      .map((g) => `<label class="chip"><input type="radio" name="guest" value="${esc(g)}" ${g === last ? "checked" : ""}>${esc(g)}</label>`)
      .join("");
    setStars(0);
    setFood(0);
    setDrinks(0);
    $("comment").value = "";
    $("code-form").hidden = true;
    $("rate-form").hidden = false;
  } catch (err) {
    msg.textContent = err.message;
  }
});

$("rate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = $("rate-msg");
  try {
    const name = document.querySelector("#guest-picker input:checked")?.value;
    if (!name) throw new Error("Tap your name.");
    if (!stars) throw new Error("Pick a star rating.");
    await callApi({ action: "rate", code, name, stars, food, drinks, comment: $("comment").value });
    localStorage.setItem("name", name);
    await refresh();
    msg.textContent = "Saved ✓";
  } catch (err) {
    msg.textContent = err.message;
  }
});

// ---------- events ----------
$("stars").addEventListener("click", (e) => e.target.dataset.v && setStars(Number(e.target.dataset.v)));
$("food-stars").addEventListener("click", (e) => {
  if (!e.target.dataset.v) return;
  const n = Number(e.target.dataset.v);
  setFood(n === food ? 0 : n); // tapping the current value clears it
});
$("drinks-stars").addEventListener("click", (e) => {
  if (!e.target.dataset.v) return;
  const n = Number(e.target.dataset.v);
  setDrinks(n === drinks ? 0 : n); // tapping the current value clears it
});

document.querySelectorAll("nav button").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav button, .tab").forEach((el) => el.classList.remove("active"));
    btn.classList.add("active");
    $(btn.dataset.tab).classList.add("active");
  })
);

refresh().catch((err) => alert("Could not load data: " + err.message));

// Opened from a QR code (?code=ABC123): go to Rate and open that code right away.
const linkCode = new URLSearchParams(location.search).get("code");
if (linkCode) {
  history.replaceState(null, "", location.pathname); // keep the code out of bookmarks and history
  document.querySelector('nav button[data-tab="rate"]').click();
  $("code").value = linkCode;
  $("code-form").requestSubmit();
}
