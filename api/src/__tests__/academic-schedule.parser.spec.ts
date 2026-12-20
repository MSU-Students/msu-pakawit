import { parseAcademicSchedulePayload } from '../modules/guardrails/academic-schedule.parser';
import { AcademicEventType } from '../modules/guardrails/entities/academic-event.entity';
import { ScheduleReviewSeverity } from '../modules/guardrails/entities/schedule-review-flag.entity';

const issueCodes = (result: ReturnType<typeof parseAcademicSchedulePayload>) =>
  result.issues.map((issue) => issue.code);

describe('Academic schedule parser', () => {
  it('parses CSV class rows, quoted commas, day names, and 12-hour times', () => {
    const csv = [
      'msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room,recordType',
      '2023-01429,CS121,"Data Structures, Algorithms",Monday,8:30,10:00,"Science Complex, Lab 2",CLASS',
      '2023-01429,MATH54,Discrete Mathematics,Wed,1:00 PM,2:30 PM,Kasadpan 302,CLASS',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });

    expect(result.issues).toHaveLength(0);
    expect(result.classes).toHaveLength(2);
    expect(result.classes[0]).toMatchObject({
      msuIdNumber: '2023-01429',
      courseCode: 'CS121',
      courseTitle: 'Data Structures, Algorithms',
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '10:00',
      room: 'Science Complex, Lab 2',
    });
    expect(result.classes[1]).toMatchObject({
      dayOfWeek: 3,
      startTime: '13:00',
      endTime: '14:30',
    });
  });

  it('parses class and event rows from the same combined CSV export', () => {
    const header = [
      'msuIdNumber',
      'courseCode',
      'courseTitle',
      'dayOfWeek',
      'startTime',
      'endTime',
      'room',
      'recordType',
      'title',
      'eventType',
      'startsOn',
      'endsOn',
      'affectsTimeLock',
    ].join(',');
    const classRow = [
      '2023-01429',
      'CS121',
      'Data Structures',
      'Monday',
      '08:30',
      '10:00',
      'Lab 2',
      'CLASS',
      '',
      '',
      '',
      '',
      '',
    ].join(',');
    const eventRow = [
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      'EVENT',
      'Founding Anniversary',
      'HOLIDAY',
      '2026-09-27',
      '2026-09-27',
      'true',
    ].join(',');

    const result = parseAcademicSchedulePayload({
      format: 'CSV',
      content: [header, classRow, eventRow].join('\n'),
    });

    expect(result.issues).toHaveLength(0);
    expect(result.classes).toHaveLength(1);
    expect(result.events).toHaveLength(1);
    expect(result.events[0].title).toBe('Founding Anniversary');
  });

  it('flags academic event rows that are missing a concrete event type', () => {
    const csv = [
      'recordType,title,eventType,startsOn,endsOn',
      'EVENT,Generic Calendar Entry,,2026-09-27,2026-09-27',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });

    expect(result.events).toHaveLength(0);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'MISSING_FIELD', severity: ScheduleReviewSeverity.ERROR }),
      ]),
    );
  });

  it('parses academic event rows from the same CSV export', () => {
    const csv = [
      'recordType,title,eventType,startsOn,endsOn,affectsTimeLock,description',
      'EVENT,Founding Anniversary,HOLIDAY,2026-09-27,2026-09-27,true,Campus closed',
      'EVENT,Final Examinations,EXAM_PERIOD,2026-10-12,2026-10-16,true,',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });

    expect(result.issues).toHaveLength(0);
    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toMatchObject({
      title: 'Founding Anniversary',
      eventType: AcademicEventType.HOLIDAY,
      startsOn: '2026-09-27',
      endsOn: '2026-09-27',
      affectsTimeLock: true,
    });
    expect(result.events[1].eventType).toBe(AcademicEventType.EXAM_PERIOD);
  });

  it('flags missing and malformed class entries but still imports valid ones', () => {
    const csv = [
      'msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room',
      ',NOPE,Missing Student,Monday,08:00,09:00,Lab 1',
      '2023-01429,,Missing Course,Monday,08:00,09:00,Lab 1',
      '2023-01429,CS122,Invalid Day,8,08:00,09:00,Lab 1',
      '2023-01429,CS123,Invalid Time,Monday,25:00,26:00,Lab 1',
      '2023-01429,CS124,Backwards,Monday,10:00,09:00,Lab 1',
      '2023-01429,CS125,No Room,Tuesday,10:00,11:00,',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });
    const codes = issueCodes(result);

    expect(result.classes).toHaveLength(1);
    expect(result.classes[0]).toMatchObject({
      courseCode: 'CS125',
      room: 'TBA',
    });
    expect(codes).toEqual(
      expect.arrayContaining([
        'MISSING_FIELD',
        'INVALID_DAY',
        'INVALID_TIME',
        'INVALID_TIME_RANGE',
      ]),
    );

    const warning = result.issues.find(
      (issue) => issue.severity === ScheduleReviewSeverity.WARNING,
    );
    expect(warning?.message).toContain('Missing room assignment');
  });

  it('flags duplicate and overlapping classes for review', () => {
    const csv = [
      'msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room',
      '2023-01429,CS121,Data Structures,Monday,08:00,09:00,Lab 2',
      '2023-01429,CS121,Data Structures,Monday,08:00,09:00,Lab 2',
      '2023-01429,MATH54,Discrete Math,Monday,08:30,09:30,Room 302',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });
    const codes = issueCodes(result);

    expect(result.classes).toHaveLength(2);
    expect(codes).toContain('DUPLICATE_ENTRY');
    expect(codes).toContain('OVERLAPPING_CLASS');
  });

  it('parses JSON payloads with class and event arrays', () => {
    const payload = JSON.stringify({
      classes: [
        {
          studentId: '2023-01429',
          subjectCode: 'CS121',
          subjectTitle: 'Data Structures',
          day: 'Mon',
          from: '8:30 AM',
          to: '10:00',
          venue: 'Lab 2',
        },
      ],
      events: [
        {
          eventTitle: 'Founding Anniversary',
          type: 'Holiday',
          startsOn: '2026-09-27',
          endsOn: '2026-09-27',
          affectsTimeLock: true,
        },
      ],
    });

    const result = parseAcademicSchedulePayload({ format: 'JSON', content: payload });

    expect(result.issues).toHaveLength(0);
    expect(result.classes).toHaveLength(1);
    expect(result.classes[0]).toMatchObject({
      msuIdNumber: '2023-01429',
      courseCode: 'CS121',
      dayOfWeek: 1,
      startTime: '08:30',
      endTime: '10:00',
    });
    expect(result.events).toHaveLength(1);
    expect(result.events[0].eventType).toBe(AcademicEventType.HOLIDAY);
  });

  it('flags invalid JSON and empty payloads', () => {
    const invalid = parseAcademicSchedulePayload({
      format: 'JSON',
      content: '{ this is not json',
    });
    expect(issueCodes(invalid)).toContain('INVALID_JSON');
    expect(invalid.classes).toHaveLength(0);

    const empty = parseAcademicSchedulePayload({ format: 'CSV', content: '' });
    expect(issueCodes(empty)).toContain('EMPTY_PAYLOAD');
  });

  it('flags rows whose record type cannot be determined', () => {
    const csv = [
      'msuIdNumber,courseCode,courseTitle,dayOfWeek,startTime,endTime,room,recordType',
      '2023-01429,CS121,Data Structures,Monday,08:00,09:00,Lab 2,UNKNOWN',
    ].join('\n');

    const result = parseAcademicSchedulePayload({ format: 'CSV', content: csv });

    expect(result.classes).toHaveLength(0);
    expect(issueCodes(result)).toContain('UNKNOWN_RECORD_TYPE');
  });
});
