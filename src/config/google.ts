// Google: two accounts on one OAuth client (build plan, Accounts and secrets). The app reads the refresh tokens
// that `npm run check:google` saves to private/secrets.env and serves no sign-in route of its own (decided Dec 13).
const SCOPE = "https://www.googleapis.com/auth/";

export const GOOGLE_ACCOUNTS = {
  work: {
    secretKey: "GOOGLE_REFRESH_TOKEN_WORK",
    label: "work account (info@codesplosion.com): Calendar and Tasks",
    scopes: [`${SCOPE}calendar.readonly`, `${SCOPE}tasks`],
    loginHint: "info@codesplosion.com",
  },
  mail: {
    secretKey: "GOOGLE_REFRESH_TOKEN_MAIL",
    label: "personal Gmail account: Gmail read",
    scopes: [`${SCOPE}gmail.readonly`],
    loginHint: undefined,
  },
} as const;
export type GoogleAccount = keyof typeof GOOGLE_ACCOUNTS;

export const GOOGLE_CLIENT_KEYS = { id: "GOOGLE_CLIENT_ID", secret: "GOOGLE_CLIENT_SECRET" } as const;

// Shown in place of a section when a token is missing or Google revoked it.
export const GOOGLE_SIGN_IN_COMMAND = "npm run check:google -- --sign-in";

export const GOOGLE_API = {
  token: "https://oauth2.googleapis.com/token",
  calendar: "https://www.googleapis.com/calendar/v3",
  tasks: "https://tasks.googleapis.com/tasks/v1",
  gmail: "https://gmail.googleapis.com/gmail/v1/users/me",
} as const;

// Gmail web links. authuser is the mail account's own address (read from /profile), so a link opens in the personal
// account even when the work account is signed in first.
export const GMAIL_WEB = "https://mail.google.com/mail/";

// Real tasks live in the work account's month lists, titled like "January 2027" (decided Dec 28); every other list is left alone.
// Live smoke tests set DIGEST_TASK_LIST=test and use the test list, found by title, so real tasks never move during testing.
export const TASK_LISTS = {
  months: ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"],
  test: { title: "Codesplosion Digest test" },
  envVar: "DIGEST_TASK_LIST",
} as const;

// The only Gmail labels the app reads. Gmail does not count mail in a sub-label as being in its parent,
// so OOP is listed on its own. Client mail also includes every sub-label under CLIENT_LABEL.
export const GMAIL_LABELS = {
  client: "0.Codesplosion",
  aiNews: "Newsletters/AI News",
  healthcareNews: "Newsletters/Healthcare News",
  healthcareOop: "Newsletters/Healthcare News/OOP",
} as const;
