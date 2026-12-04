# SameCart

SameCart is a small assignment prototype for finding an exact product on another Indian marketplace. The interface accepts Amazon.in product links, reads the ASIN and any product-name slug present in the URL, and builds focused searches for the platforms required by the selected category.

## Current prototype behavior

- The URL parser validates Amazon.in links and extracts the 10-character ASIN from `/dp/`, `/gp/product/`, and `/gp/aw/d/` paths, plus a human-readable title slug when present.
- The site creates Google queries scoped to Flipkart and Croma for phones and TVs, or Flipkart and Myntra for shoes and apparel.
- Search cards for a real link are marked **Check listing**. The prototype does not fetch retailer data and never invents a real stock result.
- “Try a sample instead” shows a clearly labeled illustrative comparison to demonstrate the three result states. Those availability labels are mock data, not live inventory.

This distinction matters: a Google search is a discovery shortcut, not evidence of an exact match or stock. The app cannot derive an Amazon price from a URL or automatically read a title from an ASIN-only URL without a permitted Amazon data source. For ASIN-only links it falls back to searches for the ASIN and offers an optional title field. Production live results need authorized, structured data access for each platform.

Google's Custom Search JSON API is closed to new customers and scheduled to end on January 1, 2027. The free prototype therefore opens searches for the user instead of scraping Google results. Google policy prohibits automated scraping of Google Search results without permission.

## Run locally

Open `index.html` in a browser, or serve the folder with any static file server. No build step is required.

## Data-source plan for a live release

1. Resolve the Amazon ASIN to structured product data using Amazon’s Creators API when the deployed project has eligible Amazon Associates credentials. The API supports ASIN lookup. Keep its client credentials on the server.
2. Query Flipkart’s registered-affiliate product-search API for candidates.
3. Use a Myntra partner feed or a licensed data provider with explicit Myntra rights. Myntra’s published terms prohibit page scraping and automated access, so this project must not scrape Myntra pages.
4. Obtain a Croma catalog/availability feed, written permission, or a provider with explicit Croma data rights. Do not assume that the customer-facing search page is an approved API.
5. Normalize candidate records and apply the strict category matching rules before reading stock.

If any connector is unavailable, return **Not confirmed** and a store search link. Use **Not listed** only when a connector completed an authoritative, sufficiently complete catalog search. Ask for a PIN code if a store reports location-dependent availability.

## Environment and publication

The current static prototype uses no secrets and needs only static hosting. Live integrations require server-side functions, separate credentials for each provider, usage limits, a backend deployment, and review of each provider's current licence and terms. Never put API tokens in the browser bundle or commit them. See `outputs/` for the assignment documents.

## Project files

- `index.html`, `styles.css`, `app.js` — accessible responsive prototype.
- `lib/matcher.js` — strict, testable matching and status-evidence rules for normalized provider records.
- `outputs/` — detailed PDF and Word explanation for the assignment.
