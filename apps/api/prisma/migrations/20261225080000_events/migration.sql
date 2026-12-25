-- CreateEnum
CREATE TYPE "event_status" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "selling_mode" AS ENUM ('by_seat', 'by_section');

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organizer_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "event_status" NOT NULL DEFAULT 'draft',
    "selling_mode" "selling_mode" NOT NULL,
    "max_seats_per_order" INTEGER NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "events_max_seats_per_order_check" CHECK ("max_seats_per_order" BETWEEN 1 AND 10)
);

-- CreateIndex
CREATE INDEX "events_status_starts_at_id_idx" ON "events"("status", "starts_at", "id");

