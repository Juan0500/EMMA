"use strict";
// Adapter mínimo a DatabaseSync de Node. Solo para prototipo Android.
// No implementa toda la API de better-sqlite3.
const { DatabaseSync } = require("node:sqlite");

class SQLiteAndroid {
  constructor(filename, options = {}) {
    this.db = new DatabaseSync(filename, {
      readOnly: Boolean(options.readonly || options.readOnly),
      timeout: Number(options.timeout || 5000)
    });
    this.open = true;
  }
  exec(sql) { return this.db.exec(sql); }
  prepare(sql) { return this.db.prepare(sql); }
  pragma(sql, options = {}) {
    const stmt = this.db.prepare("PRAGMA " + String(sql));
    const rows = stmt.all();
    return options.simple ? rows[0]?.[Object.keys(rows[0] || {})[0]] : rows;
  }
  transaction(fn) {
    if (typeof fn !== "function") throw new TypeError("transaction requiere función");
    return (...args) => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const result = fn(...args);
        this.db.exec("COMMIT");
        return result;
      } catch (err) {
        try { this.db.exec("ROLLBACK"); } catch { /* cierre o rollback previo */ }
        throw err;
      }
    };
  }
  close() {
    if (this.open) { this.db.close(); this.open = false; }
  }
}
class SQLiteWindows extends (process.platform === "win32" ? require("better-sqlite3") : SQLiteAndroid) {
  constructor(filename, options = {}) {
    const { readOnly, ...nativeOptions } = options;
    super(filename, { ...nativeOptions, readonly: Boolean(options.readonly || readOnly) });
  }
}
module.exports = process.platform === "win32" ? SQLiteWindows : SQLiteAndroid;
