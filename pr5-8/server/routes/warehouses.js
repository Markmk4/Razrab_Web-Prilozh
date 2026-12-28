const express = require('express');
const router = express.Router();
const db = require('../db');
const authMiddleware = require('../middleware/authMiddleware');

/**
 * Преобразует строку из таблицы warehouses (snake_case)
 * в объект формата React-клиента (camelCase + вложенные coords и features).
 */
function mapRowToWarehouse(row) {
  return {
    id: row.id,
    title: row.title,
    warehouseClass: row.warehouse_class,
    address: row.address,
    coords: [row.latitude, row.longitude],
    area: row.area,
    pricePerMonth: row.price_per_month,
    features: {
      heating: row.heating,
      ramp: row.ramp,
      security: row.security
    },
    phone: row.phone,
    email: row.email,
    description: row.description,
    photoUrl: row.photo_url
  };
}

/**
 * GET /api/warehouses
 * Поддерживает query-параметры: q, warehouseClass, maxPrice, minArea, heating, ramp, security
 */
router.get('/', async (req, res) => {
  try {
    const {
      q,
      warehouseClass,
      maxPrice,
      minArea,
      heating,
      ramp,
      security
    } = req.query;

    const conditions = []; // Массив SQL-условий для блока WHERE
    const values = [];     // Значения подстановочных параметров $1, $2...

    // 1. Полнотекстовый регистронезависимый поиск (ILIKE — специфичный оператор PostgreSQL)
    if (q && q.trim() !== '') {
      values.push(`%${q.trim()}%`);
      const idx = values.length;
      conditions.push(`(title ILIKE $${idx} OR address ILIKE $${idx} OR description ILIKE $${idx})`);
    }

    // 2. Фильтр по классу склада (A, B, C)
    if (warehouseClass && warehouseClass !== 'ALL') {
      values.push(warehouseClass);
      conditions.push(`warehouse_class = $${values.length}`);
    }

    // 3. Максимальная арендная ставка
    if (maxPrice) {
      values.push(Number(maxPrice));
      conditions.push(`price_per_month <= $${values.length}`);
    }

    // 4. Минимальная площадь
    if (minArea) {
      values.push(Number(minArea));
      conditions.push(`area >= $${values.length}`);
    }

    // 5. Булевы фильтры оснащения
    if (heating === 'true') conditions.push('heating = TRUE');
    if (ramp === 'true') conditions.push('ramp = TRUE');
    if (security === 'true') conditions.push('security = TRUE');

    // Собираем итоговый SQL-запрос
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT * FROM warehouses
      ${whereClause}
      ORDER BY created_at DESC;
    `;

    const result = await db.query(sql, values);
    res.json(result.rows.map(mapRowToWarehouse));
  } catch (error) {
    console.error('Ошибка при получении списка складов:', error);
    res.status(500).json({ message: 'Ошибка сервера при загрузке складов' });
  }
});

/**
 * POST /api/warehouses
 * Добавление нового склада в базу данных
 */
router.post('/', authMiddleware, async (req, res) => {
  try {
    const {
      title,
      warehouseClass = 'B',
      address,
      coords, // ожидается массив [latitude, longitude]
      area = 100,
      pricePerMonth = 0,
      features = {},
      phone,
      email,
      description = '',
      photoUrl = null
    } = req.body;

    if (!title || !address || !Array.isArray(coords) || coords.length !== 2) {
      return res.status(400).json({ message: 'Не заполнены обязательные поля или координаты' });
    }

    const sql = `
      INSERT INTO warehouses (
        owner_id, title, warehouse_class, address,
        latitude, longitude, area, price_per_month,
        heating, ramp, security, phone, email, description, photo_url
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING *;
    `;

    const values = [
      req.user.id,
      title.trim(),
      warehouseClass,
      address.trim(),
      coords[0],
      coords[1],
      Number(area),
      Number(pricePerMonth),
      Boolean(features.heating),
      Boolean(features.ramp),
      Boolean(features.security),
      phone || '+7 (999) 000-00-00',
      email || req.user.email,
      description,
      photoUrl
    ];

    const result = await db.query(sql, values);
    res.status(201).json(mapRowToWarehouse(result.rows[0]));
  } catch (error) {
    console.error('Ошибка при добавлении склада:', error);
    res.status(500).json({ message: 'Не удалось сохранить склад' });
  }
});

/**
 * DELETE /api/warehouses/:id
 * Удаление склада из базы данных
 */
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const warehouseId = Number(req.params.id);

    // Удаляем запись только если она принадлежит текущему авторизованному пользователю
    const result = await db.query(
      'DELETE FROM warehouses WHERE id = $1 AND owner_id = $2 RETURNING id;',
      [warehouseId, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Склад не найден или нет прав на удаление' });
    }

    res.json({ deletedId: warehouseId });
  } catch (error) {
    console.error('Ошибка при удалении склада:', error);
    res.status(500).json({ message: 'Ошибка сервера при удалении' });
  }
});

module.exports = router;