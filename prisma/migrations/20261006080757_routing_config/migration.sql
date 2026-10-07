-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "configVersionId" INTEGER;

-- CreateTable
CREATE TABLE "routing_config" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "routing_config_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "config_versions" (
    "id" SERIAL NOT NULL,
    "changedBy" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "diff" JSONB NOT NULL,

    CONSTRAINT "config_versions_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_configVersionId_fkey" FOREIGN KEY ("configVersionId") REFERENCES "config_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Append-only: config_versions mirrors request_events (see the
-- append_only_events migration) — once a version is committed it can
-- never be edited or removed. A correction is a new version.
CREATE OR REPLACE FUNCTION prevent_config_versions_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'config_versions is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER config_versions_no_update
  BEFORE UPDATE ON config_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_config_versions_mutation();

CREATE TRIGGER config_versions_no_delete
  BEFORE DELETE ON config_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_config_versions_mutation();
