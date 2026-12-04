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
    headers: {
      "Content-Type": "application/json",
      ...(process.env.FIRECRAWL_API_KEY ? { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const error = new Error(payload.error || `Product lookup service returned ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  return payload.data ?? payload;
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

async function stopFirecrawlInteraction(scrapeId) {
  await fetch(`${FIRECRAWL}/scrape/${encodeURIComponent(scrapeId)}/interact`, {
    method: "DELETE",
    headers: process.env.FIRECRAWL_API_KEY ? { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` } : {},
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

async function checkCromaAtPin(scrapeId, postalCode) {
  if (!scrapeId || !postalCode) return { status: "not_confirmed", pagePin: "" };
  const code = `
    let pin = page.locator('input.pinElem:visible').first();
    if (await pin.count() === 0) {
      await page.locator('button.add-pincode-link:visible').first().click();
      pin = page.locator('input.pinElem:visible').first();
      await pin.waitFor({ state: 'visible', timeout: 8000 });
    }
    await pin.fill('${postalCode}');
    await page.locator('#apply-pincode-btn:visible').click();
    await page.waitForTimeout(1800);
    const body = await page.locator('body').innerText();
    const match = body.match(/Delivery options for\\s+(\\d{6})([\\s\\S]{0,300})/i);
    JSON.stringify({ pagePin: match?.[1] || '', delivery: match?.[2] || '' });
  `;
  try {
    const response = await firecrawl(`/scrape/${encodeURIComponent(scrapeId)}/interact`, { code, language: "node", timeout: 45 });
    const value = response.result || response.output || "";
    const match = value.match(/\{[\s\S]*\}/);
    if (!match) return { status: "not_confirmed", pagePin: "" };
    const data = JSON.parse(match[0]);
    if (data.pagePin !== postalCode) return { status: "not_confirmed", pagePin: data.pagePin || "" };
    const delivery = normalize(data.delivery || "");
    if (/\b(out of stock|currently unavailable|not available|unavailable|no delivery)\b/.test(delivery)) return { status: "out_of_stock", pagePin: data.pagePin };
    if (/\b(will be delivered|available for delivery|delivery by)\b/.test(delivery)) return { status: "in_stock", pagePin: data.pagePin };
    return { status: "not_confirmed", pagePin: data.pagePin };
  } finally {
    await stopFirecrawlInteraction(scrapeId);
  }
}

async function scrapeStock(url, store, location) {
  const postalCode = location.postalCode;
  const page = await firecrawl("/scrape", {
    url,
    formats: ["product", "markdown"],
    location: { country: "IN", languages: ["en-IN", "en"] },
    maxAge: 0,
  });
  const product = page.product || {};
  const markdown = page.markdown || "";
  const title = product.title || getTitle(markdown, page.metadata || {});
  const variants = product.variants || [];
  const availability = variants.map((v) => v.availability?.inStock).find((v) => typeof v === "boolean");
  const textStock = stockFromText(`${title}\n${markdown}`);
  const status = typeof availability === "boolean" ? (availability ? "in_stock" : "out_of_stock") : textStock;
  const pagePin = markdown.match(/delivery options for\s+(\d{6})/i)?.[1] || "";
  const locationMatches = store === "Croma" ? false : !postalCode || !pagePin || pagePin === postalCode;
  let resolved = {
    title,
    status: locationMatches ? status : "not_confirmed",
    url: product.url || page.metadata?.sourceURL || url,
    locationMatches,
  };
  if (store === "Croma") {
    const localStock = await checkCromaAtPin(page.metadata?.scrapeId, postalCode);
    resolved = { ...resolved, status: localStock.status, locationMatches: localStock.pagePin === postalCode };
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
