// server.js
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const warehousesRoutes = require('./routes/warehouses');

const app = express();

// Разрешаем запросы с фронтенда (например, Vite на порту 5173)
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());
app.use('/uploads', express.static('uploads')); // Раздача загруженных фото складов

app.use('/api/auth', authRoutes);
app.use('/api/warehouses', warehousesRoutes);
const path = require('path');

const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDistPath));

// Отдаём index.html для клиентских маршрутов, не задевая /api и /uploads
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/uploads')) {
    return res.sendFile(path.join(clientDistPath, 'index.html'));
  }
  return next();
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Сервер «Склад+» запущен на порту ${PORT}`);
});