import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReconcileOfflineOrders1793500000000 implements MigrationInterface {
  name = 'ReconcileOfflineOrders1793500000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "errand_orders" ADD COLUMN "clientOrderId" character varying',
    );
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_errand_orders_clientOrderId" ON "errand_orders" ("clientOrderId") WHERE "clientOrderId" IS NOT NULL',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "clientOrderId" character varying',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "serverOrderId" character varying',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "userId" character varying',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "finalStatus" character varying',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "conflictDetails" jsonb',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" ADD COLUMN "ruleApplied" character varying',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "ruleApplied"',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "conflictDetails"',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "finalStatus"',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "userId"',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "serverOrderId"',
    );
    await queryRunner.query(
      'ALTER TABLE "sync_journals" DROP COLUMN "clientOrderId"',
    );
    await queryRunner.query(
      'DROP INDEX "UQ_errand_orders_clientOrderId"',
    );
    await queryRunner.query(
      'ALTER TABLE "errand_orders" DROP COLUMN "clientOrderId"',
    );
  }
}
