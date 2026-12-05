-- CreateTable
CREATE TABLE "PlanningRun" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanningRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PlanningRun_actorId_createdAt_idx" ON "PlanningRun"("actorId", "createdAt");

