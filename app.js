const form = document.querySelector("#lookup-form");
const urlInput = document.querySelector("#amazon-url");
const categoryInput = document.querySelector("#category");
const clearButton = document.querySelector(".clear-input");
const error = document.querySelector("#form-error");
const resultsSection = document.querySelector("#results");
const icons = { Flipkart: ["f", "flip-logo"], Croma: ["c", "croma-logo"], Myntra: ["M", "myntra-logo"] };
let pasteTimer;

function validateAmazonUrl(raw) {
  let url;
  try { url = new URL(raw.trim()); } catch { throw new Error("Paste a full Amazon.in product link."); }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const hasAsin = /\/(?:dp|product|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}(?:[/?]|$)/i.test(url.pathname);
  if (!(host === "amazon.in" || host.endsWith(".amazon.in"))) throw new Error("Please use an Amazon.in product link.");
  if (!hasAsin) throw new Error("I couldn’t find an Amazon product ID in that link.");
}

function statusLabel(status) {
  return ({ in_stock: "In stock", out_of_stock: "Out of stock", not_confirmed: "Not confirmed" })[status] || "Not confirmed";
}

function extractAttributes(title, category) {
  const source = title.toLowerCase();
  const attrs = [];
  const storage = source.match(/(\d+(?:\.\d+)?)\s*(tb|gb)(?!\s*(?:ram|memory))/i);
  const ram = source.match(/(\d+)\s*gb\s*(?:ram|memory)/i);
  const screen = source.match(/(\d+(?:\.\d+)?)\s*(?:inches|inch|in\b|\")/i);
  const colors = ["black", "white", "red", "blue", "pink", "purple", "green", "silver", "grey", "gray", "gold", "yellow", "orange", "brown", "beige", "teal", "ultramarine"];
  const color = colors.find((item) => new RegExp(`\\b${item}\\b`, "i").test(source));
  if (category === "smartphones") {
    if (ram) attrs.push(`RAM ${ram[1]} GB`);
    if (storage) attrs.push(`Storage ${storage[1]} ${storage[2].toUpperCase()}`);
    if (color) attrs.push(`Colour ${color}`);
  } else if (category === "televisions" && screen) attrs.push(`${screen[1]} inch screen`);
  else if (color) attrs.push(`Colour ${color}`);
  return attrs;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

function renderReport(data) {
  const { product, results = [], location } = data;
  const category = product.category;
  document.querySelector("#product-summary").innerHTML = `
    <div class="product-thumb">${category === "sneakers" ? "👟" : category === "televisions" ? "▣" : category === "apparel" ? "♧" : "▯"}</div>
    <div class="product-meta"><small>PRODUCT FROM AMAZON.IN</small><strong>${escapeHtml(product.title)}</strong><div class="attribute-list">${extractAttributes(product.title, category).map((item) => `<span>${escapeHtml(item)}</span>`).join("")}</div></div>
    <span class="asin-pill">ASIN ${escapeHtml(product.asin)}</span>`;

  const grid = document.querySelector("#results-grid");
  grid.replaceChildren();
  for (const result of results) {
    const [letter, iconClass] = icons[result.store] || ["•", ""];
    const card = document.createElement("article");
    card.className = "result-card";
    const link = result.url ? `<a class="result-link" href="${escapeHtml(result.url)}" target="_blank" rel="noopener noreferrer"><span>Open exact listing</span><span>↗</span></a>` : "";
    card.innerHTML = `<div class="result-head"><span class="store-icon ${iconClass}">${letter}</span><span class="store-name">${escapeHtml(result.store)}</span><span class="status status-${result.status}">${statusLabel(result.status)}</span></div><p class="result-desc">${escapeHtml(result.detail || "Stock status was not confirmed.")}</p>${link}`;
    grid.append(card);
  }
  const where = location?.postalCode ? `IP-estimated area ${location.city ? `${location.city}, ` : ""}${location.postalCode}` : location?.city ? `IP-estimated area ${location.city}` : "India";
  document.querySelector("#results-note").textContent = `Availability checked for ${where}. IP location is approximate; verify on the retailer page before ordering.`;
  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showLoading() {
  document.querySelector("#results-grid").innerHTML = `<article class="result-card loading-card"><p>Reading the Amazon product…</p></article><article class="result-card loading-card"><p>Checking matching store listings…</p></article>`;
  document.querySelector("#product-summary").innerHTML = "";
  document.querySelector("#results-note").textContent = "Searching Indian retailer listings. This can take a few seconds.";
  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function runLookup() {
  error.textContent = "";
  try {
    validateAmazonUrl(urlInput.value);
    showLoading();
    form.classList.add("loading");
    const response = await fetch("/api/stock-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: urlInput.value.trim(), category: categoryInput.value }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "Stock lookup failed. Please try again.");
    renderReport(payload);
  } catch (err) {
    error.textContent = err.message;
    resultsSection.hidden = true;
    if (!urlInput.value.trim()) urlInput.focus();
  } finally {
    form.classList.remove("loading");
  }
}

form.addEventListener("submit", (event) => { event.preventDefault(); runLookup(); });
urlInput.addEventListener("input", () => {
  clearButton.hidden = !urlInput.value;
  error.textContent = "";
  window.clearTimeout(pasteTimer);
});
urlInput.addEventListener("paste", () => {
  window.clearTimeout(pasteTimer);
  pasteTimer = window.setTimeout(() => {
    if (/amazon\.in\//i.test(urlInput.value)) runLookup();
  }, 300);
});
clearButton.addEventListener("click", () => {
  urlInput.value = "";
  clearButton.hidden = true;
  resultsSection.hidden = true;
  urlInput.focus();
});
document.querySelector("#start-over").addEventListener("click", () => {
  resultsSection.hidden = true;
  urlInput.value = "";
  clearButton.hidden = true;
  error.textContent = "";
  document.querySelector("#top").scrollIntoView({ behavior: "smooth" });
});
