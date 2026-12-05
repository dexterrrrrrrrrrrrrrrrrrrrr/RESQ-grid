-- AlterTable
ALTER TABLE "User" ADD COLUMN     "synthetic" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Hospital" ADD COLUMN     "specialties" TEXT[] DEFAULT ARRAY['GENERAL']::TEXT[],
ALTER COLUMN "synthetic" SET DEFAULT false;

-- AlterTable
ALTER TABLE "HospitalResource" ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "HospitalResource" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "Ambulance" ADD COLUMN     "accuracy" DOUBLE PRECISION,
ADD COLUMN     "locationAt" TIMESTAMP(3),
ADD COLUMN     "sharing" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "synthetic" SET DEFAULT false;

-- AlterTable
ALTER TABLE "EmergencyIncident" ADD COLUMN     "decision" TEXT,
ADD COLUMN     "priority" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "requirement" TEXT NOT NULL DEFAULT 'GENERAL';


UPDATE "User" SET "synthetic" = true WHERE "email" LIKE '%@demo.resq.test';
ALTER TABLE "EmergencyIncident" ADD CONSTRAINT "EmergencyIncident_priority" CHECK ("priority" BETWEEN 1 AND 3);
