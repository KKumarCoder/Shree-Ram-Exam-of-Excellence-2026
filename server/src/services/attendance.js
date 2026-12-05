import { Registration, ExpoRegistration, Audit } from '../models/index.js';
import { recordFilters } from './adminRecords.js';
import { excelReport, pdfReport } from './adminExport.js';
import { z } from 'zod';
import { parse } from '../utils/validation.js';

export function attendanceFilters(query = {}) {
  const attendance = String(query.attendance || '');
  if (!['', 'PRESENT', 'NOT_CHECKED_IN'].includes(attendance))
    throw Object.assign(new Error('Choose a valid attendance status.'), { status: 400 });
  const eventType = String(query.event || '').toUpperCase();
  if (!['', 'ALL', 'OLYMPIAD', 'EXPO'].includes(eventType))
    throw Object.assign(new Error('Choose a valid event filter.'), { status: 400 });

  const filters = recordFilters({ ...query, status: '' });
  const match = { status: 'CONFIRMED' };
  const expoMatch = { status: 'CONFIRMED' };

  if (filters.studentClass) {
    match.studentClass = filters.studentClass;
    expoMatch.studentClass = { $regex: `^Class ${filters.studentClass}\\b`, $options: 'i' };
  }
  if (filters.search) {
    match.$or = ['studentName', 'guardianName', 'registrationNumber', 'applicationRef', 'guardianPhone'].map(key => ({
      [key]: { $regex: filters.search, $options: 'i' },
    }));
    expoMatch.$or = ['studentName', 'fatherName', 'registrationNumber', 'phone', 'studentClass'].map(key => ({
      [key]: { $regex: filters.search, $options: 'i' },
    }));
  }
  if (attendance === 'PRESENT') {
    match.checkInAt = { $ne: null };
    expoMatch.checkInAt = { $ne: null };
  }
  if (attendance === 'NOT_CHECKED_IN') {
    match.checkInAt = null;
    expoMatch.checkInAt = null;
  }
  if (Object.keys(filters.date).length) {
    // Date filters refer to the actual check-in date, in the school's timezone.
    match.$and = [{ checkInAt: filters.date }];
    expoMatch.$and = [{ checkInAt: filters.date }];
  }
  return { ...filters, attendance, eventType: eventType || 'ALL', match, expoMatch };
}

const sortCombined = (a, b) => {
  const at = a.checkInAt ? new Date(a.checkInAt).getTime() : -1;
  const bt = b.checkInAt ? new Date(b.checkInAt).getTime() : -1;
  if (at !== bt) return bt - at;
  return String(a.studentName || '').localeCompare(String(b.studentName || ''));
};

export async function listAttendance(req, res) {
  const { match, expoMatch, eventType, page, limit } = attendanceFilters(req.query);

  const includeOlympiad = eventType === 'ALL' || eventType === 'OLYMPIAD';
  const includeExpo = eventType === 'ALL' || eventType === 'EXPO';

  const [olympiadRows, expoRows] = await Promise.all([
    includeOlympiad
      ? Registration.find(match, {
          studentName: 1,
          guardianName: 1,
          studentClass: 1,
          registrationNumber: 1,
          applicationRef: 1,
          checkInAt: 1,
          email: 1,
          certificateNumber: 1,
          certificateIssuedAt: 1,
          certificateStatus: 1,
          certificateSentTo: 1,
          certificateError: 1,
        }).lean()
      : Promise.resolve([]),
    includeExpo
      ? ExpoRegistration.find(expoMatch, {
          studentName: 1,
          fatherName: 1,
          studentClass: 1,
          registrationNumber: 1,
          phone: 1,
          checkInAt: 1,
        }).lean()
      : Promise.resolve([]),
  ]);

  const combined = [
    ...olympiadRows.map(({ _id, ...row }) => ({
      ...row,
      id: String(_id),
      source: 'OLYMPIAD',
    })),
    ...expoRows.map(({ _id, fatherName, ...row }) => ({
      ...row,
      id: String(_id),
      guardianName: fatherName || '',
      source: 'EXPO',
    })),
  ].sort(sortCombined);

  const total = combined.length;
  const present = combined.filter((r) => !!r.checkInAt).length;
  const start = (page - 1) * limit;
  const items = combined.slice(start, start + limit);

  res.json({
    items,
    total,
    present,
    notCheckedIn: total - present,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
}

export async function exportAttendance(req, res) {
  const format = req.params.format;
  if (!['pdf', 'xlsx'].includes(format)) return res.status(400).json({ error: 'Choose PDF or Excel.' });
  const filters = attendanceFilters(req.query);
  const includeOlympiad = filters.eventType === 'ALL' || filters.eventType === 'OLYMPIAD';
  const includeExpo = filters.eventType === 'ALL' || filters.eventType === 'EXPO';

  const [olympiadRows, expoRows] = await Promise.all([
    includeOlympiad ? Registration.find(filters.match).limit(10001).lean() : Promise.resolve([]),
    includeExpo ? ExpoRegistration.find(filters.expoMatch).limit(10001).lean() : Promise.resolve([]),
  ]);

  const combined = [
    ...olympiadRows.map((r) => ({ ...r, sourceLabel: 'Shree Olympiad' })),
    ...expoRows.map((r) => ({ ...r, guardianName: r.fatherName, sourceLabel: 'Shree Expo 2027' })),
  ].sort(sortCombined);

  if (combined.length > 10000) return res.status(422).json({ error: 'Narrow your filters to export at most 10,000 records.' });
  const columns = ['Event', 'Student', 'Guardian', 'Registration', 'Class', 'Attendance', 'Check-in (IST)'];
  const rows = combined.map(r => [
    r.sourceLabel,
    r.studentName,
    r.guardianName,
    r.registrationNumber || r.applicationRef,
    r.studentClass,
    r.checkInAt ? 'Present' : 'Not checked in',
    r.checkInAt ? new Date(r.checkInAt).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }) : '',
  ]);
  const summary = [
    filters.eventType === 'ALL' ? 'All events' : filters.eventType,
    filters.attendance || 'All attendance',
    filters.studentClass ? `Class ${filters.studentClass}` : 'All classes',
    `Check-in: ${req.query.from || 'Start'} to ${req.query.to || 'Today'} (IST)`,
    req.query.search ? `Search: ${String(req.query.search).slice(0,100)}` : '',
  ].filter(Boolean).join(' | ');
  const body = format === 'xlsx' ? await excelReport(columns, rows, 'Attendance') : await pdfReport(columns, rows, 'Event attendance', summary);
  res.set('Cache-Control', 'private, no-store').attachment(`shree-attendance.${format}`)
    .type(format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf').send(body);
}

const timestamp = z.string().datetime({ offset: true });
const common = { expectedCheckInAt: timestamp.nullable(), reason: z.string().trim().min(3).max(300) };
export async function updateAttendance(req, res) {
  const deleting = req.method === 'DELETE';
  const data = parse(z.object(deleting ? common : { ...common, checkInAt: timestamp }).strict(), req.body);
  const nextDate = deleting ? null : new Date(data.checkInAt);
  if (nextDate && (nextDate.getTime() > Date.now() + 60000 || nextDate.getUTCFullYear() < 2000))
    return res.status(400).json({ error: 'Choose a valid check-in time that is not in the future.' });
  if (deleting && !data.expectedCheckInAt) return res.status(409).json({ error: 'This student has no attendance entry to delete.' });

  const isOlympiad = await Registration.exists({ _id: req.params.id });
  if (isOlympiad) {
    const before = await Registration.findOneAndUpdate(
      { _id: req.params.id, status: 'CONFIRMED', checkInAt: data.expectedCheckInAt ? new Date(data.expectedCheckInAt) : null },
      { $set: { checkInAt: nextDate } },
      { new: false },
    );
    if (!before) return res.status(409).json({ error: 'Attendance changed or student is unavailable. Refresh the list and try again.' });
    await Audit.create({ actor: String(req.admin._id), action: deleting ? 'ATTENDANCE_DELETED' : 'ATTENDANCE_UPDATED', registrationId: before._id,
      details: { before: before.checkInAt, after: nextDate, reason: data.reason } });
    return res.json({ message: deleting ? 'Attendance entry deleted. Student is now not checked in.' : 'Attendance updated.' });
  }

  const beforeExpo = await ExpoRegistration.findOneAndUpdate(
    { _id: req.params.id, status: 'CONFIRMED', checkInAt: data.expectedCheckInAt ? new Date(data.expectedCheckInAt) : null },
    { $set: { checkInAt: nextDate } },
    { new: false },
  );
  if (!beforeExpo) return res.status(409).json({ error: 'Attendance changed or participant is unavailable. Refresh the list and try again.' });
  await Audit.create({
    actor: String(req.admin._id),
    action: deleting ? 'EXPO_ATTENDANCE_DELETED' : 'EXPO_ATTENDANCE_UPDATED',
    details: { expoRegistrationId: String(beforeExpo._id), before: beforeExpo.checkInAt, after: nextDate, reason: data.reason },
  });
  res.json({ message: deleting ? 'Attendance entry deleted. Participant is now not checked in.' : 'Attendance updated.' });
}
