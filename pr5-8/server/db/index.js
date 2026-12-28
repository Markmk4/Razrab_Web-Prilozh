const { Pool } = require('pg');
require('dotenv').config();

// Используем пул соединений (Pool), чтобы не открывать новое TCP-соединение
// к PostgreSQL на каждый HTTP-запрос от клиента
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME || 'sklad_plus',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD
});

module.exports = {
  query: (text, params) => pool.query(text, params)
};