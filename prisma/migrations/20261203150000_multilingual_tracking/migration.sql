ALTER TABLE "EmergencyIncident" ADD COLUMN "sourceLanguage" TEXT NOT NULL DEFAULT 'en-IN';
ALTER TABLE "EmergencyIncident" ADD COLUMN "englishTranslation" TEXT;
CREATE TABLE "TrackingLink" (
  "id" TEXT NOT NULL,
  "incidentId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "TrackingLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TrackingLink_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TrackingLink_tokenHash_key" ON "TrackingLink"("tokenHash");
CREATE INDEX "TrackingLink_incidentId_expiresAt_idx" ON "TrackingLink"("incidentId", "expiresAt");
