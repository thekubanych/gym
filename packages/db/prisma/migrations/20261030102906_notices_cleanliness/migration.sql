-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'INSPECTOR';

-- CreateTable
CREATE TABLE "Notice" (
    "id" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "audience" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NoticeRecipient" (
    "noticeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "NoticeRecipient_pkey" PRIMARY KEY ("noticeId","userId")
);

-- CreateTable
CREATE TABLE "CleanlinessCategory" (
    "id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "maxScore" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CleanlinessCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleanlinessCheck" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "captainId" UUID,
    "inspectorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CleanlinessCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CleanlinessScore" (
    "id" UUID NOT NULL,
    "checkId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "maxScoreSnapshot" INTEGER NOT NULL,

    CONSTRAINT "CleanlinessScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notice_senderId_createdAt_idx" ON "Notice"("senderId", "createdAt");

-- CreateIndex
CREATE INDEX "NoticeRecipient_userId_readAt_idx" ON "NoticeRecipient"("userId", "readAt");

-- CreateIndex
CREATE INDEX "CleanlinessCheck_date_idx" ON "CleanlinessCheck"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CleanlinessCheck_teamId_date_key" ON "CleanlinessCheck"("teamId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "CleanlinessScore_checkId_categoryId_key" ON "CleanlinessScore"("checkId", "categoryId");

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "Notice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoticeRecipient" ADD CONSTRAINT "NoticeRecipient_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanlinessCheck" ADD CONSTRAINT "CleanlinessCheck_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanlinessCheck" ADD CONSTRAINT "CleanlinessCheck_captainId_fkey" FOREIGN KEY ("captainId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanlinessCheck" ADD CONSTRAINT "CleanlinessCheck_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanlinessScore" ADD CONSTRAINT "CleanlinessScore_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "CleanlinessCheck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CleanlinessScore" ADD CONSTRAINT "CleanlinessScore_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "CleanlinessCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Coaches and the head coach keep a diary too (decision of the club, 2026-10-30).
UPDATE "User" SET "tracksDaily" = true WHERE "role" IN ('COACH', 'HEAD_COACH');
