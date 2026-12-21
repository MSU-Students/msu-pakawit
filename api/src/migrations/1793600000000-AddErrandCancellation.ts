import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddErrandCancellation1793600000000 implements MigrationInterface {
  name = 'AddErrandCancellation1793600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "errand_orders" ADD COLUMN "cancellationReason" character varying');
    await queryRunner.query('ALTER TABLE "errand_orders" ADD COLUMN "cancellationNote" character varying(255)');
    await queryRunner.query('ALTER TABLE "errand_orders" ADD COLUMN "cancelledAt" TIMESTAMP');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "errand_orders" DROP COLUMN "cancelledAt"');
    await queryRunner.query('ALTER TABLE "errand_orders" DROP COLUMN "cancellationNote"');
    await queryRunner.query('ALTER TABLE "errand_orders" DROP COLUMN "cancellationReason"');
  }
}