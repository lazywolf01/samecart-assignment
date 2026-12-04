const STORES = {
  smartphones: ["Flipkart", "Croma"],
  televisions: ["Flipkart", "Croma"],
  sneakers: ["Flipkart", "Myntra"],
  apparel: ["Flipkart", "Myntra"],
};

const FIRECRAWL = "https://api.firecrawl.dev/v2";
function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

function normalize(value = "") { return String(value).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " "); }

function asinFromUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("Paste a full Amazon.in product link."); }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== "amazon.in" && !host.endsWith(".amazon.in")) throw new Error("Please paste an Amazon.in product link.");
  const match = url.pathname.match(/\/(?:dp|product|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i);
  if (!match) throw new Error("I couldn’t find an Amazon product ID in that link.");
  return { asin: match[1].toUpperCase(), url: `https://www.amazon.in/dp/${match[1].toUpperCase()}` };
}

async function firecrawl(path, body) {
  const response = await fetch(`${FIRECRAWL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const error = new Error(payload.error || `Product lookup service returned ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return payload.data || {};
}

function getTitle(markdown = "", metadata = {}) {
  const heading = markdown.match(/^#\s+([^\n]+)/m)?.[1]?.trim();
  return heading || metadata.ogTitle || metadata.title || "";
}

function importantVariantTokens(title) {
  const s = normalize(title);
  const tokens = [];
  const storage = s.match(/\b(\d+(?:\.\d+)?)\s*(tb|gb)\b/);
  if (storage) tokens.push(`${storage[1]} ${storage[2]}`);
  const colors = ["black", "white", "red", "blue", "pink", "purple", "green", "silver", "grey", "gray", "gold", "yellow", "orange", "brown", "teal", "ultramarine"];
  const color = colors.find((item) => s.includes(item));
  if (color) tokens.push(color === "grey" ? "gray" : color);
  const screen = s.match(/\b(\d+(?:\.\d+)?)\s*(?:inch|inches|in)\b/);
  if (screen) tokens.push(`${screen[1]} inch`);
  return tokens;
}

function searchTitle(title) {
  const model = title.match(/\b(iphone\s*\d+[a-z]?(?:\s+pro)?(?:\s+max)?|galaxy\s+[a-z]?\d+[a-z]?(?:\s+ultra)?|playstation\s*\d|xbox\s+series\s+[xs])\b/i)?.[1];
  const brand = title.trim().split(/\s+/)[0];
  const variants = importantVariantTokens(title).map((token) => token.replace(/\bgb\b/i, "GB").replace(/\binch\b/i, "inch"));
  return [brand, model, ...variants].filter(Boolean).join(" ") || title.slice(0, 100);
}

function candidateMatches(sourceTitle, candidateTitle) {
  const source = normalize(sourceTitle);
  const candidate = normalize(candidateTitle);
  if (!source || !candidate) return false;
  const model = source.match(/\b(iphone\s*\d+[a-z]?(?:\s+pro)?(?:\s+max)?|galaxy\s+[a-z]?\d+[a-z]?(?:\s+ultra)?|playstation\s*\d|xbox\s+series\s+[xs])\b/i)?.[1];
  if (model && !candidate.includes(normalize(model))) return false;
  const brand = source.split(" ")[0];
  if (brand.length > 2 && !candidate.includes(brand)) return false;
  const variants = importantVariantTokens(sourceTitle);
  if (!variants.every((token) => candidate.includes(normalize(token)) || (token.endsWith("gb") && candidate.includes(token.replace(" ", ""))))) return false;
  if (model) return true;
  const ignored = new Set([brand, "the", "for", "with", "and", "new", "online", "phone", "mobile", "buy", "from", "your", "black", "white", "red", "blue", "pink", "green", "silver", "grey", "gray", "gold", "gb", "tb", "inch", "inches"]);
  const core = source.split(" ").filter((word) => word.length > 2 && !ignored.has(word) && !/^\d+$/.test(word));
  if (!core.length) return false;
  const overlap = core.filter((word) => candidate.includes(word)).length;
  return overlap >= Math.min(2, core.length) && overlap / core.length >= 0.6;
}

function stockFromText(text = "") {
  const s = normalize(text);
  if (/\b(out of stock|currently unavailable|sold out|not available for delivery|unavailable at this pincode|discontinued)\b/.test(s)) return "out_of_stock";
  if (/\b(in stock|available for delivery|will be delivered|delivery by)\b/.test(s)) return "in_stock";
  return "not_confirmed";
}

function locationFromRequest(req) {
  const headers = req.headers || {};
  const country = String(headers["x-vercel-ip-country"] || "IN").toUpperCase();
  const postalCode = headers["x-vercel-ip-postal-code"] || "";
  const city = headers["x-vercel-ip-city"] || "";
  const rawLatitude = headers["x-vercel-ip-latitude"];
  const rawLongitude = headers["x-vercel-ip-longitude"];
  const latitude = rawLatitude ? Number(rawLatitude) : null;
  const longitude = rawLongitude ? Number(rawLongitude) : null;
  return {
    country,
    postalCode: /^\d{6}$/.test(postalCode) ? postalCode : "",
    city,
    latitude: latitude !== null && Number.isFinite(latitude) ? latitude : null,
    longitude: longitude !== null && Number.isFinite(longitude) ? longitude : null,
  };
}

async function cromaStockByLocation(productUrl, sourceTitle, location) {
  const apiKey = process.env.QUICKCOMMERCE_API_KEY;
  if (!apiKey || location.latitude === null || location.longitude === null) return null;
  const itemId = productUrl.match(/\/p\/(\d+)(?:[/?]|$)/i)?.[1];
  if (!itemId) return null;
  const query = new URLSearchParams({
    item_id: itemId,
    platform: "Croma",
    lat: String(location.latitude),
    lon: String(location.longitude),
  });
  if (location.postalCode) query.set("pincode", location.postalCode);
  const response = await fetch(`https://api.quickcommerceapi.com/v1/item?${query}`, {
    headers: { "X-API-Key": apiKey },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return null;
  const payload = await response.json().catch(() => ({}));
  const item = (payload.data?.items || []).find((entry) => candidateMatches(sourceTitle, `${entry.name || ""} ${entry.brand || ""} ${entry.quantity || ""}`));
  if (!item || typeof item.available !== "boolean") return null;
  return { status: item.available ? "in_stock" : "out_of_stock", title: item.name || "", url: item.deeplink || productUrl };
}

async function scrapeStock(url, store, location) {
  const postalCode = location.postalCode;
  const actions = store === "Croma" && postalCode ? [
    { type: "click", selector: "button.add-pincode-link" },
    { type: "wait", milliseconds: 300 },
    { type: "click", selector: "input.pinElem" },
    { type: "press", key: "Control+A" },
    { type: "write", text: postalCode },
    { type: "click", selector: "#apply-pincode-btn" },
    { type: "wait", milliseconds: 900 },
  ] : undefined;
  const page = await firecrawl("/scrape", {
    url,
    formats: ["product", "markdown"],
    location: { country: "IN", languages: ["en-IN", "en"] },
    ...(actions ? { actions } : {}),
  });
  const product = page.product || {};
  const markdown = page.markdown || "";
  const title = product.title || getTitle(markdown, page.metadata || {});
  const variants = product.variants || [];
  const availability = variants.map((v) => v.availability?.inStock).find((v) => typeof v === "boolean");
  const textStock = stockFromText(`${title}\n${markdown}`);
  const status = typeof availability === "boolean" ? (availability ? "in_stock" : "out_of_stock") : textStock;
  const pagePin = markdown.match(/delivery options for\s+(\d{6})/i)?.[1] || "";
  const locationMatches = store === "Croma" ? Boolean(postalCode && pagePin === postalCode) : !postalCode || !pagePin || pagePin === postalCode;
  let resolved = {
    title,
    status: locationMatches ? status : "not_confirmed",
    url: product.url || page.metadata?.sourceURL || url,
    locationMatches,
  };
  if (store === "Croma" && resolved.status === "not_confirmed") {
    const itemStatus = await cromaStockByLocation(url, title, location).catch(() => null);
    if (itemStatus && candidateMatches(title, itemStatus.title)) resolved = { ...resolved, ...itemStatus, locationMatches: true };
  }
  return resolved;
}

async function searchCandidates(title, store) {
  const domains = { Flipkart: "flipkart.com", Croma: "croma.com", Myntra: "myntra.com" };
  const data = await firecrawl("/search", {
    query: `site:${domains[store]} ${searchTitle(title)}`,
    limit: 5,
    sources: [{ type: "web" }],
  });
  const results = data.web || [];
  return results
    .filter((item) => item.url && new URL(item.url).hostname.toLowerCase().endsWith(domains[store]))
    .map((item) => ({ ...item, displayTitle: item.title || "", matchText: `${item.title || ""} ${item.description || ""}` }))
    .filter((item) => candidateMatches(title, item.matchText))
    .slice(0, 2);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "Use POST for product lookups." });
  try {
    const { url, category } = req.body || {};
    if (!STORES[category]) return send(res, 400, { error: "Choose a supported product category." });
    const source = asinFromUrl(url || "");
    const location = locationFromRequest(req);
    if (location.country !== "IN") return send(res, 400, { error: "This lookup currently supports India only." });

    const sourcePage = await firecrawl("/scrape", {
      url: source.url,
      formats: ["product", "markdown"],
      location: { country: "IN", languages: ["en-IN", "en"] },
    });
    const sourceProduct = sourcePage.product || {};
    const title = sourceProduct.title || getTitle(sourcePage.markdown || "", sourcePage.metadata || {});
    if (!title) return send(res, 502, { error: "Amazon loaded, but its product name could not be extracted. Try again shortly." });

    const results = await Promise.all(STORES[category].map(async (store) => {
      try {
        const candidates = await searchCandidates(title, store);
        if (!candidates.length) return { store, status: "not_confirmed", detail: "No exact listing was confirmed." };
        for (const candidate of candidates) {
          const page = await scrapeStock(candidate.url, store, location);
          if (page.title && candidateMatches(title, page.title)) {
            return {
              store,
              status: page.status,
              detail: page.status === "in_stock" ? "Exact model and variant found; retailer page reports availability." : page.status === "out_of_stock" ? "Exact model and variant found; retailer page reports unavailable." : "Exact listing found, but stock could not be confirmed for this location.",
              url: page.url,
            };
          }
        }
        return { store, status: "not_confirmed", detail: "Search results did not confirm an exact model and variant." };
      } catch (err) {
        return { store, status: "not_confirmed", detail: "The retailer did not provide a verifiable stock result." };
      }
    }));

    return send(res, 200, {
      product: { title, asin: source.asin, category },
      location: { city: location.city || null, postalCode: location.postalCode || null, approximate: true },
      results,
      provider: "Firecrawl",
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    const status = err.status === 429 ? 429 : err.status === 402 ? 503 : 400;
    return send(res, status, { error: err.message || "Stock lookup could not be completed." });
  }
};
