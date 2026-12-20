// GSTR-1 return register (admin: every branch, branch login: own branch only)
import { Router } from 'express';
import { Gstr1Error, gstr1, gstr1Excel } from './gstr1.service.js';

export const gstr1Router = Router();

const load = async (req, res, next) => {
  try {
    req.register = await gstr1({ from: String(req.query.from || ''), to: String(req.query.to || '') }, req.user);
  } catch (err) {
    if (!(err instanceof Gstr1Error)) throw err;
    return res.status(400).json({ error: err.message });
  }
  next();
};

// GET /api/gstr1?from=2026-12-01&to=2026-12-31
gstr1Router.get('/', load, (req, res) => {
  const { dockets: _onlyInExcel, ...register } = req.register;
  res.json(register);
});

// GET /api/gstr1/excel?from=&to=  ->  .xlsx file
gstr1Router.get('/excel', load, async (req, res) => {
  res.attachment(`GSTR1-Register-${req.register.from}-to-${req.register.to}.xlsx`);
  res.send(await gstr1Excel(req.register));
});
