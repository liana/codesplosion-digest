-- Review fix (Dec 13): each dossier records its brief outcome, the brief it shows, and the sources the brief read only the start of.
ALTER TABLE "Dossier" ADD COLUMN "briefState" TEXT;
ALTER TABLE "Dossier" ADD COLUMN "briefId" TEXT REFERENCES "Brief" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Dossier" ADD COLUMN "truncatedPages" JSONB;
