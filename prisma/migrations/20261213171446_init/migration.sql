-- CreateTable
CREATE TABLE "MoodEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "morning" INTEGER,
    "evening" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DailyContent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "author" TEXT,
    "url" TEXT,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "RefreshRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "scope" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "failures" JSONB NOT NULL DEFAULT []
);

-- CreateTable
CREATE TABLE "SourceStatus" (
    "sourceId" TEXT NOT NULL PRIMARY KEY,
    "lastPublishedAt" DATETIME,
    "lastCheckedAt" DATETIME NOT NULL,
    "lastError" TEXT
);

-- CreateTable
CREATE TABLE "NewsItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceId" TEXT NOT NULL,
    "lane" TEXT NOT NULL,
    "access" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "sender" TEXT,
    "url" TEXT NOT NULL,
    "publishedAt" DATETIME NOT NULL,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Dossier" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "calendarEventId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsAt" DATETIME NOT NULL,
    "factsReadyAt" DATETIME
);

-- CreateTable
CREATE TABLE "Brief" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "inputHash" TEXT NOT NULL,
    "calendarEventId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "statements" JSONB NOT NULL,
    "aiCallId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Brief_aiCallId_fkey" FOREIGN KEY ("aiCallId") REFERENCES "AiCall" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Day" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "shippedNote" TEXT,
    "shutdownAt" DATETIME,
    "rolledForwardAt" DATETIME
);

-- CreateTable
CREATE TABLE "Priority" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "forDate" TEXT NOT NULL,
    "draftText" TEXT,
    "draftCitations" JSONB,
    "draftAiCallId" TEXT,
    "text" TEXT,
    "acceptedAt" DATETIME,
    CONSTRAINT "Priority_draftAiCallId_fkey" FOREIGN KEY ("draftAiCallId") REFERENCES "AiCall" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiCall" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "task" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "effort" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "inputHash" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT NOT NULL,
    "statementsReturned" INTEGER,
    "statementsKept" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "MoodEntry_date_key" ON "MoodEntry"("date");

-- CreateIndex
CREATE UNIQUE INDEX "DailyContent_date_kind_key" ON "DailyContent"("date", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "NewsItem_url_key" ON "NewsItem"("url");

-- CreateIndex
CREATE INDEX "NewsItem_lane_publishedAt_idx" ON "NewsItem"("lane", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Dossier_calendarEventId_date_key" ON "Dossier"("calendarEventId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Brief_inputHash_key" ON "Brief"("inputHash");

-- CreateIndex
CREATE UNIQUE INDEX "Brief_aiCallId_key" ON "Brief"("aiCallId");

-- CreateIndex
CREATE INDEX "Brief_calendarEventId_date_idx" ON "Brief"("calendarEventId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Day_date_key" ON "Day"("date");

-- CreateIndex
CREATE UNIQUE INDEX "Priority_forDate_key" ON "Priority"("forDate");

-- CreateIndex
CREATE UNIQUE INDEX "Priority_draftAiCallId_key" ON "Priority"("draftAiCallId");

-- CreateIndex
CREATE INDEX "AiCall_createdAt_idx" ON "AiCall"("createdAt");

-- CreateIndex
CREATE INDEX "AiCall_inputHash_idx" ON "AiCall"("inputHash");
