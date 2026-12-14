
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
  throw new Error("DATABASE_URL and SESSION_SECRET are required.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

app.use(express.json());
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
    maxAge: 24 * 60 * 60 * 1000
  }
}));

app.use(express.static(path.join(__dirname, "public")));

async function initializeDatabase() {
  await pool.query("SELECT NOW()");
  console.log("PostgreSQL database connected successfully.");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS members (
      id SERIAL PRIMARY KEY,
      full_name VARCHAR(120) NOT NULL,
      phone VARCHAR(20) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      referral_code VARCHAR(20) UNIQUE NOT NULL,
      referred_by INTEGER REFERENCES members(id),
      role VARCHAR(10) DEFAULT 'member',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wallets (
      member_id INTEGER PRIMARY KEY REFERENCES members(id),
      balance_pgk NUMERIC(12,2) NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      transaction_type VARCHAR(30) NOT NULL,
      amount_pgk NUMERIC(12,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      description TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS deposits (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      amount_pgk NUMERIC(12,2) NOT NULL,
      payment_reference VARCHAR(100),
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS withdrawals (
      id SERIAL PRIMARY KEY,
      member_id INTEGER REFERENCES members(id),
      amount_pgk NUMERIC(12,2) NOT NULL,
      status VARCHAR(20) DEFAULT 'pending',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function makeReferralCode() {
  return "GTG" + require("crypto").randomBytes(5).toString("hex").toUpperCase();
}

function requireLogin(req, res, next) {
  if (!req.session.memberId) {
    return res.status(401).json({
      success: false,
      message: "Please log in first."
    });
  }
  next();
}

app.get("/api/status", (req, res) => {
  res.json({
    success: true,
    platform: "Gold T G Gate",
    status: "running"
  });
});

app.post("/api/register", async (req, res) => {
  const client = await pool.connect();

  try {
    const { fullName, phone, password, referral } = req.body;

    if (!fullName || !phone || !password || password.length < 10) {
      return res.status(400).json({
        success: false,
        message: "Enter your name, phone and a password of at least 10 characters."
      });
    }

    const normalizedPhone = phone.trim().replace(/\s+/g, "");

    await client.query("BEGIN");

    let referredBy = null;

    if (referral && referral.trim()) {
      const ref = await client.query(
        "SELECT id FROM members WHERE referral_code = $1",
        [referral.trim().toUpperCase()]
      );

      if (!ref.rowCount) {
        await client.query("ROLLBACK");
        return res.status(400).json({
          success: false,
          message: "Referral code not found."
        });
      }

      referredBy = ref.rows[0].id;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const referralCode = makeReferralCode();

    const member = await client.query(
      `INSERT INTO members
       (full_name, phone, password_hash, referral_code, referred_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, full_name, phone, referral_code`,
      [fullName.trim(), normalizedPhone, passwordHash, referralCode, referredBy]
    );

    await client.query(
      "INSERT INTO wallets (member_id, balance_pgk) VALUES ($1, 0)",
      [member.rows[0].id]
    );

    await client.query("COMMIT");

    req.session.regenerate((err) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Account created, but session setup failed. Please log in."
        });
      }

      req.session.memberId = member.rows[0].id;

      res.status(201).json({
        success: true,
        message: "Account created successfully.",
        member: member.rows[0]
      });
    });

  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});

    res.status(400).json({
      success: false,
      message: error.code === "23505"
        ? "This phone number is already registered."
        : "Registration failed."
    });
  } finally {
    client.release();
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    const result = await pool.query(
      "SELECT id, full_name, phone, password_hash FROM members WHERE phone = $1",
      [String(phone || "").trim().replace(/\s+/g, "")]
    );

    if (!result.rowCount ||
        !(await bcrypt.compare(password || "", result.rows[0].password_hash))) {
      return res.status(401).json({
        success: false,
        message: "Invalid phone number or password."
      });
    }

    req.session.regenerate((err) => {
      if (err) {
        return res.status(500).json({
          success: false,
          message: "Could not create login session."
        });
      }

      req.session.memberId = result.rows[0].id;

      res.json({
        success: true,
        message: "Login successful.",
        member: {
          id: result.rows[0].id,
          full_name: result.rows[0].full_name,
          phone: result.rows[0].phone
        }
      });
    });

  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Login service unavailable."
    });
  }
});

app.get("/api/me", requireLogin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT m.id, m.full_name, m.phone, m.referral_code,
              w.balance_pgk
       FROM members m
       JOIN wallets w ON w.member_id = m.id
       WHERE m.id = $1`,
      [req.session.memberId]
    );

    if (!result.rowCount) {
      return res.status(404).json({ success: false });
    }

    res.json({ success: true, member: result.rows[0] });

  } catch (error) {
    res.status(500).json({ success: false });
  }
});

app.post("/api/logout", requireLogin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ success: true, message: "Logged out." });
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

async function start() {
  await initializeDatabase();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Gold T G Gate running on port ${PORT}`);
  });
}

start().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});
