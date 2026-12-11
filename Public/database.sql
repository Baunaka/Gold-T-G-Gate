

CREATE TABLE IF NOT EXISTS members (
    id SERIAL PRIMARY KEY,
    phone VARCHAR(20) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    referral_code VARCHAR(20) UNIQUE NOT NULL,
    referred_by INTEGER REFERENCES members(id),
    role VARCHAR(10) DEFAULT 'member',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS vip_levels (
    id SERIAL PRIMARY KEY,
    level_number INTEGER UNIQUE NOT NULL,
    level_name VARCHAR(30) NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS member_vip (
    id SERIAL PRIMARY KEY,
    member_id INTEGER REFERENCES members(id),
    vip_level_id INTEGER REFERENCES vip_levels(id),
    unlocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS earning_tasks (
    id SERIAL PRIMARY KEY,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    reward_pgk NUMERIC(12,2) DEFAULT 0,
    active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS task_submissions (
    id SERIAL PRIMARY KEY,
    member_id INTEGER REFERENCES members(id),
    task_id INTEGER REFERENCES earning_tasks(id),
    status VARCHAR(20) DEFAULT 'pending',
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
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
