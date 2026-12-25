-- CreateEnum
CREATE TYPE "seating_type" AS ENUM ('seated', 'standing');

-- CreateEnum
CREATE TYPE "seat_status" AS ENUM ('available', 'held');

-- CreateTable
CREATE TABLE "sections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "seating_type" "seating_type" NOT NULL,

    CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section_id" UUID NOT NULL,
    "row" TEXT,
    "row_position" INTEGER,
    "number" INTEGER,
    "status" "seat_status" NOT NULL DEFAULT 'available',

    CONSTRAINT "seats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sections_event_id_name_key" ON "sections"("event_id", "name");

-- CreateIndex
CREATE INDEX "seats_section_id_status_row_position_number_idx" ON "seats"("section_id", "status", "row_position", "number");

-- CreateIndex
CREATE UNIQUE INDEX "seats_section_id_row_number_key" ON "seats"("section_id", "row", "number");

-- AddForeignKey
ALTER TABLE "seats" ADD CONSTRAINT "seats_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

