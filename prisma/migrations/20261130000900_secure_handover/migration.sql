CREATE TABLE "HandoverToken" (
 "id" TEXT NOT NULL PRIMARY KEY,
 "incidentId" TEXT NOT NULL REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "tokenHash" TEXT NOT NULL UNIQUE,
 "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "usedAt" TIMESTAMP(3),
 "usedBy" TEXT,
 "revokedAt" TIMESTAMP(3)
);
CREATE INDEX "HandoverToken_incidentId_idx" ON "HandoverToken"("incidentId");
