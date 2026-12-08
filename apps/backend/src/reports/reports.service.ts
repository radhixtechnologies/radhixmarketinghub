import { Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

export interface ReportTableInput {
  title: string;
  subtitle: string;
  columns: Array<{ key: string; header: string; width?: number }>;
  rows: Array<Record<string, string | number>>;
}

@Injectable()
export class ReportsService {
  async generateExport(
    format: 'csv' | 'xlsx' | 'pdf',
    report: ReportTableInput,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const slug = report.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const escapeCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
      const lines = [
        report.columns.map((c) => escapeCsv(c.header)).join(','),
        ...report.rows.map((row) =>
          report.columns.map((c) => escapeCsv(row[c.key])).join(','),
        ),
      ];
      return {
        buffer: Buffer.from(lines.join('\r\n'), 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        fileName: `${slug}-${dateStr}.csv`,
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet(report.title.slice(0, 31));
      sheet.columns = report.columns.map((c) => ({
        header: c.header,
        key: c.key,
        width: c.width || 22,
      }));
      sheet.addRows(report.rows);
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      return {
        buffer,
        mimeType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: `${slug}-${dateStr}.xlsx`,
      };
    }

    // PDF Generation using PDFKit
    const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      doc.fontSize(16).text('Radhix Technologies — Radhix Marketing Hub', { align: 'left' });
      doc.fontSize(12).text(report.title, { align: 'left' });
      doc.fontSize(9).fillColor('#6b7280').text(report.subtitle);
      doc.moveDown();

      doc.fillColor('#111827').fontSize(9);
      const headerLine = report.columns.map((c) => c.header).join('  |  ');
      doc.font('Helvetica-Bold').text(headerLine);
      doc.moveDown(0.3);
      doc.font('Helvetica');

      if (report.rows.length === 0) {
        doc.text('No records found for the selected date range.');
      } else {
        for (const row of report.rows.slice(0, 200)) {
          const line = report.columns.map((c) => String(row[c.key] ?? '')).join('  |  ');
          doc.text(line);
        }
      }

      doc.end();
    });

    return {
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      fileName: `${slug}-${dateStr}.pdf`,
    };
  }
}
