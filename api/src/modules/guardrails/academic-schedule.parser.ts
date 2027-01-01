import {
  AcademicEventType,
} from './entities/academic-event.entity';
import { ScheduleReviewSeverity } from './entities/schedule-review-flag.entity';

export type ScheduleImportFormat = 'CSV' | 'JSON';

export interface ParsedClassSchedule {
  rowNumber: number;
  msuIdNumber: string;
  courseCode: string;
  courseTitle: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
}

export interface ParsedAcademicEvent {
  rowNumber: number;
  title: string;
  description?: string;
  eventType: AcademicEventType;
  startsOn: string;
  endsOn: string;
  affectsTimeLock: boolean;
}

export interface ScheduleParseIssue {
  rowNumber?: number | null;
  severity: ScheduleReviewSeverity;
  code: string;
  message: string;
  rawEntry?: Record<string, unknown> | null;
}

export interface ScheduleParseResult {
  classes: ParsedClassSchedule[];
  events: ParsedAcademicEvent[];
  issues: ScheduleParseIssue[];
}

export interface ParseAcademicScheduleInput {
  format: ScheduleImportFormat;
  content: string;
  events?: Record<string, unknown>[];
}

type CanonicalRow = Record<string, unknown>;

const HEADER_ALIASES: Record<string, string> = {
  msuidnumber: 'msuIdNumber',
  msuid: 'msuIdNumber',
  studentid: 'msuIdNumber',
  studentnumber: 'msuIdNumber',
  studentidnumber: 'msuIdNumber',
  idnumber: 'msuIdNumber',
  coursecode: 'courseCode',
  code: 'courseCode',
  subjectcode: 'courseCode',
  course: 'courseCode',
  coursetitle: 'courseTitle',
  subjecttitle: 'courseTitle',
  coursename: 'courseTitle',
  subject: 'courseTitle',
  dayofweek: 'dayOfWeek',
  day: 'dayOfWeek',
  weekday: 'dayOfWeek',
  starttime: 'startTime',
  start: 'startTime',
  timefrom: 'startTime',
  from: 'startTime',
  endtime: 'endTime',
  end: 'endTime',
  timeto: 'endTime',
  to: 'endTime',
  room: 'room',
  venue: 'room',
  location: 'room',
  recordtype: 'recordType',
  type: 'recordType',
  kind: 'recordType',
  title: 'title',
  eventtitle: 'title',
  eventtype: 'eventType',
  description: 'description',
  details: 'description',
  startson: 'startsOn',
  startdate: 'startsOn',
  datefrom: 'startsOn',
  endson: 'endsOn',
  enddate: 'endsOn',
  dateto: 'endsOn',
  affectstimelock: 'affectsTimeLock',
  blockscourier: 'affectsTimeLock',
};

const DAY_NAMES: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const EVENT_TYPE_ALIASES: Record<string, AcademicEventType> = {
  holiday: AcademicEventType.HOLIDAY,
  legalholiday: AcademicEventType.HOLIDAY,
  noclass: AcademicEventType.SUSPENSION,
  suspension: AcademicEventType.SUSPENSION,
  classsuspension: AcademicEventType.SUSPENSION,
  exam: AcademicEventType.EXAM_PERIOD,
  examperiod: AcademicEventType.EXAM_PERIOD,
  examination: AcademicEventType.EXAM_PERIOD,
  examinations: AcademicEventType.EXAM_PERIOD,
  finals: AcademicEventType.EXAM_PERIOD,
  midterms: AcademicEventType.EXAM_PERIOD,
  campusevent: AcademicEventType.CAMPUS_EVENT,
  event: AcademicEventType.CAMPUS_EVENT,
  other: AcademicEventType.OTHER,
};

const normalizeHeader = (header: string): string =>
  header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

const text = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

const canonicalizeKey = (key: string): string | null => HEADER_ALIASES[normalizeHeader(key)] ?? null;

const canonicalizeObject = (input: Record<string, unknown>): CanonicalRow => {
  const result: CanonicalRow = {};
  for (const [key, value] of Object.entries(input)) {
    const canonical = canonicalizeKey(key);
    if (canonical) result[canonical] = value;
  }
  return result;
};

/**
 * Minimal RFC-4180 style CSV reader: supports quoted fields, escaped quotes,
 * CRLF, and embedded commas/newlines inside quotes.
 */
export function parseCsvRows(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const source = content.replace(/^\uFEFF/, '');

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char === '\r') {
      if (source[index + 1] !== '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      }
    } else {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((candidate) => candidate.some((cell) => cell.trim() !== ''));
}

function normalizeDay(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6) {
    return value;
  }

  const normalized = text(value).toLowerCase();
  if (!normalized) return null;

  if (/^[0-6]$/.test(normalized)) return Number(normalized);
  return DAY_NAMES[normalized] ?? null;
}

function normalizeTime(value: unknown): string | null {
  const normalized = text(value).toUpperCase().replace(/\s+/g, ' ');
  if (!normalized) return null;

  const twelveHour = normalized.match(/^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?\s*(AM|PM)$/);
  if (twelveHour) {
    let hours = Number(twelveHour[1]);
    const minutes = Number(twelveHour[2] ?? '0');
    const suffix = twelveHour[4];

    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (hours === 12) hours = 0;
    if (suffix === 'PM') hours += 12;

    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  const twentyFourHour = normalized.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!twentyFourHour) return null;

  const hours = Number(twentyFourHour[1]);
  const minutes = Number(twentyFourHour[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function normalizeDate(value: unknown): string | null {
  const normalized = text(value).replace(/\//g, '-');
  const match = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[1]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function normalizeEventType(value: unknown): AcademicEventType | null {
  const normalized = text(value).toLowerCase().replace(/[\s_-]+/g, '');
  return EVENT_TYPE_ALIASES[normalized] ?? null;
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  const normalized = text(value).toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n', 'off'].includes(normalized)) return false;
  return fallback;
}

function defaultAffectsTimeLock(eventType: AcademicEventType): boolean {
  return eventType === AcademicEventType.HOLIDAY ||
    eventType === AcademicEventType.SUSPENSION ||
    eventType === AcademicEventType.EXAM_PERIOD;
}

function normalizeRecordType(value: unknown): 'CLASS' | 'EVENT' | null {
  const normalized = text(value).toLowerCase().replace(/[\s_-]+/g, '');
  if (['class', 'classes', 'course', 'schedule', 'classschedule'].includes(normalized)) return 'CLASS';
  if (['event', 'events', 'academicevent', 'calendarevent'].includes(normalized)) return 'EVENT';
  return null;
}

function inferRecordType(row: CanonicalRow): 'CLASS' | 'EVENT' | null {
  const rawRecordType = text(row.recordType);
  if (rawRecordType) {
    const explicit = normalizeRecordType(rawRecordType);
    if (explicit) return explicit;
    if (normalizeEventType(rawRecordType)) return 'EVENT';
    return null;
  }
  if (text(row.eventType) || text(row.startsOn)) return 'EVENT';
  if (text(row.courseCode) || text(row.startTime) || text(row.msuIdNumber)) return 'CLASS';
  return null;
}

function issue(
  issues: ScheduleParseIssue[],
  severity: ScheduleReviewSeverity,
  code: string,
  message: string,
  rowNumber?: number | null,
  rawEntry?: Record<string, unknown> | null,
): void {
  issues.push({ rowNumber: rowNumber ?? null, severity, code, message, rawEntry: rawEntry ?? null });
}

function parseClassRecord(
  row: CanonicalRow,
  rowNumber: number,
  rawEntry: Record<string, unknown>,
  issues: ScheduleParseIssue[],
): ParsedClassSchedule | null {
  const msuIdNumber = text(row.msuIdNumber);
  const courseCode = text(row.courseCode);
  const courseTitle = text(row.courseTitle) || text(row.title);
  const dayRaw = row.dayOfWeek;
  const startRaw = row.startTime;
  const endRaw = row.endTime;
  const room = text(row.room);

  const missing: string[] = [];
  if (!msuIdNumber) missing.push('msuIdNumber');
  if (!courseCode) missing.push('courseCode');
  if (text(dayRaw) === '') missing.push('dayOfWeek');
  if (text(startRaw) === '') missing.push('startTime');
  if (text(endRaw) === '') missing.push('endTime');

  if (missing.length > 0) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'MISSING_FIELD',
      `Missing required class schedule field(s): ${missing.join(', ')}`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  const dayOfWeek = normalizeDay(dayRaw);
  if (dayOfWeek === null) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_DAY',
      `Invalid day of week "${text(dayRaw)}". Expected 0-6 or a weekday name.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  const startTime = normalizeTime(startRaw);
  const endTime = normalizeTime(endRaw);
  if (!startTime || !endTime) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_TIME',
      `Invalid class time "${text(startRaw)}" - "${text(endRaw)}". Expected HH:MM or h:mm AM/PM.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_TIME_RANGE',
      `Class end time ${endTime} must be after start time ${startTime}.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  let resolvedTitle = courseTitle;
  if (!resolvedTitle) {
    resolvedTitle = courseCode;
    issue(
      issues,
      ScheduleReviewSeverity.WARNING,
      'MISSING_FIELD',
      'Missing course title. Course code was used instead; please review.',
      rowNumber,
      rawEntry,
    );
  }

  let resolvedRoom = room;
  if (!resolvedRoom) {
    resolvedRoom = 'TBA';
    issue(
      issues,
      ScheduleReviewSeverity.WARNING,
      'MISSING_FIELD',
      'Missing room assignment. Entry imported as "TBA"; please review.',
      rowNumber,
      rawEntry,
    );
  }

  return {
    rowNumber,
    msuIdNumber,
    courseCode,
    courseTitle: resolvedTitle,
    dayOfWeek,
    startTime,
    endTime,
    room: resolvedRoom,
  };
}

function parseEventRecord(
  row: CanonicalRow,
  rowNumber: number,
  rawEntry: Record<string, unknown>,
  issues: ScheduleParseIssue[],
): ParsedAcademicEvent | null {
  const title = text(row.title) || text(row.courseTitle);
  const normalizedRecordType = text(row.recordType).toLowerCase().replace(/[\s_-]+/g, '');
  const recordTypeIsGeneric = [
    'event',
    'events',
    'academicevent',
    'calendarevent',
    'class',
    'classes',
    'course',
    'schedule',
    'classschedule',
  ].includes(normalizedRecordType);
  const eventType =
    normalizeEventType(row.eventType) ??
    (recordTypeIsGeneric ? null : normalizeEventType(row.recordType));
  const startsOn = normalizeDate(row.startsOn);
  const endsOn = normalizeDate(row.endsOn ?? row.startsOn);

  const missing: string[] = [];
  if (!title) missing.push('title');
  if (!text(row.eventType) && (recordTypeIsGeneric || !text(row.recordType))) {
    missing.push('eventType');
  }
  if (!text(row.startsOn)) missing.push('startsOn');

  if (missing.length > 0) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'MISSING_FIELD',
      `Missing required academic event field(s): ${missing.join(', ')}`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  if (!eventType) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_EVENT_TYPE',
      `Unknown academic event type "${text(row.eventType)}".`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  if (!startsOn) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_DATE',
      `Invalid event start date "${text(row.startsOn)}". Expected YYYY-MM-DD.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  if (!endsOn) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_DATE',
      `Invalid event end date "${text(row.endsOn)}". Expected YYYY-MM-DD.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  if (endsOn < startsOn) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_DATE_RANGE',
      `Event end date ${endsOn} must be on or after start date ${startsOn}.`,
      rowNumber,
      rawEntry,
    );
    return null;
  }

  return {
    rowNumber,
    title,
    description: text(row.description) || undefined,
    eventType,
    startsOn,
    endsOn,
    affectsTimeLock: normalizeBoolean(row.affectsTimeLock, defaultAffectsTimeLock(eventType)),
  };
}

function applyClassReviewChecks(
  classes: ParsedClassSchedule[],
  issues: ScheduleParseIssue[],
): ParsedClassSchedule[] {
  const seen = new Set<string>();
  const unique: ParsedClassSchedule[] = [];

  for (const candidate of classes) {
    const key = [
      candidate.msuIdNumber,
      candidate.dayOfWeek,
      candidate.courseCode,
      candidate.startTime,
      candidate.endTime,
    ].join('|');

    if (seen.has(key)) {
      issue(
        issues,
        ScheduleReviewSeverity.WARNING,
        'DUPLICATE_ENTRY',
        `Duplicate class entry for ${candidate.courseCode} on day ${candidate.dayOfWeek} at ${candidate.startTime}. Duplicate was skipped.`,
        candidate.rowNumber,
        candidate as unknown as Record<string, unknown>,
      );
      continue;
    }

    seen.add(key);
    unique.push(candidate);
  }

  const byStudentAndDay = new Map<string, ParsedClassSchedule[]>();
  for (const candidate of unique) {
    const key = `${candidate.msuIdNumber}|${candidate.dayOfWeek}`;
    const group = byStudentAndDay.get(key) ?? [];
    group.push(candidate);
    byStudentAndDay.set(key, group);
  }

  for (const group of byStudentAndDay.values()) {
    group.sort((left, right) => timeToMinutes(left.startTime) - timeToMinutes(right.startTime));
    for (let index = 0; index < group.length; index += 1) {
      const current = group[index];
      for (let nextIndex = index + 1; nextIndex < group.length; nextIndex += 1) {
        const next = group[nextIndex];
        if (timeToMinutes(next.startTime) >= timeToMinutes(current.endTime)) break;
        issue(
          issues,
          ScheduleReviewSeverity.WARNING,
          'OVERLAPPING_CLASS',
          `Class ${next.courseCode} (${next.startTime}-${next.endTime}) overlaps ${current.courseCode} (${current.startTime}-${current.endTime}) on day ${next.dayOfWeek}.`,
          next.rowNumber,
          next as unknown as Record<string, unknown>,
        );
      }
    }
  }

  return unique;
}

function parseCsv(content: string, issues: ScheduleParseIssue[]): ScheduleParseResult {
  const rows = parseCsvRows(content);
  if (rows.length === 0) {
    issue(issues, ScheduleReviewSeverity.ERROR, 'EMPTY_PAYLOAD', 'Schedule import contains no rows.');
    return { classes: [], events: [], issues };
  }

  const originalHeaders = rows[0].map((header) => header.trim());
  const canonicalHeaders = originalHeaders.map(canonicalizeKey);

  if (canonicalHeaders.every((header) => header === null)) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_HEADER',
      'No recognizable schedule columns were found in the CSV header.',
      null,
      { headers: originalHeaders },
    );
    return { classes: [], events: [], issues };
  }

  const classes: ParsedClassSchedule[] = [];
  const events: ParsedAcademicEvent[] = [];

  for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
    const values = rows[rowIndex];
    const rowNumber = rowIndex + 1;
    const canonical: CanonicalRow = {};
    const rawEntry: Record<string, unknown> = {};

    originalHeaders.forEach((header, columnIndex) => {
      const value = values[columnIndex] ?? '';
      rawEntry[header || `column${columnIndex + 1}`] = value;
      const canonicalHeader = canonicalHeaders[columnIndex];
      if (canonicalHeader) canonical[canonicalHeader] = value;
    });

    const recordType = inferRecordType(canonical);
    if (!recordType) {
      issue(
        issues,
        ScheduleReviewSeverity.ERROR,
        'UNKNOWN_RECORD_TYPE',
        `Unable to determine whether row ${rowNumber} is a class or academic event.`,
        rowNumber,
        rawEntry,
      );
      continue;
    }

    if (recordType === 'EVENT') {
      const event = parseEventRecord(canonical, rowNumber, rawEntry, issues);
      if (event) events.push(event);
    } else {
      const classSchedule = parseClassRecord(canonical, rowNumber, rawEntry, issues);
      if (classSchedule) classes.push(classSchedule);
    }
  }

  return { classes, events, issues };
}

function parseJson(content: string, issues: ScheduleParseIssue[]): ScheduleParseResult {
  let payload: unknown;
  try {
    payload = JSON.parse(content);
  } catch {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_JSON',
      'Schedule import is not valid JSON.',
      null,
      { preview: content.slice(0, 500) },
    );
    return { classes: [], events: [], issues };
  }

  const classes: ParsedClassSchedule[] = [];
  const events: ParsedAcademicEvent[] = [];

  const parseItem = (item: unknown, rowNumber: number, forcedType?: 'CLASS' | 'EVENT') => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      issue(
        issues,
        ScheduleReviewSeverity.ERROR,
        'INVALID_ENTRY',
        `Row ${rowNumber} is not a schedule object.`,
        rowNumber,
        { value: item },
      );
      return;
    }

    const rawEntry = item as Record<string, unknown>;
    const canonical = canonicalizeObject(rawEntry);
    const recordType = forcedType ?? inferRecordType(canonical);

    if (!recordType) {
      issue(
        issues,
        ScheduleReviewSeverity.ERROR,
        'UNKNOWN_RECORD_TYPE',
        `Unable to determine whether row ${rowNumber} is a class or academic event.`,
        rowNumber,
        rawEntry,
      );
      return;
    }

    if (recordType === 'EVENT') {
      const event = parseEventRecord(canonical, rowNumber, rawEntry, issues);
      if (event) events.push(event);
    } else {
      const classSchedule = parseClassRecord(canonical, rowNumber, rawEntry, issues);
      if (classSchedule) classes.push(classSchedule);
    }
  };

  if (Array.isArray(payload)) {
    payload.forEach((item, index) => parseItem(item, index + 1));
  } else if (payload && typeof payload === 'object') {
    const container = payload as Record<string, unknown>;
    const classItems =
      (container.classes as unknown[]) ??
      (container.schedules as unknown[]) ??
      (container.classSchedules as unknown[]);
    const eventItems =
      (container.events as unknown[]) ??
      (container.academicEvents as unknown[]);

    if (Array.isArray(classItems)) {
      classItems.forEach((item, index) => parseItem(item, index + 1, 'CLASS'));
    }
    if (Array.isArray(eventItems)) {
      eventItems.forEach((item, index) => parseItem(item, index + 1, 'EVENT'));
    }

    if (!Array.isArray(classItems) && !Array.isArray(eventItems)) {
      const singleType = inferRecordType(canonicalizeObject(container));
      if (singleType) {
        parseItem(container, 1, singleType);
      } else {
        issue(
          issues,
          ScheduleReviewSeverity.ERROR,
          'INVALID_JSON_STRUCTURE',
          'JSON payload must be an array of entries or contain "classes"/"schedules" and "events" arrays.',
          null,
          { keys: Object.keys(container) },
        );
      }
    }
  } else {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'INVALID_JSON_STRUCTURE',
      'JSON payload must be an object or array.',
      null,
      null,
    );
  }

  return { classes, events, issues };
}

/**
 * Parses a registrar academic calendar export into normalized class schedule
 * blocks and academic events. Missing or malformed rows are returned as
 * review issues instead of aborting the whole import.
 */
export function parseAcademicSchedulePayload(
  input: ParseAcademicScheduleInput,
): ScheduleParseResult {
  const issues: ScheduleParseIssue[] = [];
  const parsed =
    input.format === 'JSON'
      ? parseJson(input.content, issues)
      : parseCsv(input.content, issues);

  if (input.events && input.events.length > 0) {
    input.events.forEach((event, index) => {
      const canonical = canonicalizeObject(event);
      const parsedEvent = parseEventRecord(
        canonical,
        index + 1,
        event,
        issues,
      );
      if (parsedEvent) parsed.events.push(parsedEvent);
    });
  }

  const classes = applyClassReviewChecks(parsed.classes, issues);

  if (classes.length === 0 && parsed.events.length === 0 && issues.length === 0) {
    issue(
      issues,
      ScheduleReviewSeverity.ERROR,
      'EMPTY_PAYLOAD',
      'Schedule import did not contain any class or academic event entries.',
    );
  }

  return { classes, events: parsed.events, issues };
}
