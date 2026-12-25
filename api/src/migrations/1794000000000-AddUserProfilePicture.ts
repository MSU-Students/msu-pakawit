import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserProfilePicture1794000000000 implements MigrationInterface {
  name = 'AddUserProfilePicture1794000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "profilePicture" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "users" DROP COLUMN IF EXISTS "profilePicture"');
  }
}
