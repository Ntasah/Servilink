const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

class DatabaseAdapter {
  constructor(SQL, filePath) {
    this.SQL = SQL;
    this.filePath = filePath;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const bytes = fs.existsSync(filePath) ? fs.readFileSync(filePath) : null;
    this.raw = bytes ? new SQL.Database(bytes) : new SQL.Database();
    this.transactionDepth = 0;
    this.raw.run('PRAGMA foreign_keys = ON');
  }
  save() {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(this.raw.export()));
    fs.renameSync(tmp, this.filePath);
  }
  exec(sql) { this.raw.exec(sql); this.save(); }
  prepare(sql) {
    const db = this;
    return {
      get(...params) {
        const stmt = db.raw.prepare(sql);
        try { stmt.bind(params); return stmt.step() ? stmt.getAsObject() : undefined; }
        finally { stmt.free(); }
      },
      all(...params) {
        const stmt = db.raw.prepare(sql), rows = [];
        try { stmt.bind(params); while (stmt.step()) rows.push(stmt.getAsObject()); return rows; }
        finally { stmt.free(); }
      },
      run(...params) {
        db.raw.run(sql, params);
        const changes = db.raw.getRowsModified();
        const result = db.raw.exec('SELECT last_insert_rowid() AS id');
        const lastInsertRowid = result.length ? result[0].values[0][0] : 0;
        if (!db.transactionDepth) db.save();
        return { changes, lastInsertRowid };
      }
    };
  }
  transaction(fn) {
    return (...args) => {
      this.raw.run('BEGIN'); this.transactionDepth++;
      try { const result = fn(...args); this.raw.run('COMMIT'); this.transactionDepth--; this.save(); return result; }
      catch (error) { this.raw.run('ROLLBACK'); this.transactionDepth--; throw error; }
    };
  }
  static async open(filePath) {
    const SQL = await initSqlJs({ locateFile: file => require.resolve(`sql.js/dist/${file}`) });
    return new DatabaseAdapter(SQL, filePath);
  }
}
module.exports = DatabaseAdapter;
