// Daily Booking Report (admin: every branch or one, branch login: own branch only)
import { Router } from 'express';
import { ReportError, dailyExcel, dailyFileName, dailyReport } from './daily-report.service.js';

export const dailyReportRouter = Router();

const run = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (!(err instanceof ReportError)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};

// GET /api/daily-report?date=&branchId=&type=&find=  ->  { date, branch, rows, totals }
dailyReportRouter.get('/', run(async (req, res) => res.json(await dailyReport(req.query, req.user))));

// GET /api/daily-report/excel?(same)  ->  .xlsx file
dailyReportRouter.get('/excel', run(async (req, res) => {
  const report = await dailyReport(req.query, req.user);
  res.attachment(dailyFileName(report.date, report.branch));
  res.send(await dailyExcel(report));
}));
