
const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const { Pool } = require("pg");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);

const app = express();
app.set("trust proxy", 1);

const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL || !process.env.SESSION_SECRET) {
  console.error("DATABASE_URL and SESSION_SECRET must be configured.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.use(session({
  store: new PgSession({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: true
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, "public")));

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS members (
      id SERIAL PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      phone VARCHAR(30) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(20) DEFAULT 'member',
      referral_code VARCHAR(30) UNIQUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE members
    ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'member';

    ALTER TABLE members
    ADD COLUMN IF NOT EXISTS referral_code VARCHAR(30);

    CREATE TABLE IF NOT EXISTS wallets (
      member_id INTEGER PRIMARY KEY REFERENCES members(id),
      balance NUMERIC(12,2) DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      transaction_type VARCHAR(40) NOT NULL,
      amount NUMERIC(12,2) NOT NULL,
      description TEXT,
      status VARCHAR(30) DEFAULT 'demo',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      description TEXT NOT NULL,
      reward NUMERIC(12,2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS task_submissions (
      id SERIAL PRIMARY KEY,
      task_id INTEGER REFERENCES tasks(id),
      member_id INTEGER REFERENCES members(id),
      proof TEXT NOT NULL,
      status VARCHAR(30) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      message TEXT NOT NULL,
      is_read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      subject VARCHAR(160) NOT NULL,
      message TEXT NOT NULL,
      status VARCHAR(30) DEFAULT 'open',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS advertiser_campaigns (
      id SERIAL PRIMARY KEY,
      business_name VARCHAR(160) NOT NULL,
      title VARCHAR(160) NOT NULL,
      description TEXT NOT NULL,
      budget NUMERIC(12,2) DEFAULT 0,
      destination_url TEXT,
      status VARCHAR(30) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS affiliate_campaigns (
      id SERIAL PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      description TEXT,
      destination_url TEXT,
      commission_rate NUMERIC(8,2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS affiliate_links (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      campaign_id INTEGER REFERENCES affiliate_campaigns(id),
      code VARCHAR(50) UNIQUE NOT NULL,
      clicks INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS affiliate_sales (
      id SERIAL PRIMARY KEY,
      link_id INTEGER REFERENCES affiliate_links(id),
      sale_amount NUMERIC(12,2) DEFAULT 0,
      commission NUMERIC(12,2) DEFAULT 0,
      status VARCHAR(30) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      amount NUMERIC(12,2) NOT NULL,
      status VARCHAR(30) DEFAULT 'demo',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS member_memberships (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      vip_level INTEGER NOT NULL,
      status VARCHAR(30) DEFAULT 'inactive',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await pool.query(`
  ALTER TABLE public.wallets
  ADD COLUMN IF NOT EXISTS balance NUMERIC(12,2) NOT NULL DEFAULT 0
`);
  const adminPhone = process.env.ADMIN_PHONE;

if (adminPhone) {
  await pool.query(
    `UPDATE members
     SET role = 'admin'
     WHERE phone = $1`,
    [adminPhone.trim()]
  );
  console.log("Administrator account checked.");
}
  console.log("Database tables initialized.");
}

function requireLogin(req, res, next) {
  if (!req.session.memberId) {
    return res.status(401).json({ error: "Please log in first." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.memberId || req.session.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }
  next();
}

function makeReferralCode() {
  return "GTG" + Math.random().toString(36).substring(2, 9).toUpperCase();
}

app.get("/api/status", (req, res) => {
  res.json({ status: "online", app: "Gold T G Gate" });
});

app.post("/api/register", async (req, res) => {
  try {
    const { full_name, phone, password } = req.body;

    if (!full_name || !phone || !password || password.length < 8) {
      return res.status(400).json({
        error: "Enter your name, phone and a password of at least 8 characters."
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const referralCode = makeReferralCode();

    const result = await pool.query(
      `INSERT INTO members
       (full_name, phone, password_hash, referral_code)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, phone, role, referral_code`,
      [full_name.trim(), phone.trim(), passwordHash, referralCode]
    );

    const member = result.rows[0];

    await pool.query(
      "INSERT INTO wallets (member_id, balance) VALUES ($1, 0)",
      [member.id]
    );

    req.session.memberId = member.id;
    req.session.role = member.role;

    res.status(201).json({ message: "Account created.", member });
  } catch (error) {
    console.error("Registration error:", error);
    res.status(400).json({ error: "Registration failed. Check whether the phone number is already registered." });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    const result = await pool.query(
      "SELECT * FROM members WHERE phone = $1",
      [phone]
    );

    if (!result.rows.length) {
      return res.status(401).json({ error: "Invalid phone or password." });
    }

    const member = result.rows[0];
    const valid = await bcrypt.compare(password, member.password_hash);

    if (!valid) {
      return res.status(401).json({ error: "Invalid phone or password." });
    }

    req.session.memberId = member.id;
    req.session.role = member.role || "member";

    res.json({
      message: "Login successful.",
      member: {
        id: member.id,
        full_name: member.full_name,
        phone: member.phone,
        role: member.role,
        referral_code: member.referral_code
      }
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: "Login failed." });
  }
});

app.get("/api/me", requireLogin, async (req, res) => {
  const result = await pool.query(
    `SELECT id, full_name, phone, role, referral_code
     FROM members WHERE id = $1`,
    [req.session.memberId]
  );

  if (!result.rows.length) {
    return res.status(404).json({ error: "Member not found." });
  }

  res.json({ member: result.rows[0] });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => {
    res.json({ message: "Logged out." });
  });
});

// WALLET
app.get("/api/wallet", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT balance FROM wallets WHERE member_id = $1",
      [req.session.memberId]
    );

    res.json({
      balance: Number(result.rows[0]?.balance ?? 0),
      currency: "PGK"
    });

  } catch (error) {
    console.error("WALLET DATABASE ERROR:", error);

    res.status(500).json({
      error: "Could not load wallet.",
      details: error.message
    });
  }
});

// TRANSACTION HISTORY
app.get("/api/transactions", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM wallet_transactions
       WHERE member_id = $1 ORDER BY created_at DESC`,
      [req.session.memberId]
    );
    res.json({ transactions: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load transactions." });
  }
});

// DEMO WITHDRAWAL REQUEST
app.post("/api/withdrawals", requireLogin, async (req, res) => {
  try {
    const amount = Number(req.body.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "Enter a valid amount." });
    }

    const wallet = await pool.query(
      "SELECT balance FROM wallets WHERE member_id = $1",
      [req.session.memberId]
    );

    if (!wallet.rows.length || Number(wallet.rows[0].balance) < amount) {
      return res.status(400).json({ error: "Insufficient wallet balance." });
    }

    const result = await pool.query(
      `INSERT INTO withdrawals (member_id, amount, status)
       VALUES ($1, $2, 'demo')
       RETURNING *`,
      [req.session.memberId, amount]
    );

    res.status(201).json({
      message: "Demo withdrawal request recorded. No money has been transferred.",
      withdrawal: result.rows[0]
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Withdrawal request failed." });
  }
});

// VIP MEMBERSHIP INFORMATION
app.get("/api/vip", requireLogin, async (req, res) => {
  const plans = [
    { level: 1, price: 50 },
    { level: 2, price: 150 },
    { level: 3, price: 300 },
    { level: 4, price: 500 },
    { level: 5, price: 1000 },
    { level: 6, price: 1500 },
    { level: 7, price: 2000 },
    { level: 8, price: 3000 },
    { level: 9, price: 5000 },
    { level: 10, price: 10000 }
  ];

  const result = await pool.query(
    `SELECT vip_level, status FROM member_memberships
     WHERE member_id = $1 ORDER BY created_at DESC`,
    [req.session.memberId]
  );

  res.json({
    plans,
    memberships: result.rows,
    note: "Prices are display information only. No payment or earnings are promised."
  });
});

// REFERRAL INFORMATION - NO RECRUITMENT PAYMENTS
app.get("/api/referrals", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT referral_code FROM members WHERE id = $1`,
      [req.session.memberId]
    );

    const count = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM members WHERE id != $1
       AND referral_code = $2`,
      [req.session.memberId, result.rows[0]?.referral_code]
    );

    res.json({
      referral_code: result.rows[0]?.referral_code,
      invited_members: count.rows[0].total,
      message: "Referral tracking only. No payment for recruitment."
    });
  } catch (error) {
    res.status(500).json({ error: "Could not load referrals." });
  }
});

// AVAILABLE TASKS
app.get("/api/tasks", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM tasks WHERE status = 'active'
       ORDER BY created_at DESC`
    );
    res.json({ tasks: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load tasks." });
  }
});

// SUBMIT TASK PROOF
app.post("/api/tasks/:id/submit", requireLogin, async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    const proof = String(req.body.proof || "").trim();

    if (!Number.isInteger(taskId) || !proof) {
      return res.status(400).json({ error: "Task ID and proof are required." });
    }

    const task = await pool.query(
      "SELECT id FROM tasks WHERE id = $1 AND status = 'active'",
      [taskId]
    );

    if (!task.rows.length) {
      return res.status(404).json({ error: "Task not found or inactive." });
    }

    const result = await pool.query(
      `INSERT INTO task_submissions (task_id, member_id, proof)
       VALUES ($1, $2, $3) RETURNING *`,
      [taskId, req.session.memberId, proof]
    );

    res.status(201).json({
      message: "Proof submitted for review.",
      submission: result.rows[0]
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not submit task." });
  }
});

// AFFILIATE CAMPAIGNS
app.get("/api/affiliate/campaigns", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT * FROM affiliate_campaigns
       WHERE status = 'active' ORDER BY created_at DESC`
    );
    res.json({ campaigns: result.rows });
  } catch (error) {
    res.status(500).json({ error: "Could not load affiliate campaigns." });
  }
});

// CREATE PERSONAL AFFILIATE LINK
app.post("/api/affiliate/campaigns/:id/link", requireLogin, async (req, res) => {
  try {
    const campaignId = Number(req.params.id);

    const campaign = await pool.query(
      `SELECT id FROM affiliate_campaigns
       WHERE id = $1 AND status = 'active'`,
      [campaignId]
    );

    if (!campaign.rows.length) {
      return res.status(404).json({ error: "Campaign not found." });
    }

    const existing = await pool.query(
      `SELECT * FROM affiliate_links
       WHERE member_id = $1 AND campaign_id = $2`,
      [req.session.memberId, campaignId]
    );

    if (existing.rows.length) {
      return res.json({ link: existing.rows[0] });
    }

    const code = makeReferralCode();

    const result = await pool.query(
      `INSERT INTO affiliate_links
       (member_id, campaign_id, code)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.session.memberId, campaignId, code]
    );

    res.status(201).json({ link: result.rows[0] });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Could not create affiliate link." });
  }
});

// AFFILIATE SUMMARY
app.get("/api/affiliate/summary", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         COUNT(DISTINCT l.id)::int AS links,
         COALESCE(SUM(l.clicks), 0)::int AS clicks,
         COALESCE(SUM(s.commission) FILTER
           (WHERE s.status = 'verified'), 0) AS verified_commission
       FROM affiliate_links l
       LEFT JOIN affiliate_sales s ON s.link_id = l.id
       WHERE l.member_id = $1`,
      [req.session.memberId]
    );

    res.json({ summary: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: "Could not load affiliate summary." });
  }
});

// AFFILIATE LINK TRACKING
app.get("/go/:code", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT l.id, c.destination_url
       FROM affiliate_links l
       JOIN affiliate_campaigns c ON c.id = l.campaign_id
       WHERE l.code = $1 AND c.status = 'active'`,
      [req.params.code]
    );

    if (!result.rows.length) {
      return res.status(404).send("Affiliate link not found.");
    }

    const link = result.rows[0];

    await pool.query(
      "UPDATE affiliate_links SET clicks = clicks + 1 WHERE id = $1",
      [link.id]
    );

    if (!link.destination_url ||
        !link.destination_url.startsWith("https://")) {
      return res.status(400).send("Campaign destination is unavailable.");
    }

    res.redirect(link.destination_url);
  } catch (error) {
    res.status(500).send("Could not open campaign.");
  }
});

// NOTIFICATIONS
app.get("/api/notifications", requireLogin, async (req, res) => {
  const result = await pool.query(
    `SELECT * FROM notifications
     WHERE member_id = $1 ORDER BY created_at DESC`,
    [req.session.memberId]
  );
  res.json({ notifications: result.rows });
});

app.patch("/api/notifications/:id/read", requireLogin, async (req, res) => {
  await pool.query(
    `UPDATE notifications SET is_read = TRUE
     WHERE id = $1 AND member_id = $2`,
    [req.params.id, req.session.memberId]
  );
  res.json({ message: "Notification marked as read." });
});

// SUPPORT TICKETS
app.post("/api/support", requireLogin, async (req, res) => {
  try {
    const subject = String(req.body.subject || "").trim();
    const message = String(req.body.message || "").trim();

    if (!subject || !message) {
      return res.status(400).json({ error: "Subject and message are required." });
    }

    const result = await pool.query(
      `INSERT INTO support_tickets (member_id, subject, message)
       VALUES ($1, $2, $3) RETURNING *`,
      [req.session.memberId, subject, message]
    );

    res.status(201).json({
      message: "Support request submitted.",
      ticket: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({ error: "Could not submit support request." });
  }
});
    
// ADMIN OVERVIEW
app.get("/api/admin/overview", requireAdmin, async (req, res) => {
  try {
    const [members, tasks, submissions, advertisers, tickets] =
      await Promise.all([
        pool.query("SELECT COUNT(*)::int AS total FROM members"),
        pool.query("SELECT COUNT(*)::int AS total FROM tasks"),
        pool.query("SELECT COUNT(*)::int AS total FROM task_submissions"),
        pool.query("SELECT COUNT(*)::int AS total FROM advertiser_campaigns"),
        pool.query("SELECT COUNT(*)::int AS total FROM support_tickets")
      ]);

    res.json({
      members: members.rows[0].total,
      tasks: tasks.rows[0].total,
      submissions: submissions.rows[0].total,
      advertiser_campaigns: advertisers.rows[0].total,
      support_tickets: tickets.rows[0].total
    });
  } catch (error) {
    res.status(500).json({ error: "Could not load admin overview." });
  }
});

// ADMIN: CREATE TASK
app.post("/api/admin/tasks", requireAdmin, async (req, res) => {
  try {
    const { title, description, reward } = req.body;

    if (!title || !description) {
      return res.status(400).json({ error: "Title and description are required." });
    }

    const result = await pool.query(
      `INSERT INTO tasks (title, description, reward, status)
       VALUES ($1, $2, $3, 'active') RETURNING *`,
      [title, description, Number(reward) || 0]
    );

    res.status(201).json({ task: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: "Could not create task." });
  }
});

// ADMIN: VIEW ALL TASKS
app.get("/api/admin/tasks", requireAdmin, async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM tasks ORDER BY created_at DESC"
  );
  res.json({ tasks: result.rows });
});

// ADMIN: CHANGE TASK STATUS
app.patch("/api/admin/tasks/:id", requireAdmin, async (req, res) => {
  const { status } = req.body;

  if (!["active", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Invalid task status." });
  }

  const result = await pool.query(
    "UPDATE tasks SET status = $1 WHERE id = $2 RETURNING *",
    [status, req.params.id]
  );

  res.json({ task: result.rows[0] || null });
});

// ADMIN: VIEW SUBMISSIONS
app.get("/api/admin/submissions", requireAdmin, async (req, res) => {
  const result = await pool.query(
    `SELECT s.*, m.full_name, m.phone, t.title AS task_title
     FROM task_submissions s
     JOIN members m ON m.id = s.member_id
     JOIN tasks t ON t.id = s.task_id
     ORDER BY s.created_at DESC`
  );

  res.json({ submissions: result.rows });
});

// ADMIN: REVIEW SUBMISSION
app.patch("/api/admin/submissions/:id/review", requireAdmin, async (req, res) => {
  try {
    const { status } = req.body;

    if (!["approved", "rejected"].includes(status)) {
      return res.status(400).json({ error: "Choose approved or rejected." });
    }

    const result = await pool.query(
      `UPDATE task_submissions
       SET status = $1
       WHERE id = $2 AND status = 'pending'
       RETURNING *`,
      [status, req.params.id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ error: "Pending submission not found." });
    }

    const submission = result.rows[0];

    await pool.query(
      `INSERT INTO notifications (member_id, message)
       VALUES ($1, $2)`,
      [
        submission.member_id,
        `Your task submission has been ${status}.`
      ]
    );

    res.json({
      message: "Submission reviewed.",
      submission
    });
  } catch (error) {
    res.status(500).json({ error: "Could not review submission." });
  }
});

// ADVERTISER: SUBMIT CAMPAIGN
app.post("/api/advertiser/campaigns", requireLogin, async (req, res) => {
  try {
    const { business_name, title, description, budget, destination_url } = req.body;

    if (!business_name || !title || !description) {
      return res.status(400).json({ error: "Complete the campaign details." });
    }

    if (destination_url &&
        !destination_url.startsWith("https://")) {
      return res.status(400).json({ error: "Use a secure HTTPS destination." });
    }

    const result = await pool.query(
      `INSERT INTO advertiser_campaigns
       (business_name, title, description, budget, destination_url)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [
        business_name,
        title,
        description,
        Math.max(0, Number(budget) || 0),
        destination_url || null
      ]
    );

    res.status(201).json({
      message: "Campaign submitted for admin review. No advertising payment has been taken.",
      campaign: result.rows[0]
    });
  } catch (error) {
    res.status(500).json({ error: "Could not submit campaign." });
  }
});

// ADMIN: VIEW ADVERTISER CAMPAIGNS
app.get("/api/admin/advertiser-campaigns", requireAdmin, async (req, res) => {
  const result = await pool.query(
    "SELECT * FROM advertiser_campaigns ORDER BY created_at DESC"
  );
  res.json({ campaigns: result.rows });
});

// ADMIN: APPROVE OR REJECT ADVERTISER CAMPAIGN
app.patch("/api/admin/advertiser-campaigns/:id", requireAdmin, async (req, res) => {
  const { status } = req.body;

  if (!["active", "rejected", "inactive"].includes(status)) {
    return res.status(400).json({ error: "Invalid campaign status." });
  }

  const result = await pool.query(
    `UPDATE advertiser_campaigns
     SET status = $1 WHERE id = $2 RETURNING *`,
    [status, req.params.id]
  );

  res.json({ campaign: result.rows[0] || null });
});

// ADMIN: CREATE AFFILIATE CAMPAIGN
app.post("/api/admin/affiliate/campaigns", requireAdmin, async (req, res) => {
  try {
    const { title, description, destination_url, commission_rate } = req.body;

    if (!title || !description || !destination_url ||
        !destination_url.startsWith("https://")) {
      return res.status(400).json({ error: "Enter a title, description and HTTPS destination." });
    }

    const result = await pool.query(
      `INSERT INTO affiliate_campaigns
       (title, description, destination_url, commission_rate, status)
       VALUES ($1, $2, $3, $4, 'active') RETURNING *`,
      [title, description, destination_url, Math.max(0, Number(commission_rate) || 0)]
    );

    res.status(201).json({ campaign: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: "Could not create affiliate campaign." });
  }
});

// ADMIN: VIEW MEMBERS
app.get("/api/admin/members", requireAdmin, async (req, res) => {
  const result = await pool.query(
    `SELECT id, full_name, phone, role, created_at
     FROM members ORDER BY created_at DESC`
  );

  res.json({ members: result.rows });
});

// ADMIN: VIEW SUPPORT REQUESTS
app.get("/api/admin/support", requireAdmin, async (req, res) => {
  const result = await pool.query(
    `SELECT s.*, m.full_name, m.phone
     FROM support_tickets s
     JOIN members m ON m.id = s.member_id
     ORDER BY s.created_at DESC`
  );

  res.json({ tickets: result.rows });
});

// ADMIN: UPDATE SUPPORT REQUEST
app.patch("/api/admin/support/:id", requireAdmin, async (req, res) => {
  const { status } = req.body;

  if (!["open", "in_progress", "closed"].includes(status)) {
    return res.status(400).json({ error: "Invalid support status." });
  }

  const result = await pool.query(
    `UPDATE support_tickets
     SET status = $1 WHERE id = $2 RETURNING *`,
    [status, req.params.id]
  );

  res.json({ ticket: result.rows[0] || null });
});

// HOME PAGE
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ERROR HANDLER
app.use((err, req, res, next) => {
  console.error("Server error:", err);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

// START SERVER
async function startServer() {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`Gold T G Gate running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
}

startServer();
  
