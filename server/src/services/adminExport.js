import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { Registration, Payment } from '../models/index.js';
import {
  recordFilters,
  registrationQuery,
  getRepeatedPhoneCounts,
  paymentPipeline,
} from './adminRecords.js';
import { safeCsv } from '../utils/validation.js';

const dateText = value => value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '';
export function reportData(records, payments) {
  if (!payments) {
    return admitCardExportData(records);
  }
  const columns = ['Student', 'Class', 'Reference', 'Mobile', 'Amount (INR)', 'UTR', 'Status', 'Submitted', 'Review note'];
  const rows = records.map(r => [
    r.registrationId?.studentName,
    r.registrationId?.studentClass ? (r.registrationId?.studentClass === '11' && r.registrationId?.course ? `11 (${r.registrationId.course})` : r.registrationId?.studentClass) : '',
    r.registrationId?.registrationNumber || r.registrationId?.applicationRef,
    r.registrationId?.guardianPhone,
    r.amount,
    r.utr || r.providerPaymentId || '',
    r.status,
    dateText(r.createdAt),
    r.reviewNote,
  ]);
  return { columns, rows: rows.map(row => row.map(value => value ?? '')) };
}
export async function excelReport(columns, rows, title) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Shree Ram Public School';
  const sheet = workbook.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map(header => ({
    header,
    width:
      header === 'Class' || header === 'Course/Stream' || header === 'className'
        ? 16
        : header === 'Student' || header === 'fullName' || header === 'Email' || header === 'Review note'
          ? 28
          : header === 'DateOfBirth' || header === 'MobileNumber'
            ? 18
            : 22,
  }));
  rows.forEach(row => sheet.addRow(row)); // Plain string cells; user values are never Excel formulas.
  sheet.getRow(1).height = 26;
  sheet.getRow(1).eachCell(cell => { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF103B54' } }; });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, rows.length + 1), column: columns.length } };
  sheet.eachRow((row, index) => {
    row.alignment = { vertical: 'top', wrapText: true };
    if (index > 1 && index % 2 === 0) row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F5FA' } }; });
  });
  return workbook.xlsx.writeBuffer();
}
export function pdfReport(columns, rows, title, summary) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A3', layout: 'landscape', margin: 32 });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    const width = doc.page.width - 64, colWidth = width / columns.length;
    let y, page = 0;
    const header = () => {
      page++;
      doc.font('Helvetica-Bold').fontSize(19).fillColor('#103B54').text(title, 32, 28);
      doc.font('Helvetica').fontSize(9).fillColor('#52687d').text(`${rows.length} records | ${summary}`, 32, 56, { width, height: 30 });
      doc.text(`Page ${page}`, 32, doc.page.height - 25, { width, align: 'right', lineBreak: false });
      y = 96;
      doc.rect(32, y, width, 30).fill('#103B54');
      columns.forEach((column, i) => doc.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff').text(column, 38 + i * colWidth, y + 9, { width: colWidth - 12, lineBreak: false }));
      y += 30;
    };
    header();
    rows.forEach((row, index) => {
      doc.font('Helvetica').fontSize(9);
      const cells = row.map(value => String(value).replaceAll('_', ' '));
      const height = Math.max(34, ...cells.map(value => doc.heightOfString(value, { width: colWidth - 12 }) + 16));
      if (y + height > doc.page.height - 40) { doc.addPage(); header(); }
      doc.rect(32, y, width, height).fill(index % 2 ? '#f0f5fa' : '#ffffff');
      cells.forEach((value, i) => doc.font('Helvetica').fontSize(9).fillColor('#18354b').text(value, 38 + i * colWidth, y + 8, { width: colWidth - 12 }));
      y += height;
    });
    if (!rows.length) doc.font('Helvetica').fontSize(12).fillColor('#52687d').text('No records match these filters.', 38, y + 20);
    doc.end();
  });
}
export async function exportAdminRecords(req, res) {
  const { kind, format } = req.params;
  if (!['payments', 'registrations'].includes(kind) || !['xlsx', 'pdf', 'csv'].includes(format)) return res.status(400).json({ error: 'Choose a valid report format.' });
  const payments = kind === 'payments', filters = recordFilters(req.query, payments);
  let records;
  if (payments) {
    records = await Payment.aggregate([...paymentPipeline(filters), { $limit: 10001 }]);
  } else {
    const q = registrationQuery(filters);
    let sortOrder = { createdAt: -1, _id: -1 };
    if (filters.minPhoneCount > 0) {
      const phoneCounts = await getRepeatedPhoneCounts(filters.minPhoneCount);
      const matchingPhones = [...phoneCounts.keys()];
      q.$and = [...(q.$and || []), { guardianPhone: { $in: matchingPhones } }];
      sortOrder = { guardianPhone: 1, createdAt: -1, _id: -1 };
    }
    records = await Registration.find(q).sort(sortOrder).limit(10001).lean();
  }
  if (records.length > 10000) return res.status(422).json({ error: 'This export exceeds 10,000 records. Narrow the date or status filters and try again.' });
  const { columns, rows } = reportData(records, payments);
  const title = payments ? 'Payment review' : 'Student registrations';
  const summary = [filters.status || 'All statuses', filters.studentClass ? `Class ${filters.studentClass}` : 'All classes', filters.school ? `School: ${filters.school}` : '', `${req.query.from || 'Start'} to ${req.query.to || 'Today'} (IST)`, req.query.search ? `Search: ${String(req.query.search).slice(0, 100)}` : ''].filter(Boolean).join(' | ');
  const body = format === 'xlsx' ? await excelReport(columns, rows, title)
    : format === 'pdf' ? await pdfReport(columns, rows, title, summary)
    : '\uFEFF' + [columns, ...rows].map(row => row.map(safeCsv).join(',')).join('\r\n');
  res.set('Cache-Control', 'private, no-store').attachment(`shree-${kind}.${format}`)
    .type(format === 'xlsx' ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : format === 'pdf' ? 'application/pdf' : 'text/csv').send(body);
}

export function admitCardExportData(records = []) {
  const columns = [
    'fullName',
    'Registation No',
    'className',
    'RollNo',
    'MobileNumber',
    'DateOfBirth',
  ];
  const rows = records.map((r) => [
    r.studentName || '',
    r.registrationNumber || r.applicationRef || '',
    r.studentClass === '11' && r.course
      ? `${r.studentClass} (${r.course})`
      : (r.studentClass || ''),
    r.seat || r.registrationNumber || '',
    r.guardianPhone || '',
    r.dob || '',
  ]);
  return { columns, rows };
}

export async function exportAdmitCardRoster(req, res) {
  const format = String(req.params.format || '').toLowerCase();
  if (!['xlsx', 'pdf', 'csv'].includes(format)) {
    return res.status(400).json({ error: 'Choose Excel (xlsx), PDF, or CSV format.' });
  }
  const filters = recordFilters({ ...req.query, status: 'CONFIRMED' }, false);
  const records = await Registration.find(registrationQuery(filters))
    .sort({ createdAt: -1, _id: -1 })
    .limit(10001)
    .lean();
  if (records.length > 10000) {
    return res.status(422).json({ error: 'This export exceeds 10,000 records. Narrow filters and try again.' });
  }
  const { columns, rows } = admitCardExportData(records);
  const summary = [
    'Confirmed Admit Cards',
    filters.school ? `School: ${filters.school}` : 'All Schools',
    filters.studentClass ? `Class ${filters.studentClass}` : 'All Classes',
    filters.search ? `Search: ${String(req.query.search).slice(0, 100)}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const body =
    format === 'xlsx'
      ? await excelReport(columns, rows, 'Admit Card Roster')
      : format === 'pdf'
        ? await pdfReport(columns, rows, 'Shree Olympiad 2027 - Admit Card Roster', summary)
        : '\uFEFF' + [columns, ...rows].map((row) => row.map(safeCsv).join(',')).join('\r\n');

  const suffix = filters.school ? `-${filters.school.toLowerCase()}` : '';
  res
    .set('Cache-Control', 'private, no-store')
    .attachment(`shree-admit-cards${suffix}.${format}`)
    .type(
      format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : format === 'pdf'
          ? 'application/pdf'
          : 'text/csv'
    )
    .send(body);
}
