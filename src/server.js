require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

async function ensureSchema() {
  const sqlPath = path.join(__dirname, '..', 'base de datos julio prestamo.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  await pool.query(sql);
}

async function readAuthFromDb() {
  const [rolesRes, rpRes, usersRes, logsRes] = await Promise.all([
    pool.query('SELECT id, name, description, color, is_system FROM roles ORDER BY id'),
    pool.query('SELECT role_id, permission_key FROM role_permissions'),
    pool.query('SELECT id, full_name, username, email, password_hash, role_id, status, created_at, last_login FROM users ORDER BY id'),
    pool.query('SELECT id, user_id, username, action, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 200')
  ]);

  const permsByRole = {};
  for (const row of rpRes.rows) {
    if (!permsByRole[row.role_id]) permsByRole[row.role_id] = [];
    permsByRole[row.role_id].push(row.permission_key);
  }

  return {
    roles: rolesRes.rows.map(r => ({
      id: r.id,
      name: r.name,
      description: r.description,
      color: r.color,
      isSystem: r.is_system,
      permissions: permsByRole[r.id] || []
    })),
    users: usersRes.rows.map(u => ({
      id: u.id,
      fullName: u.full_name,
      username: u.username,
      email: u.email,
      passwordHash: u.password_hash,
      roleId: u.role_id,
      status: u.status,
      createdAt: u.created_at,
      lastLogin: u.last_login
    })),
    auditLogs: logsRes.rows.map(l => ({
      id: l.id,
      userId: l.user_id,
      username: l.username,
      action: l.action,
      details: l.details,
      timestamp: l.created_at
    }))
  };
}

async function readLedgerFromDb() {
  const [cfgRes, pmRes, bRes, lRes, iRes, pRes] = await Promise.all([
    pool.query('SELECT app_name, currency, admin_name FROM app_config WHERE id = 1'),
    pool.query('SELECT id, name, type, icon, details, is_default FROM payment_methods ORDER BY id'),
    pool.query('SELECT id, full_name, cedula, phone, email, address, notes, created_at FROM borrowers ORDER BY id'),
    pool.query('SELECT id, borrower_id, principal_amount, interest_rate, total_interest, total_amount, frequency, term_count, start_date, status, notes, created_at FROM loans ORDER BY id'),
    pool.query('SELECT id, loan_id, installment_number, due_date, amount, paid_amount, late_fee, status, paid_at FROM installments ORDER BY loan_id, installment_number'),
    pool.query('SELECT id, loan_id, installment_id, borrower_id, payment_method_id, amount, late_fee, reference, notes, paid_at FROM payments_history ORDER BY paid_at DESC')
  ]);

  const instByLoan = {};
  for (const inst of iRes.rows) {
    if (!instByLoan[inst.loan_id]) instByLoan[inst.loan_id] = [];
    instByLoan[inst.loan_id].push({
      id: inst.id,
      number: inst.installment_number,
      dueDate: inst.due_date ? inst.due_date.toISOString().split('T')[0] : null,
      amount: Number(inst.amount),
      paidAmount: Number(inst.paid_amount),
      lateFee: Number(inst.late_fee),
      status: inst.status,
      paidAt: inst.paid_at
    });
  }

  const cfg = cfgRes.rows[0] || {};
  const borrowerNameById = {};
  for (const b of bRes.rows) {
    borrowerNameById[b.id] = b.full_name;
  }

  return {
    config: {
      appName: cfg.app_name || 'Julio Préstamos',
      currency: cfg.currency || 'RD$',
      adminName: cfg.admin_name || 'Julio'
    },
    paymentMethods: pmRes.rows.map(pm => ({
      id: pm.id,
      name: pm.name,
      type: pm.type,
      icon: pm.icon,
      details: pm.details,
      isDefault: pm.is_default
    })),
    borrowers: bRes.rows.map(b => ({
      id: b.id,
      fullName: b.full_name,
      name: b.full_name,
      cedula: b.cedula,
      phone: b.phone,
      email: b.email,
      address: b.address,
      notes: b.notes,
      createdAt: b.created_at
    })),
    loans: lRes.rows.map(l => ({
      id: l.id,
      borrowerId: l.borrower_id,
      borrowerName: borrowerNameById[l.borrower_id] || 'Cliente',
      principalAmount: Number(l.principal_amount),
      interestRate: Number(l.interest_rate),
      totalInterest: Number(l.total_interest),
      totalAmount: Number(l.total_amount),
      frequency: l.frequency,
      termCount: l.term_count,
      startDate: l.start_date ? l.start_date.toISOString().split('T')[0] : null,
      status: l.status,
      notes: l.notes,
      createdAt: l.created_at,
      installments: instByLoan[l.id] || []
    })),
    paymentsHistory: pRes.rows.map(p => ({
      id: p.id,
      loanId: p.loan_id,
      installmentId: p.installment_id,
      borrowerId: p.borrower_id,
      paymentMethodId: p.payment_method_id,
      amount: Number(p.amount),
      lateFee: Number(p.late_fee),
      reference: p.reference,
      notes: p.notes,
      date: p.paid_at
    }))
  };
}

async function syncAuthTables(client, data) {
  if (!data || typeof data !== 'object') return;
  for (const r of (data.roles || [])) {
    await client.query(
      `INSERT INTO roles (id, name, description, color, is_system)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, color = EXCLUDED.color`,
      [r.id, r.name || r.id, r.description || '', r.color || 'emerald', Boolean(r.isSystem)]
    );
  }
  for (const u of (data.users || [])) {
    await client.query(
      `INSERT INTO users (id, full_name, username, email, password_hash, role_id, status, created_at, last_login)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8::timestamptz, NOW()), $9::timestamptz)
       ON CONFLICT (id) DO UPDATE SET
         full_name = EXCLUDED.full_name, username = EXCLUDED.username, email = EXCLUDED.email,
         password_hash = EXCLUDED.password_hash, role_id = EXCLUDED.role_id, status = EXCLUDED.status, last_login = EXCLUDED.last_login`,
      [u.id, u.fullName || u.username, u.username, u.email || '', u.passwordHash || '', u.roleId || 'role_admin', u.status || 'activo', u.createdAt || null, u.lastLogin || null]
    );
  }
  for (const log of (data.auditLogs || []).slice(0, 200)) {
    await client.query(
      `INSERT INTO audit_logs (id, user_id, username, action, details, created_at)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [log.id || `LOG-${Date.now()}-${Math.random()}`, log.userId || null, log.username || '', log.action || 'evento', log.details || '', log.timestamp || log.createdAt || null]
    );
  }
}

async function syncLedgerTables(client, data) {
  if (!data || typeof data !== 'object') return;
  if (data.config) {
    await client.query(
      `INSERT INTO app_config (id, app_name, currency, admin_name, updated_at)
       VALUES (1, $1, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE SET app_name = EXCLUDED.app_name, currency = EXCLUDED.currency, admin_name = EXCLUDED.admin_name, updated_at = NOW()`,
      [data.config.appName || 'Julio Préstamos', data.config.currency || 'RD$', data.config.adminName || 'Julio']
    );
  }
  for (const pm of (data.paymentMethods || [])) {
    await client.query(
      `INSERT INTO payment_methods (id, name, type, icon, details, is_default)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, type = EXCLUDED.type, icon = EXCLUDED.icon, details = EXCLUDED.details, is_default = EXCLUDED.is_default`,
      [pm.id, pm.name, pm.type || 'efectivo', pm.icon || '', pm.details || '', Boolean(pm.isDefault)]
    );
  }
  for (const b of (data.borrowers || [])) {
    await client.query(
      `INSERT INTO borrowers (id, full_name, cedula, phone, email, address, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, cedula = EXCLUDED.cedula, phone = EXCLUDED.phone, email = EXCLUDED.email, address = EXCLUDED.address, notes = EXCLUDED.notes`,
      [b.id, b.fullName || b.name || 'Cliente', b.cedula || '', b.phone || '', b.email || '', b.address || '', b.notes || '']
    );
  }
  for (const l of (data.loans || [])) {
    await client.query(
      `INSERT INTO loans (id, borrower_id, principal_amount, interest_rate, total_interest, total_amount, frequency, term_count, start_date, status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11)
       ON CONFLICT (id) DO UPDATE SET principal_amount = EXCLUDED.principal_amount, interest_rate = EXCLUDED.interest_rate, total_interest = EXCLUDED.total_interest, total_amount = EXCLUDED.total_amount, status = EXCLUDED.status, notes = EXCLUDED.notes`,
      [l.id, l.borrowerId, Number(l.principalAmount) || 0, Number(l.interestRate) || 0, Number(l.totalInterest) || 0, Number(l.totalAmount) || 0, l.frequency || '', Number(l.termCount) || 1, l.startDate || null, l.status || 'activo', l.notes || '']
    );
    for (const inst of (l.installments || [])) {
      await client.query(
        `INSERT INTO installments (id, loan_id, installment_number, due_date, amount, paid_amount, late_fee, status, paid_at)
         VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9::timestamptz)
         ON CONFLICT (id) DO UPDATE SET paid_amount = EXCLUDED.paid_amount, late_fee = EXCLUDED.late_fee, status = EXCLUDED.status, paid_at = EXCLUDED.paid_at`,
        [inst.id, l.id, Number(inst.number) || 1, inst.dueDate || null, Number(inst.amount) || 0, Number(inst.paidAmount) || 0, Number(inst.lateFee) || 0, inst.status || 'pendiente', inst.paidAt || null]
      );
    }
  }
  for (const p of (data.paymentsHistory || [])) {
    await client.query(
      `INSERT INTO payments_history (id, loan_id, installment_id, borrower_id, payment_method_id, amount, late_fee, reference, notes, paid_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::timestamptz, NOW()))
       ON CONFLICT (id) DO NOTHING`,
      [p.id, p.loanId || null, p.installmentId || null, p.borrowerId || null, p.paymentMethodId || null, Number(p.amount) || 0, Number(p.lateFee) || 0, p.reference || '', p.notes || '', p.date || p.paidAt || null]
    );
  }
}

app.use(express.json({ limit: '25mb' }));
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'disconnected', error: err.message });
  }
});

app.get('/api/data/:key', async (req, res) => {
  const { key } = req.params;
  if (!['ledger', 'auth'].includes(key)) {
    return res.status(400).json({ error: 'Invalid state key' });
  }
  try {
    const data = key === 'auth' ? await readAuthFromDb() : await readLedgerFromDb();
    res.json({ key, data });
  } catch (err) {
    console.error(`Error reading ${key}:`, err.message);
    res.status(500).json({ error: 'Database read error' });
  }
});

app.put('/api/data/:key', async (req, res) => {
  const { key } = req.params;
  if (!['ledger', 'auth'].includes(key)) {
    return res.status(400).json({ error: 'Invalid state key' });
  }
  const { data } = req.body || {};
  if (data === undefined) {
    return res.status(400).json({ error: 'Missing data payload' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (key === 'auth') {
      await syncAuthTables(client, data);
    } else {
      await syncLedgerTables(client, data);
    }
    await client.query('COMMIT');
    res.json({ ok: true, key });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(`Error saving ${key}:`, err.message);
    res.status(500).json({ error: 'Database write error' });
  } finally {
    client.release();
  }
});

app.use((req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

let server;
ensureSchema()
  .then(() => {
    server = app.listen(PORT, () => {
      console.log(`Julio Prestamos server running on http://localhost:${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to initialize database schema:', err.message);
    process.exit(1);
  });

async function shutdown() {
  if (server) server.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
