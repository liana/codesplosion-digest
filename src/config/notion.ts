// Notion: read-only through the "Codesplosion" connection, scoped to the Codesplosion page (build plan, Notion structure).
export const NOTION = {
  api: "https://api.notion.com/v1",
  version: "2022-06-28", // Notion-Version header
  secretKey: "NOTION_TOKEN",
  root: "Codesplosion",
  stages: { Prospects: "PROSPECT", Contracts: "CONTRACT" }, // a company page's parent title gives its stage
  subjectPageDays: 60, // subject pages edited in the last 60 days feed the brief
} as const;

// Hand-edited "domain": "Company page title" exceptions. Lives in private/, never in the repo.
export const COMPANY_DOMAIN_OVERRIDES_FILE = "private/company-domains.json";

// Personal mail domains match no company.
export const PERSONAL_DOMAINS = [
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "fastmail.com",
] as const;
