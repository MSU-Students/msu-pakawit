import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAcademicCalendarTables1793600000000
  implements MigrationInterface
{
  name = 'CreateAcademicCalendarTables1793600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "academic_calendars_source_enum" AS ENUM ('CSV', 'JSON', 'REGISTRAR_API');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "academic_calendars_status_enum" AS ENUM ('PENDING', 'ACTIVE', 'SUPERSEDED', 'FAILED');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "academic_events_eventType_enum" AS ENUM ('HOLIDAY', 'SUSPENSION', 'EXAM_PERIOD', 'CAMPUS_EVENT', 'OTHER');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "schedule_review_flags_severity_enum" AS ENUM ('ERROR', 'WARNING');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "schedule_review_flags_status_enum" AS ENUM ('PENDING', 'RESOLVED', 'IGNORED');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "academic_calendars" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "term" character varying(64) NOT NULL,
        "version" integer NOT NULL,
        "source" "academic_calendars_source_enum" NOT NULL DEFAULT 'CSV',
        "status" "academic_calendars_status_enum" NOT NULL DEFAULT 'PENDING',
        "checksum" character varying(64) NOT NULL,
        "importedBy" character varying,
        "classCount" integer NOT NULL DEFAULT 0,
        "eventCount" integer NOT NULL DEFAULT 0,
        "issueCount" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_academic_calendars_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_academic_calendars_term_version" ON "academic_calendars" ("term", "version")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_academic_calendars_term_status" ON "academic_calendars" ("term", "status")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "academic_schedules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL,
        "courseCode" character varying NOT NULL,
        "courseTitle" character varying NOT NULL,
        "dayOfWeek" integer NOT NULL,
        "startTime" character varying(5) NOT NULL,
        "endTime" character varying(5) NOT NULL,
        "room" character varying NOT NULL,
        "isLocked" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_academic_schedules_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_academic_schedules_userId_dayOfWeek" ON "academic_schedules" ("userId", "dayOfWeek")`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'users'
        ) THEN
          ALTER TABLE "academic_schedules"
            ADD CONSTRAINT "FK_academic_schedules_userId"
            FOREIGN KEY ("userId") REFERENCES "users"("id")
            ON DELETE CASCADE;
        END IF;
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "academic_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "calendarId" uuid NOT NULL,
        "title" character varying(160) NOT NULL,
        "description" text,
        "eventType" "academic_events_eventType_enum" NOT NULL DEFAULT 'OTHER',
        "startsOn" date NOT NULL,
        "endsOn" date NOT NULL,
        "affectsTimeLock" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_academic_events_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "academic_events"
          ADD CONSTRAINT "FK_academic_events_calendarId"
          FOREIGN KEY ("calendarId") REFERENCES "academic_calendars"("id")
          ON DELETE CASCADE;
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_academic_events_calendarId_startsOn_endsOn" ON "academic_events" ("calendarId", "startsOn", "endsOn")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "schedule_review_flags" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "calendarId" uuid NOT NULL,
        "rowNumber" integer,
        "code" character varying(64) NOT NULL,
        "severity" "schedule_review_flags_severity_enum" NOT NULL DEFAULT 'WARNING',
        "message" text NOT NULL,
        "rawEntry" jsonb,
        "status" "schedule_review_flags_status_enum" NOT NULL DEFAULT 'PENDING',
        "resolutionNote" text,
        "resolvedBy" character varying,
        "resolvedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_schedule_review_flags_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "schedule_review_flags"
          ADD CONSTRAINT "FK_schedule_review_flags_calendarId"
          FOREIGN KEY ("calendarId") REFERENCES "academic_calendars"("id")
          ON DELETE CASCADE;
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_schedule_review_flags_calendarId_status" ON "schedule_review_flags" ("calendarId", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_schedule_review_flags_code" ON "schedule_review_flags" ("code")`,
    );

    await queryRunner.query(
      `ALTER TABLE "academic_schedules" ADD COLUMN IF NOT EXISTS "calendarId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "academic_schedules" ADD COLUMN IF NOT EXISTS "term" character varying(64)`,
    );
    await queryRunner.query(`
      DO $$ BEGIN
        ALTER TABLE "academic_schedules"
          ADD CONSTRAINT "FK_academic_schedules_calendarId"
          FOREIGN KEY ("calendarId") REFERENCES "academic_calendars"("id")
          ON DELETE CASCADE;
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_academic_schedules_calendarId" ON "academic_schedules" ("calendarId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_academic_schedules_calendarId"`,
    );
    await queryRunner.query(`
      ALTER TABLE "academic_schedules"
        DROP CONSTRAINT IF EXISTS "FK_academic_schedules_calendarId"
    `);
    await queryRunner.query(
      `ALTER TABLE "academic_schedules" DROP COLUMN IF EXISTS "term"`,
    );
    await queryRunner.query(
      `ALTER TABLE "academic_schedules" DROP COLUMN IF EXISTS "calendarId"`,
    );

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_schedule_review_flags_code"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_schedule_review_flags_calendarId_status"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "schedule_review_flags"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_academic_events_calendarId_startsOn_endsOn"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "academic_events"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_academic_schedules_userId_dayOfWeek"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "academic_schedules"`);

    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_academic_calendars_term_status"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_academic_calendars_term_version"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "academic_calendars"`);

    await queryRunner.query(`DROP TYPE IF EXISTS "schedule_review_flags_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "schedule_review_flags_severity_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "academic_events_eventType_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "academic_calendars_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "academic_calendars_source_enum"`);
  }
}
