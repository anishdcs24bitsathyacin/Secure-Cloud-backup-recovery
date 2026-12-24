require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function init() {
  const { DB_HOST='localhost', DB_PORT=3306, DB_USER='root', DB_PASSWORD='', DB_NAME='secure_backup_db' } = process.env;
  let connection;
  try {
    connection = await mysql.createConnection({host:DB_HOST, port:Number(DB_PORT), user:DB_USER, password:DB_PASSWORD});
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME.replace(/`/g,'')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.changeUser({database:DB_NAME});
    await connection.query(`CREATE TABLE IF NOT EXISTS users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL, role ENUM('user','admin') NOT NULL DEFAULT 'user',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB`);
    await connection.query(`CREATE TABLE IF NOT EXISTS backup_jobs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL, name VARCHAR(150) NOT NULL,
      source_label VARCHAR(255) NOT NULL, backup_type ENUM('Full','Incremental','Differential') NOT NULL DEFAULT 'Full',
      schedule_label VARCHAR(100) NOT NULL DEFAULT 'Manual', status ENUM('Queued','Running','Completed','Failed') NOT NULL DEFAULT 'Queued',
      size_mb DECIMAL(12,2) NOT NULL DEFAULT 0, last_run DATETIME NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_backup_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_backup_user_created (user_id, created_at), INDEX idx_backup_status (status)
    ) ENGINE=InnoDB`);
    // Safe additive migration for existing installations; never drops user data.
    const ensureColumn = async (table, column, definition) => {
      const [found] = await connection.execute(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME=?`,
        [DB_NAME, table, column]
      );
      if (!found.length) await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    };
    await ensureColumn('backup_jobs','retention_days','INT UNSIGNED NOT NULL DEFAULT 30');
    await ensureColumn('backup_jobs','is_enabled','TINYINT(1) NOT NULL DEFAULT 1');
    await ensureColumn('backup_jobs','description',"VARCHAR(500) NOT NULL DEFAULT ''");
    await ensureColumn('backup_jobs','next_run_at','DATETIME NULL');
    await connection.query(`CREATE TABLE IF NOT EXISTS backup_activity (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      backup_id BIGINT UNSIGNED NULL,
      event_type VARCHAR(40) NOT NULL,
      message VARCHAR(500) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_activity_backup FOREIGN KEY (backup_id) REFERENCES backup_jobs(id) ON DELETE SET NULL,
      INDEX idx_activity_user_date (user_id, created_at)
    ) ENGINE=InnoDB`);

    await connection.query(`CREATE TABLE IF NOT EXISTS restore_requests (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL, backup_id BIGINT UNSIGNED NOT NULL,
      restore_target VARCHAR(255) NOT NULL,
      status ENUM('Requested','In Progress','Completed','Rejected') NOT NULL DEFAULT 'Requested',
      requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_restore_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_restore_backup FOREIGN KEY (backup_id) REFERENCES backup_jobs(id) ON DELETE CASCADE,
      INDEX idx_restore_user_date (user_id, requested_at)
    ) ENGINE=InnoDB`);
    const [rows] = await connection.execute('SELECT id FROM users WHERE email=?', ['admin@backup.local']);
    if (!rows.length) {
      const hash = await bcrypt.hash('ChangeMe123!', 12);
      await connection.execute('INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)',
        ['Demo Administrator','admin@backup.local',hash,'admin']);
    }
    console.log(`Database "${DB_NAME}" and tables are ready. Default demo login: admin@backup.local / ChangeMe123!`);
    console.log('Change the demo password after first login. Initialization is safe to rerun.');
  } catch (err) {
    console.error('Database initialization failed:', err.message);
    console.error('Check MySQL service, host/port, username, password, and database permissions.');
    process.exitCode = 1;
  } finally {
    if (connection) await connection.end();
  }
}
init();
