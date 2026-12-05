CREATE TABLE "HospitalReadiness" (
 "id" TEXT NOT NULL, "incidentId" TEXT NOT NULL, "doctorId" TEXT,
 "bedReady" BOOLEAN NOT NULL DEFAULT false, "equipmentReady" BOOLEAN NOT NULL DEFAULT false,
 "instructions" TEXT NOT NULL DEFAULT '', "version" INTEGER NOT NULL DEFAULT 1,
 "actorId" TEXT NOT NULL, "actorName" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "HospitalReadiness_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "HospitalReadiness_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "HospitalReadiness_incidentId_key" ON "HospitalReadiness"("incidentId");
ALTER TABLE "HospitalReadiness" ADD CONSTRAINT "HospitalReadiness_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HospitalReadiness" ADD CONSTRAINT "HospitalReadiness_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "EscalationAcknowledgement" (
 "id" TEXT NOT NULL, "incidentId" TEXT NOT NULL, "kind" TEXT NOT NULL, "occurrence" TEXT NOT NULL,
 "actorId" TEXT NOT NULL, "actorName" TEXT NOT NULL,
 "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "EscalationAcknowledgement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EscalationAcknowledgement_incidentId_kind_key" ON "EscalationAcknowledgement"("incidentId","kind");
ALTER TABLE "EscalationAcknowledgement" ADD CONSTRAINT "EscalationAcknowledgement_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
