import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTimeLockTables1793700000000 implements MigrationInterface {
  name = 'CreateTimeLockTables1793700000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "time_lock_overrides" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "msuIdNumber" character varying(64) NOT NULL,
        "reason" character varying(500) NOT NULL,
        "grantedById" uuid NOT NULL,
        "startsAt" TIMESTAMP NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "revokedById" uuid,
        "revokedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_time_lock_overrides_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_time_lock_overrides_userId_isActive" ON "time_lock_overrides" ("userId", "isActive")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_time_lock_overrides_msuIdNumber" ON "time_lock_overrides" ("msuIdNumber")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "time_lock_audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" uuid,
        "msuIdNumber" character varying(64),
        "role" character varying(16),
        "action" character varying(32) NOT NULL,
        "feature" character varying(64) NOT NULL,
        "isLocked" boolean NOT NULL,
        "reasonCode" character varying(64),
        "message" character varying(500),
        "details" jsonb,
        "overrideId" uuid,
        "actorUserId" uuid,
        "evaluatedAt" TIMESTAMP NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_time_lock_audit_logs_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_time_lock_audit_logs_userId_createdAt" ON "time_lock_audit_logs" ("userId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_time_lock_audit_logs_action_createdAt" ON "time_lock_audit_logs" ("action", "createdAt")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_time_lock_audit_logs_action_createdAt"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_time_lock_audit_logs_userId_createdAt"`,
    );
    await queryRunner.query(`DROP TABLE "time_lock_audit_logs"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_time_lock_overrides_msuIdNumber"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_time_lock_overrides_userId_isActive"`,
    );
    await queryRunner.query(`DROP TABLE "time_lock_overrides"`);
  }
}
