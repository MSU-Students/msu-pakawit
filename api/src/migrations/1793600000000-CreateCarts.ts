import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCarts1793600000000 implements MigrationInterface {
  name = 'CreateCarts1793600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE TABLE "carts" (' +
        '"id" uuid NOT NULL DEFAULT uuid_generate_v4(), ' +
        '"userId" character varying NOT NULL, ' +
        '"storeId" character varying NOT NULL, ' +
        '"items" jsonb NOT NULL DEFAULT \'[]\', ' +
        '"clientUpdatedAt" TIMESTAMP WITH TIME ZONE NOT NULL, ' +
        '"createdAt" TIMESTAMP NOT NULL DEFAULT now(), ' +
        '"updatedAt" TIMESTAMP NOT NULL DEFAULT now(), ' +
        'CONSTRAINT "PK_carts_id" PRIMARY KEY ("id"))',
    );
    await queryRunner.query(
      'CREATE UNIQUE INDEX "UQ_carts_user_store" ON "carts" ("userId", "storeId")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "UQ_carts_user_store"');
    await queryRunner.query('DROP TABLE "carts"');
  }
}