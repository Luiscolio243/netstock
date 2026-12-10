-- AlterTable
ALTER TABLE "DeviceEvent" ADD COLUMN     "source" "CaptureSource" NOT NULL DEFAULT 'MANUAL';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastLoginAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "DeviceEvent_createdAt_idx" ON "DeviceEvent"("createdAt");

-- Backfill: agent events came from the agent; each CREATED event has the device's capture source.
UPDATE "DeviceEvent" SET "source" = 'AGENT' WHERE "actorLabel" LIKE 'agent:%';
UPDATE "DeviceEvent" e SET "source" = d."source"
FROM "Device" d
WHERE e."deviceId" = d."id" AND e."type" = 'CREATED' AND e."actorLabel" IS NULL;
