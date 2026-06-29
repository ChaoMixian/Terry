CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE "SourceItemType" AS ENUM ('text', 'link', 'image', 'file', 'mixed');
CREATE TYPE "ProcessingStatus" AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE "JobType" AS ENUM ('ingest', 'summarize', 'embed', 'fetch');
CREATE TYPE "JobStatus" AS ENUM ('pending', 'running', 'completed', 'failed');

CREATE TABLE "SourceItem" (
  "id" TEXT PRIMARY KEY,
  "sourceMessageId" TEXT UNIQUE,
  "sourceChatId" TEXT,
  "type" "SourceItemType" NOT NULL,
  "rawText" TEXT,
  "normalizedText" TEXT,
  "contentHash" TEXT,
  "url" TEXT,
  "processingStatus" "ProcessingStatus" NOT NULL DEFAULT 'pending',
  "errorMessage" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB
);
CREATE INDEX "SourceItem_receivedAt_idx" ON "SourceItem"("receivedAt");
CREATE INDEX "SourceItem_processingStatus_idx" ON "SourceItem"("processingStatus");
CREATE INDEX "SourceItem_type_idx" ON "SourceItem"("type");

CREATE TABLE "Asset" (
  "id" TEXT PRIMARY KEY,
  "sourceItemId" TEXT NOT NULL REFERENCES "SourceItem"("id") ON DELETE CASCADE,
  "fileName" TEXT NOT NULL,
  "storagePath" TEXT NOT NULL,
  "publicUrl" TEXT,
  "mimeType" TEXT,
  "sizeBytes" INTEGER,
  "sha256" TEXT,
  "previewText" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Asset_sourceItemId_idx" ON "Asset"("sourceItemId");
CREATE INDEX "Asset_sha256_idx" ON "Asset"("sha256");

CREATE TABLE "KnowledgeNote" (
  "id" TEXT PRIMARY KEY,
  "sourceItemId" TEXT NOT NULL UNIQUE REFERENCES "SourceItem"("id") ON DELETE CASCADE,
  "title" TEXT NOT NULL,
  "tldr" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "entities" JSONB,
  "actionItems" JSONB,
  "confidence" DOUBLE PRECISION,
  "dedupeHint" TEXT,
  "pinned" BOOLEAN NOT NULL DEFAULT false,
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "KnowledgeNote_category_idx" ON "KnowledgeNote"("category");
CREATE INDEX "KnowledgeNote_createdAt_idx" ON "KnowledgeNote"("createdAt");

CREATE TABLE "EmbeddingDocument" (
  "id" TEXT PRIMARY KEY,
  "noteId" TEXT NOT NULL REFERENCES "KnowledgeNote"("id") ON DELETE CASCADE,
  "chunkOrder" INTEGER NOT NULL,
  "chunkText" TEXT NOT NULL,
  "embedding" vector(1536),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EmbeddingDocument_noteId_idx" ON "EmbeddingDocument"("noteId");
CREATE INDEX "EmbeddingDocument_embedding_idx" ON "EmbeddingDocument" USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

CREATE TABLE "UserProfile" (
  "id" TEXT PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "value" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'user',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "SavedQuery" (
  "id" TEXT PRIMARY KEY,
  "query" TEXT NOT NULL,
  "answer" TEXT NOT NULL,
  "filters" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "SessionMemory" (
  "id" TEXT PRIMARY KEY,
  "chatId" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "lastQuery" TEXT,
  "lastResultIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "AdminAuditLog" (
  "id" TEXT PRIMARY KEY,
  "action" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT,
  "detail" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Job" (
  "id" TEXT PRIMARY KEY,
  "type" "JobType" NOT NULL,
  "status" "JobStatus" NOT NULL DEFAULT 'pending',
  "sourceItemId" TEXT,
  "payload" JSONB,
  "errorMessage" TEXT,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Job_status_idx" ON "Job"("status");
CREATE INDEX "Job_type_idx" ON "Job"("type");
