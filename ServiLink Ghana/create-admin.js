require("dotenv").config();
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const Database = require("../lib/database");

const dbPath = process.env.DB_FILE || path.join(__dirname, "..", "data", "servilink.sqlite");
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

async function main() {
  const db = await Database.open(dbPath);
  db.exec(`CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`);

  const name = process.env.ADMIN_NAME || "Platform Administrator";
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD in your .env file first.");
  if (password.length < 12) throw new Error("Use an administrator password of at least 12 characters.");

  const hash = bcrypt.hashSync(password, 12);
  const existing = db.prepare("SELECT id FROM admins WHERE email = ?").get(email);
  if (existing) {
    db.prepare("UPDATE admins SET name = ?, password_hash = ?, active = 1 WHERE id = ?").run(name, hash, existing.id);
    console.log("Administrator password updated.");
  } else {
    db.prepare("INSERT INTO admins(name, email, password_hash) VALUES(?, ?, ?)").run(name, email, hash);
    console.log("Administrator created successfully.");
  }
}

main().catch(error => {
  console.error("Could not create administrator:", error.message);
  process.exitCode = 1;
});
