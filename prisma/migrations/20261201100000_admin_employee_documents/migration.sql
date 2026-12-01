-- Admin Documents gets an Employee Documents tab: Aadhaar, 10th/12th/graduation certificates,
-- salary slips, relieving and offer letters from the previous company, bank statements.
-- Additive only, so the build that is live while this runs is unaffected.
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'EMPLOYEE_DOCUMENT';

-- Which of those papers a document is; null for every other category.
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "doc_type" TEXT;
