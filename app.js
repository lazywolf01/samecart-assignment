const platformMap = {
  smartphones: ["Flipkart", "Croma"],
  televisions: ["Flipkart", "Croma"],
  sneakers: ["Flipkart", "Myntra"],
  apparel: ["Flipkart", "Myntra"],
};

const sample = {
  title: "Samsung Galaxy S24 5G (Onyx Black, 256 GB)",
  category: "smartphones",
  asin: null,
  demo: true,
  results: {
    Flipkart: { status: "in", detail: "Same model and storage. Sample availability is in stock." },
    Croma: { status: "out", detail: "Same model and storage. Sample listing is currently unavailable." },
  },
};

const form = document.querySelector("#lookup-form");
const urlInput = document.querySelector("#amazon-url");
const categoryInput = document.querySelector("#category");
const clearButton = document.querySelector(".clear-input");
const error = document.querySelector("#form-error");
const resultsSection = document.querySelector("#results");
const icons = { Flipkart: ["f", "flip-logo"], Croma: ["c", "croma-logo"], Myntra: ["M", "myntra-logo"] };

function extractAmazonProduct(rawUrl, category) {
  let url;
  try { url = new URL(rawUrl.trim()); } catch { throw new Error("That link doesn’t look right. Paste a full Amazon product URL."); }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!(host === "amazon.in" || host.endsWith(".amazon.in"))) {
    throw new Error("Please use an Amazon.in product link so the store search is in the right region.");
  }
  const asinMatch = url.pathname.match(/\/(?:dp|product|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})(?:[/?]|$)/i);
  const asin = asinMatch?.[1]?.toUpperCase() || null;
  const segments = url.pathname.split("/").filter(Boolean);
  const dpIndex = segments.findIndex((part) => /^dp$/i.test(part));
  const productSegment = dpIndex > 0 ? segments[dpIndex - 1] : "";
  let title = "";
  try {
    title = productSegment
      ? decodeURIComponent(productSegment).replace(/[-_]+/g, " ").replace(/\b(B0[A-Z0-9]{8})\b/gi, "").replace(/\s+/g, " ").trim()
      : "";
  } catch { title = ""; }
  if (!title && !asin) throw new Error("I couldn’t find a product ID in that URL. Try a standard Amazon product page link.");
  const override = document.querySelector("#title-override").value.trim();
  const readableTitle = override || title || (asin ? `Amazon product ASIN ${asin}` : "");
  return { title: readableTitle, category, asin, demo: false, asinOnly: !override && !title, attributes: extractAttributes(readableTitle, category) };
}

function marketplaceUrl(store, title, category, asinOnly = false, asin = "") {
  const query = asinOnly ? asin : title;
  const q = encodeURIComponent(`site:${store.toLowerCase()}.com "${query}"`);
  return `https://www.google.com/search?q=${q}`;
}

function statusLabel(status) {
  return ({ in: "In stock · sample", out: "Out of stock · sample", none: "Not listed · sample", verify: "Needs checking" })[status];
}

function extractAttributes(title, category) {
  const source = title.toLowerCase();
  const attributes = [];
  const ram = source.match(/(\d+)\s*gb\s*(?:ram|memory)/i);
  const storage = source.match(/(\d+(?:\.\d+)?)\s*(tb|gb)(?!\s*(?:ram|memory))/i);
  const screen = source.match(/(\d+(?:\.\d+)?)\s*(?:inches|inch|in\b|\")/i);
  const colors = ["black", "onyx", "red", "blue", "pink", "purple", "green", "white", "silver", "grey", "gray", "gold", "yellow", "orange", "brown", "beige"];
  const color = colors.find((item) => new RegExp(`\\b${item}\\b`, "i").test(source));
  if (category === "smartphones") {
    if (ram) attributes.push(`RAM ${ram[1]} GB`);
    if (storage) attributes.push(`Storage ${storage[1]} ${storage[2].toUpperCase()}`);
    if (color) attributes.push(`Colour ${color}`);
  } else if (category === "televisions") {
    if (screen) attributes.push(`${screen[1]} inch screen`);
  } else if (color) attributes.push(`Colour ${color}`);
  return attributes;
}

function renderReport(product) {
  const stores = platformMap[product.category];
  document.querySelector("#product-summary").innerHTML = `
    <div class="product-thumb">${product.category === "sneakers" ? "👟" : product.category === "televisions" ? "▣" : product.category === "apparel" ? "♧" : "▯"}</div>
    <div class="product-meta"><small>${product.demo ? "SAMPLE PRODUCT" : product.asinOnly ? "ASIN FOUND · TITLE NOT IN URL" : "PRODUCT DETAILS FROM LINK TEXT"}</small><strong>${escapeHtml(product.title)}</strong><div class="attribute-list">${(product.attributes || []).map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></div>
    <span class="asin-pill">${product.asin ? `ASIN ${escapeHtml(product.asin)}` : "Sample"}</span>`;

  const grid = document.querySelector("#results-grid");
  grid.replaceChildren();
  for (const store of stores) {
    const result = product.results?.[store] || { status: "verify", detail: "Open the store search and confirm the exact model and required variant before relying on the result." };
    const [letter, iconClass] = icons[store];
    const card = document.createElement("article");
    card.className = "result-card";
    const link = result.status === "none" ? "" : `<a class="result-link" href="${marketplaceUrl(store, product.title, product.category, product.asinOnly, product.asin)}" target="_blank" rel="noopener noreferrer"><span>Search Google for ${store}</span><span>↗</span></a>`;
    card.innerHTML = `<div class="result-head"><span class="store-icon ${iconClass}">${letter}</span><span class="store-name">${store}</span><span class="status status-${result.status}">${statusLabel(result.status)}</span></div><p class="result-desc">${escapeHtml(result.detail)}</p>${link}`;
    grid.append(card);
  }
  document.querySelector("#results-note").textContent = product.demo
    ? "Sample mode: these availability labels are illustrative and are not live stock checks. Use the store links to verify a real listing."
    : product.asinOnly
      ? "This Amazon URL contains an ASIN but no product name. Searches use the ASIN only and may not find listings on other stores. Add the product name above for more useful results. This free mode does not read Amazon price or verify store inventory."
      : "Free lookup mode: searches open Google results for the product-name text visible in the Amazon URL. It does not scrape Google or retailer pages, read Amazon price, or verify inventory. Open each result and confirm the exact model, variant and stock on the store.";
  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  error.textContent = "";
  try {
    const product = extractAmazonProduct(urlInput.value, categoryInput.value);
    renderReport(product);
  } catch (err) {
    error.textContent = err.message;
    urlInput.focus();
  }
});

urlInput.addEventListener("input", () => { clearButton.hidden = !urlInput.value; error.textContent = ""; });
clearButton.addEventListener("click", () => { urlInput.value = ""; clearButton.hidden = true; urlInput.focus(); });
document.querySelector("#sample-link").addEventListener("click", () => {
  urlInput.value = "";
  categoryInput.value = "smartphones";
  clearButton.hidden = false;
  document.querySelector("#title-override").value = "";
  renderReport(sample);
});
document.querySelector("#start-over").addEventListener("click", () => {
  resultsSection.hidden = true;
  urlInput.value = "";
  document.querySelector("#title-override").value = "";
  clearButton.hidden = true;
  error.textContent = "";
  document.querySelector("#top").scrollIntoView({ behavior: "smooth" });
});
