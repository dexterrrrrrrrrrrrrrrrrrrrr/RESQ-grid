CREATE TABLE "VitalReading" (
 "id" TEXT NOT NULL, "incidentId" TEXT NOT NULL, "clientKey" TEXT NOT NULL,
 "measuredAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "actorId" TEXT NOT NULL, "actorName" TEXT NOT NULL, "source" TEXT NOT NULL DEFAULT 'CREW_MANUAL',
 "values" JSONB NOT NULL, "fhirSyncedAt" TIMESTAMP(3),
 CONSTRAINT "VitalReading_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "VitalReading_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "VitalReading_source_check" CHECK ("source" = 'CREW_MANUAL')
);
CREATE UNIQUE INDEX "VitalReading_incidentId_clientKey_key" ON "VitalReading"("incidentId", "clientKey");
CREATE INDEX "VitalReading_incidentId_measuredAt_idx" ON "VitalReading"("incidentId", "measuredAt");
