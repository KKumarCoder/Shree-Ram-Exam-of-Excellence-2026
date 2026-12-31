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
export function pdfReport(columns, rows, title, summary, colWeights = null) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: 24, bottom: 24, left: 24, right: 24 },
      bufferPages: true,
    });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const marginX = 24;
    const width = doc.page.width - marginX * 2;
    const weights =
      Array.isArray(colWeights) && colWeights.length === columns.length
        ? colWeights
        : columns.map(() => 1);
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const colWidths = weights.map((w) => (width * w) / totalWeight);
    const colX = [];
    let cursorX = marginX;
    for (const cw of colWidths) {
      colX.push(cursorX);
      cursorX += cw;
    }

    const generatedAt = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    });

    const bottomLimit = doc.page.height - 34;
    let y = 0;

    const drawHeader = () => {
      // Top branded header banner
      doc.rect(marginX, 18, width, 46).fill('#0b3d57');
      doc.rect(marginX, 64, width, 3).fill('#f4d36b');

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#f4d36b')
        .text('SHREE RAM PUBLIC SCHOOL  |  KANHRA-BADHRA, CHARKHI-DADRI', marginX + 12, 26, {
          width: width - 200,
          lineBreak: false,
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(15)
        .fillColor('#ffffff')
        .text(title, marginX + 12, 38, {
          width: width - 200,
          lineBreak: false,
        });
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#dbeafe')
        .text(`Generated: ${generatedAt} IST`, marginX + width - 185, 29, {
          width: 173,
          align: 'right',
          lineBreak: false,
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#ffffff')
        .text(`${rows.length} Record${rows.length === 1 ? '' : 's'}`, marginX + width - 185, 43, {
          width: 173,
          align: 'right',
          lineBreak: false,
        });

      // Summary bar
      doc.rect(marginX, 67, width, 18).fill('#f1f5f9');
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#334155')
        .text(summary, marginX + 10, 72, {
          width: width - 20,
          lineBreak: false,
          ellipsis: true,
        });

      // Table column header
      y = 92;
      doc.rect(marginX, y, width, 22).fill('#103B54');
      columns.forEach((column, i) => {
        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor('#ffffff')
          .text(column, colX[i] + 5, y + 7, {
            width: colWidths[i] - 10,
            lineBreak: false,
            ellipsis: true,
          });
        if (i > 0) {
          doc
            .moveTo(colX[i], y)
            .lineTo(colX[i], y + 22)
            .lineWidth(0.5)
            .strokeColor('#2c5d78')
            .stroke();
        }
      });
      y += 22;
    };

    drawHeader();

    rows.forEach((row, index) => {
      doc.font('Helvetica').fontSize(7.5);
      const cells = row.map((value) => String(value ?? '').replaceAll('_', ' '));
      const rowHeight = Math.max(
        22,
        ...cells.map(
          (value, i) => doc.heightOfString(value, { width: Math.max(10, colWidths[i] - 10) }) + 10
        )
      );

      if (y + rowHeight > bottomLimit) {
        doc.addPage();
        drawHeader();
      }

      doc
        .rect(marginX, y, width, rowHeight)
        .fill(index % 2 ? '#f4f8fc' : '#ffffff');

      // Row border
      doc
        .rect(marginX, y, width, rowHeight)
        .lineWidth(0.4)
        .strokeColor('#cbd5e1')
        .stroke();

      cells.forEach((value, i) => {
        if (i > 0) {
          doc
            .moveTo(colX[i], y)
            .lineTo(colX[i], y + rowHeight)
            .lineWidth(0.35)
            .strokeColor('#e2e8f0')
            .stroke();
        }
        doc
          .font(i === 0 || i === 1 ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(7.2)
          .fillColor(i === 0 ? '#0b3d57' : '#1e293b')
          .text(value, colX[i] + 5, y + 5, {
            width: Math.max(10, colWidths[i] - 10),
          });
      });

      y += rowHeight;
    });

    if (!rows.length) {
      doc
        .rect(marginX, y, width, 34)
        .fill('#f8fafc')
        .lineWidth(0.5)
        .strokeColor('#cbd5e1')
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor('#64748b')
        .text('No records match these filters.', marginX, y + 12, {
          width,
          align: 'center',
          lineBreak: false,
        });
    }

    // Add clean Page X of Y footers without triggering auto-page-breaks
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const footerY = doc.page.height - 22;
      doc
        .moveTo(marginX, footerY - 5)
        .lineTo(marginX + width, footerY - 5)
        .lineWidth(0.5)
        .strokeColor('#cbd5e1')
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor('#64748b')
        .text('Shree Ram Public School · Official Portal Export', marginX, footerY, {
          width: width / 2,
          lineBreak: false,
        });
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor('#475569')
        .text(`Page ${i + 1} of ${range.count}`, marginX + width / 2, footerY, {
          width: width / 2,
          align: 'right',
          lineBreak: false,
        });
      doc.page.margins.bottom = prevBottom;
    }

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
