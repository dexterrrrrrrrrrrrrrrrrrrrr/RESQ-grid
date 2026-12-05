-- CreateTable
CREATE TABLE "Consultation" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Consultation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Consultation_incidentId_createdAt_idx" ON "Consultation"("incidentId", "createdAt");

-- AddForeignKey
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Consultation_one_active" ON "Consultation"("incidentId") WHERE "endedAt" IS NULL;
ALTER TABLE "Consultation" ADD CONSTRAINT "Consultation_status_valid" CHECK ("status" IN ('WAITING','ACTIVE','ENDED'));
