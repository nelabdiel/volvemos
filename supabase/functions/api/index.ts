// Supabase Edge Function: the only way to write to the database.
// Runs on Supabase's servers (Deno), not on GitHub Pages.
// Deploy: bunx supabase functions deploy api --no-verify-jwt
// Secrets: ADMIN_PASSWORD_HASH, ADMIN_PEPPER (from scripts/hash_password.py).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "npm:@supabase/supabase-js@2";

const CODE_MINUTES = 60;
const CODE_LENGTH = 6;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

class UserError extends Error {}

// ---------- admin password (same algorithm as scripts/hash_password.py) ----------
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

async function checkAdmin(password: unknown) {
  const [alg, iterations, salt, expected] = (Deno.env.get("ADMIN_PASSWORD_HASH") ?? "").split(":");
  const pepper = Deno.env.get("ADMIN_PEPPER") ?? "";
  if (alg !== "pbkdf2-sha256" || !pepper) throw new Error("Admin secrets are not set");

  const actual = await pbkdf2(String(password ?? "") + pepper, fromB64(salt), Number(iterations));
  const want = fromB64(expected);
  // Constant-time comparison
  let diff = actual.length ^ want.length;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ (want[i] ?? 0);
  if (diff !== 0) throw new UserError("Wrong password");
}

// ---------- meal codes ----------
function newCode() {
  const out: string[] = [];
  while (out.length < CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2))) {
      // Skip bytes that would bias the modulo.
      if (b < 256 - (256 % ALPHABET.length) && out.length < CODE_LENGTH) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join("");
}

async function findCode(raw: unknown) {
  const code = String(raw ?? "").toUpperCase().replace(/\s/g, "");
  const { data, error } = await db
    .from("visits")
    .select("code, expires_at, place:places(*), visit_guests(friend)")
    .eq("code", code)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new UserError("That code is wrong or has expired");
  const visit = data as unknown as { code: string; expires_at: string; place: { id: string }; visit_guests: { friend: string }[] };
  return {
    code: visit.code,
    expires_at: visit.expires_at,
    place: visit.place,
    guests: visit.visit_guests.map((g) => g.friend).sort(),
  };
}

// Delete visits whose code expired without a single review (their guest lists
// go with them). Visits with reviews, including the imported ones, are kept.
async function deleteEmptyVisits() {
  const { data, error } = await db
    .from("visits")
    .select("code, reviews(visit_code)")
    .lt("expires_at", new Date().toISOString());
  if (error) throw error;
  const empty = (data as { code: string; reviews: unknown[] }[]).filter((v) => v.reviews.length === 0).map((v) => v.code);
  if (empty.length) {
    const res = await db.from("visits").delete().in("code", empty);
    if (res.error) throw res.error;
  }
}

// ---------- friends ----------
// Turn typed names into friend names, matching existing friends loosely
// ("nelson " → "Nelson") and creating the ones that are new.
async function toFriends(raw: unknown[]) {
  const { data, error } = await db.from("friends").select("name");
  if (error) throw error;
  const byLower = new Map(data.map((f) => [f.name.toLowerCase(), f.name as string]));
  const names = new Set<string>();
  const create: { name: string }[] = [];
  for (const r of raw) {
    const name = String(r ?? "").trim().replace(/\s+/g, " ");
    if (!name) continue;
    const existing = byLower.get(name.toLowerCase());
    if (existing) {
      names.add(existing);
    } else {
      byLower.set(name.toLowerCase(), name);
      create.push({ name });
      names.add(name);
    }
  }
  if (create.length) {
    const res = await db.from("friends").insert(create);
    if (res.error) throw res.error;
  }
  return [...names];
}

// ---------- actions ----------
async function handle(body: Record<string, unknown>) {
  switch (body.action) {
    case "login": {
      await checkAdmin(body.password);
      return { ok: true };
    }

    // Admin: everything, including names (the public key can't read friends or reviews).
    case "admin_data": {
      await checkAdmin(body.password);
      await deleteEmptyVisits(); // tidy up unused codes whenever the admin page loads
      const [f, p, r, v, g] = await Promise.all([
        db.from("friends").select("name").order("name"),
        db.from("places").select("*"),
        db.from("reviews").select("*"),
        db.from("visits").select("code, place_id, created_at, expires_at"),
        db.from("visit_guests").select("*"),
      ]);
      for (const res of [f, p, r, v, g]) if (res.error) throw res.error;
      return { friends: f.data!.map((x) => x.name), places: p.data, reviews: r.data, visits: v.data, guests: g.data };
    }

    // Admin: create a new place (or pick an existing one), say who's at the table,
    // and get a 60-minute code for that visit.
    case "create_code": {
      await checkAdmin(body.password);
      const guests = await toFriends(Array.isArray(body.guests) ? body.guests : []);
      if (!guests.length) throw new UserError("Pick who's at the table");
      let placeId = body.place_id as string | undefined;
      if (!placeId) {
        const name = String(body.name ?? "").trim();
        if (!name) throw new UserError("Give the place a name");
        const price = String(body.price ?? "");
        if (!["", "$", "$$", "$$$", "$$$$"].includes(price)) throw new UserError("Price must be $ to $$$$");
        const city = String(body.city ?? "").trim();
        const state = String(body.state ?? "").trim();
        if (!city || !state) throw new UserError("Pick or add a city and state");
        const { data, error } = await db
          .from("places")
          .insert({ name, area: String(body.area ?? "").trim(), kind: String(body.kind ?? "").trim(), price, city, state })
          .select("id")
          .single();
        if (error) throw error;
        placeId = data.id;
      }
      const code = newCode();
      const expires_at = new Date(Date.now() + CODE_MINUTES * 60_000).toISOString();
      const v = await db.from("visits").insert({ code, place_id: placeId, expires_at });
      if (v.error) throw v.error;
      const g = await db.from("visit_guests").insert(guests.map((friend) => ({ visit_code: code, friend })));
      if (g.error) throw g.error;
      return { code, expires_at, guests };
    }

    // Admin: add someone to a visit whose code is still valid (e.g. they arrived late).
    case "add_guest": {
      await checkAdmin(body.password);
      const visit = await findCode(body.code);
      const [friend] = await toFriends([body.name]);
      if (!friend) throw new UserError("Enter a name");
      const { error } = await db.from("visit_guests").upsert({ visit_code: visit.code, friend }, { ignoreDuplicates: true });
      if (error) throw error;
      return { ok: true };
    }

    // Friend: see which place a code unlocks, and who was at the table.
    case "check_code": {
      return await findCode(body.code);
    }

    // Friend: score the place the code unlocks.
    case "rate": {
      const { code, place, guests } = await findCode(body.code);
      const name = String(body.name ?? "");
      const stars = Number(body.stars);
      if (!guests.includes(name)) throw new UserError("Pick your name from the list");
      if (!(Number.isInteger(stars) && stars >= 1 && stars <= 5)) throw new UserError("Stars must be 1 to 5");
      // Food and drinks scores are optional: null/0 means none.
      const optionalScore = (value: unknown, label: string) => {
        if (!value) return null;
        const n = Number(value);
        if (!(Number.isInteger(n) && n >= 1 && n <= 5)) throw new UserError(`${label} score must be 1 to 5`);
        return n;
      };
      const food = optionalScore(body.food, "Food");
      const drinks = optionalScore(body.drinks, "Drinks");

      const r = await db.from("reviews").upsert(
        // One review per friend per visit: re-rating with the same code replaces it.
        { visit_code: code, place_id: place.id, friend: name, stars, food, drinks, comment: String(body.comment ?? "").trim(), created_at: new Date().toISOString() },
        { onConflict: "visit_code,friend" }
      );
      if (r.error) throw r.error;
      return { ok: true };
    }

    default:
      throw new UserError("Unknown action");
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    return reply(await handle(await req.json()));
  } catch (err) {
    if (err instanceof UserError) return reply({ error: err.message }, 400);
    console.error(err);
    return reply({ error: "Server error" }, 500);
  }
});
