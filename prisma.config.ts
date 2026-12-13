import path from "node:path";
import { defineConfig } from "prisma/config";

// The database is one local file next to the schema, gitignored by *.db.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env["DATABASE_URL"] ?? `file:${path.join(process.cwd(), "prisma", "digest.db")}`,
  },
});
