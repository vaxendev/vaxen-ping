/*
  Warnings:

  - Made the column `userId` on table `Endpoint` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Endpoint" ALTER COLUMN "userId" SET NOT NULL;
