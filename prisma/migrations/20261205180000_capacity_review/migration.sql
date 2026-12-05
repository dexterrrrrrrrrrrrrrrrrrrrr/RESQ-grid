CREATE TABLE "CapacityReview" (
 "id" TEXT NOT NULL PRIMARY KEY, "incidentId" TEXT NOT NULL,
 "clientKey" TEXT NOT NULL UNIQUE, "requirement" TEXT NOT NULL, "reason" TEXT NOT NULL,
 "requestedBy" TEXT NOT NULL, "requesterName" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "status" TEXT NOT NULL DEFAULT 'PENDING', "reviewedBy" TEXT, "reviewerName" TEXT,
 "reviewedAt" TIMESTAMP(3), "opinion" TEXT, "alternativeResourceId" TEXT,
 "alternativeName" TEXT, "version" INTEGER NOT NULL DEFAULT 1,
 CONSTRAINT "CapacityReview_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "CapacityReview_status_check" CHECK ("status" IN ('PENDING','KEEP_RESERVATION','SEEK_ALTERNATIVE')),
 CONSTRAINT "CapacityReview_version_check" CHECK ("version" > 0)
);
CREATE INDEX "CapacityReview_incidentId_createdAt_idx" ON "CapacityReview"("incidentId","createdAt");
CREATE INDEX "CapacityReview_status_createdAt_idx" ON "CapacityReview"("status","createdAt");
CREATE UNIQUE INDEX "CapacityReview_one_pending" ON "CapacityReview"("incidentId") WHERE "status" = 'PENDING';
