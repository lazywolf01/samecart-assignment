# SameCart

SameCart accepts an Amazon.in product link and checks the same product on Indian marketplaces. Results show stock status only; prices are deliberately omitted.

## Lookup flow

1. Pasting an Amazon link starts a Vercel serverless request.
2. The server validates the Amazon.in host and extracts the ASIN.
3. Firecrawl reads the Amazon product page and extracts its title and variant details.
4. Firecrawl Search finds candidate pages scoped to Flipkart and either Croma or Myntra, based on the selected category.
5. The server scrapes each candidate page, confirms brand/model and variant details, and reads structured availability where the retailer exposes it.
6. The result is **In stock**, **Out of stock**, or **Not confirmed**. A search miss or blocked page is never reported as out of stock.

The server reads Vercel's IP-derived country, city, and postal-code headers. It requests Indian content from Firecrawl and uses the estimated postal code for Croma's location prompt when available. IP geolocation is approximate; users on VPNs or mobile networks may be routed to a nearby/incorrect postal area. If a retailer does not expose a stock result for that area, SameCart says **Not confirmed**.

## Data access and limits

The API uses Firecrawl's keyless search and scrape endpoints for product discovery and extraction, subject to per-IP daily and per-minute limits. Flipkart and Myntra stock is read from structured product availability when the retailer page exposes it. Croma requires a PIN/location-aware stock call: Firecrawl locates the product page, then an optional QuickCommerceAPI item lookup checks that Croma item at the visitor's IP-derived coordinates. Without `QUICKCOMMERCE_API_KEY`, SameCart correctly shows Croma as **Not confirmed** when its page does not expose usable local stock. QuickCommerceAPI advertises 100 free signup credits, after which usage is paid. Provider keys are server-only and never sent to the browser.

Store pages can change structure, hide availability until a location is set, or block automated requests. Search results can also contain near matches. SameCart uses strict checks for known model names and variants (such as storage and colour) and does not label a candidate as exact when required details are missing. Retailer terms and Firecrawl's current usage terms should be reviewed before production-scale use.

## Deploy

This project deploys to Vercel. The `api/stock-check.js` serverless function calls Firecrawl from the server; the browser never receives provider credentials. Set `QUICKCOMMERCE_API_KEY` in Vercel Project Settings → Environment Variables to enable Croma's location-aware stock lookup, then redeploy. Firecrawl's keyless quota is useful for a small assignment demo but is not a production service guarantee; a Firecrawl account key can be added later for higher limits.

## Files

- `index.html`, `styles.css`, `app.js` — responsive UI and paste-triggered lookup.
- `api/stock-check.js` — Amazon link resolution, Firecrawl search/scrape, strict matching, and availability response.
- `lib/matcher.js` — earlier normalized matching helpers retained for reference.
- `outputs/` — assignment PDF and Word explanation.
