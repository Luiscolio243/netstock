-- CreateTable
CREATE TABLE "VisionRequest" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "isFallback" BOOLEAN NOT NULL DEFAULT false,
    "httpStatus" INTEGER,
    "errorCode" TEXT,
    "lowFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VisionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VisionRequest_createdAt_idx" ON "VisionRequest"("createdAt");

-- CreateIndex
CREATE INDEX "VisionRequest_provider_createdAt_idx" ON "VisionRequest"("provider", "createdAt");

-- AddForeignKey
ALTER TABLE "VisionRequest" ADD CONSTRAINT "VisionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
