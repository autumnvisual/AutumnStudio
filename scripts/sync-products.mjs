// Sync products from Etsy and/or Gumroad into data/products.json
//
// Env (set whichever stores you use):
//   ETSY_API_KEY, ETSY_SHARED_SECRET, ETSY_SHOP   -> Etsy listings
//   GUMROAD_ACCESS_TOKEN                          -> Gumroad products
//
// Matching: a Gumroad product with the same title as an Etsy listing is merged into one card
// with two checkout options. To link them manually, add entries to data/links.json:
//   { "<etsy listing id>": "https://yourname.gumroad.com/l/xxxx" }
import { readFile, writeFile, mkdir } from "node:fs/promises";

const norm = (s = "") => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const decode = (s = "") =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const stripHtml = (s = "") => decode(s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, "")).trim();

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${url.split("?")[0]}: ${await res.text()}`);
  return res.json();
}

let shopInfo = null;
let reviews = [];

// ---------- Etsy ----------
async function fetchEtsy() {
  const { ETSY_API_KEY: KEY, ETSY_SHARED_SECRET: SECRET, ETSY_SHOP: SHOP } = process.env;
  if (!KEY || !SHOP) { console.log("Etsy: skipped (no ETSY_API_KEY)"); return []; }
  const API = "https://openapi.etsy.com/v3/application";
  const headers = { "x-api-key": SECRET ? `${KEY}:${SECRET}` : KEY };
  const get = (p) => getJson(API + p, headers);

  let id = SHOP;
  if (!/^\d+$/.test(SHOP)) {
    const r = await get(`/shops?shop_name=${encodeURIComponent(SHOP)}`);
    const shop = r.results?.find((s) => s.shop_name.toLowerCase() === SHOP.toLowerCase()) || r.results?.[0];
    if (!shop) throw new Error("Etsy shop not found: " + SHOP);
    id = shop.shop_id;
  }
  const sections = {};
  try {
    for (const s of (await get(`/shops/${id}/sections`)).results || []) sections[s.shop_section_id] = s.title;
  } catch (e) { console.warn("Etsy sections skipped:", e.message); }

  const listings = [];
  for (let offset = 0; ; offset += 100) {
    const r = await get(`/shops/${id}/listings/active?limit=100&offset=${offset}&includes=Images`);
    listings.push(...(r.results || []));
    if (!r.results?.length || listings.length >= r.count) break;
  }
  console.log(`Etsy: ${listings.length} listings`);

  // Real shop stats + reviews (social proof). Never invented — only what Etsy returns.
  try {
    const s = await get(`/shops/${id}`);
    shopInfo = {
      sales: s.transaction_sold_count || 0,
      rating: s.review_average || 0,
      reviews: s.review_count || 0,
      since: s.create_date ? new Date(s.create_date * 1000).getFullYear() : null,
    };
  } catch (e) { console.warn("Etsy shop stats skipped:", e.message); }
  try {
    const titles = Object.fromEntries(listings.map((l) => [l.listing_id, decode(l.title)]));
    const r = await get(`/shops/${id}/reviews?limit=100`);
    reviews = (r.results || [])
      .filter((v) => v.rating >= 4 && v.review && v.review.trim().length > 20)
      .map((v) => ({
        rating: v.rating,
        text: decode(v.review).trim(),
        date: v.create_timestamp || v.created_timestamp,
        listing_id: String(v.listing_id),
        product: titles[v.listing_id] || null,
      }))
      .slice(0, 24);
    console.log(`Etsy: ${reviews.length} reviews`);
  } catch (e) { console.warn("Etsy reviews skipped:", e.message); }

  return listings.map((l) => ({
    id: String(l.listing_id),
    title: decode(l.title),
    description: decode(l.description),
    price: l.price.amount / l.price.divisor,
    currency: l.price.currency_code,
    url: l.url,
    images: (l.images || []).sort((a, b) => a.rank - b.rank).map((i) => i.url_fullxfull || i.url_570xN),
    tags: l.tags || [],
    category: sections[l.shop_section_id] || "Other",
    favorites: l.num_favorers || 0,
    digital: ["download", "both"].includes(l.listing_type || l.type),
    created: l.original_creation_timestamp || l.created_timestamp || 0,
  }));
}

// ---------- Gumroad ----------
async function fetchGumroad() {
  const token = process.env.GUMROAD_ACCESS_TOKEN;
  if (!token) { console.log("Gumroad: skipped (no GUMROAD_ACCESS_TOKEN)"); return []; }
  const r = await getJson("https://api.gumroad.com/v2/products", { Authorization: `Bearer ${token}` });
  const list = (r.products || []).filter((p) => p.published !== false && !p.deleted);
  console.log(`Gumroad: ${list.length} products`);
  return list.map((p) => ({
    id: "g-" + p.id,
    title: p.name,
    description: stripHtml(p.description || ""),
    price: (p.price || 0) / 100,
    currency: (p.currency || "usd").toUpperCase(),
    gumroad: p.short_url,
    images: [p.preview_url || p.thumbnail_url].filter(Boolean),
    tags: p.tags || [],
    category: "Other",
    favorites: p.sales_count || 0,
    digital: true,
    created: 0,
  }));
}

// ---------- Merge ----------
const [etsy, gumroad] = await Promise.all([fetchEtsy(), fetchGumroad()]);
let links = {};
try { links = JSON.parse(await readFile("data/links.json", "utf8")); } catch {}

const byTitle = new Map(etsy.map((p) => [norm(p.title), p]));
const byGumUrl = new Map(gumroad.map((g) => [g.gumroad, g]));
const used = new Set();

for (const p of etsy) {
  if (links[p.id]) { p.gumroad = links[p.id]; used.add(links[p.id]); }
}
for (const g of gumroad) {
  if (used.has(g.gumroad)) continue;
  const match = byTitle.get(norm(g.title));
  if (match && !match.gumroad) { match.gumroad = g.gumroad; used.add(g.gumroad); }
}
const extra = gumroad.filter((g) => !used.has(g.gumroad));
const products = [...etsy, ...extra];
if (!products.length) { console.error("No products fetched — keeping existing data/products.json"); process.exit(1); }

await mkdir("data", { recursive: true });
await writeFile("data/products.json", JSON.stringify({ updated_at: new Date().toISOString(), shop: shopInfo, reviews, products }, null, 2));
console.log(`Saved ${products.length} products (${etsy.length} Etsy, ${extra.length} Gumroad-only, ${byGumUrl.size - extra.length} merged)`);
