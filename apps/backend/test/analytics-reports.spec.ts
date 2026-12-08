import { describe, expect, it } from 'vitest';
import { AnalyticsService } from '../src/analytics/analytics.service';
import { ReportsService } from '../src/reports/reports.service';

describe('Phase 7 Analytics Calculations & CSV/XLSX/PDF Exports', () => {
  const analytics = new AnalyticsService({} as never);
  const reports = new ReportsService();

  it('never counts failed or unprocessed queued records as delivered in deliveryRate', () => {
    const rates = analytics.computeRates({
      queued: 100, // unprocessed must be excluded from attempted denominator
      submitted: 10,
      sent: 10,
      delivered: 50,
      read: 20,
      failed: 5,
      bounced: 5,
      complained: 0,
      replied: 0,
    });

    // deliveredTotal = 50 + 20 + 0 = 70
    // attemptedTotal = 10 + 10 + 70 + 5 + 5 = 100
    expect(rates.deliveredTotal).toBe(70);
    expect(rates.attemptedTotal).toBe(100);
    expect(rates.deliveryRate).toBe(70);
    expect(rates.bounceRate).toBe(5);
  });

  it('exports real CSV, XLSX, and PDF buffers without errors', async () => {
    const sample = {
      title: 'Radhix Campaign Report',
      subtitle: 'Last 30 days',
      columns: [
        { key: 'name', header: 'Campaign' },
        { key: 'totalInr', header: 'Cost INR' },
      ],
      rows: [{ name: 'Q1 CRM Offer', totalInr: 1250 }],
    };

    const csv = await reports.generateExport('csv', sample);
    expect(csv.buffer.toString('utf8')).toContain('Q1 CRM Offer');

    const xlsx = await reports.generateExport('xlsx', sample);
    expect(xlsx.buffer.length).toBeGreaterThan(1000);

    const pdf = await reports.generateExport('pdf', sample);
    expect(pdf.buffer.toString('utf8', 0, 5)).toBe('%PDF-');
  });
});
