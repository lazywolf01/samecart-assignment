const requiredFields = {
  smartphones: ["ramGb", "storageGb"],
  televisions: ["screenInches"],
  sneakers: ["color"],
  apparel: ["color"],
};

function normalizeText(value = "") {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function normalizeColor(value = "") {
  const color = normalizeText(value);
  const groups = [
    ["black", "onyx", "midnight", "jet black", "graphite", "charcoal"],
    ["white", "ivory", "cream", "pearl"],
    ["blue", "navy", "cobalt", "sky blue"],
    ["green", "olive", "mint", "sage"],
    ["red", "maroon", "burgundy", "wine"],
    ["grey", "gray", "silver", "titanium"],
    ["brown", "tan", "beige", "camel"],
    ["pink", "rose", "blush"],
  ];
  for (const group of groups) if (group.includes(color)) return group[0];
  return color;
}

function equalField(field, left, right) {
  if (left === undefined || left === null || right === undefined || right === null || left === "" || right === "") return false;
  if (field === "color") return normalizeColor(left) === normalizeColor(right);
  if (["ramGb", "storageGb", "screenInches"].includes(field)) return Number(left) === Number(right);
  return normalizeText(left) === normalizeText(right);
}

function compareCandidate(source, candidate, category) {
  const reasons = [];
  const brandMatches = normalizeText(source.brand) !== "" && normalizeText(source.brand) === normalizeText(candidate.brand);
  const modelMatches = normalizeText(source.model) !== "" && normalizeText(source.model) === normalizeText(candidate.model);
  if (!brandMatches) reasons.push("Brand does not match or is missing");
  if (!modelMatches) reasons.push("Model does not match or is missing");
  const required = requiredFields[category] || [];
  const featureMatches = Object.fromEntries(required.map((field) => [field, equalField(field, source[field], candidate[field])]));
  for (const [field, matched] of Object.entries(featureMatches)) if (!matched) reasons.push(`Required variant ${field} does not match or is missing`);

  const exactMatch = brandMatches && modelMatches && Object.values(featureMatches).every(Boolean);
  return {
    exactMatch,
    confidence: exactMatch ? 1 : Math.max(0, (Number(brandMatches) + Number(modelMatches) + Object.values(featureMatches).filter(Boolean).length) / (2 + required.length)),
    featureMatches,
    reasons,
    availability: exactMatch ? (candidate.inStock === true ? "in_stock" : candidate.inStock === false ? "out_of_stock" : "unknown") : "unknown",
  };
}

function summarizeStoreResult({ candidates = [], searchComplete = false, source, category }) {
  const matches = candidates.map((candidate) => ({ candidate, comparison: compareCandidate(source, candidate, category) }));
  const exact = matches.find(({ comparison }) => comparison.exactMatch);
  if (exact) return { status: exact.comparison.availability, candidate: exact.candidate, comparison: exact.comparison };
  if (searchComplete) return { status: "not_listed", candidate: null, comparison: null };
  return { status: "not_confirmed", candidate: null, comparison: null };
}

module.exports = { compareCandidate, normalizeColor, normalizeText, summarizeStoreResult, requiredFields };
