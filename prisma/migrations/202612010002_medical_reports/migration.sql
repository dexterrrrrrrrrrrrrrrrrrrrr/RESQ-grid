CREATE TABLE "MedicalReport" (
 "id" TEXT NOT NULL,
 "ownerId" TEXT NOT NULL,
 "title" TEXT NOT NULL,
 "text" TEXT NOT NULL,
 "analysis" JSONB NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "MedicalReport_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MedicalReport_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MedicalReport_ownerId_createdAt_idx" ON "MedicalReport"("ownerId", "createdAt");
