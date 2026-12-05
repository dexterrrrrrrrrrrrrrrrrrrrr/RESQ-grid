CREATE TABLE "IncidentMessage" (
    "id" TEXT NOT NULL,
    "incidentId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "senderName" TEXT NOT NULL,
    "senderRole" "Role" NOT NULL,
    "clientKey" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IncidentMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "incident_message_body_valid" CHECK (char_length("body") BETWEEN 1 AND 1000)
);
CREATE UNIQUE INDEX "IncidentMessage_incidentId_senderId_clientKey_key" ON "IncidentMessage"("incidentId", "senderId", "clientKey");
CREATE INDEX "IncidentMessage_incidentId_createdAt_id_idx" ON "IncidentMessage"("incidentId", "createdAt", "id");
ALTER TABLE "IncidentMessage" ADD CONSTRAINT "IncidentMessage_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "EmergencyIncident"("id") ON DELETE CASCADE ON UPDATE CASCADE;
