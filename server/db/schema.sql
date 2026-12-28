-- Таблица пользователей (обслуживает страницы регистрации и авторизации)
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Таблица складов (обслуживает поиск, карту и карточку объявления)
CREATE TABLE warehouses (
    id SERIAL PRIMARY KEY,
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    warehouse_class CHAR(1) NOT NULL CHECK (warehouse_class IN ('A', 'B', 'C')),
    address TEXT NOT NULL,
    
    -- Координаты для отображения маркеров на карте Leaflet
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    
    -- Числовые и логические характеристики для фильтрации
    area INTEGER NOT NULL CHECK (area > 0),
    price_per_month INTEGER NOT NULL CHECK (price_per_month >= 0),
    heating BOOLEAN NOT NULL DEFAULT FALSE,
    ramp BOOLEAN NOT NULL DEFAULT FALSE,
    security BOOLEAN NOT NULL DEFAULT FALSE,
    
    -- Контактные данные, описание и ссылка на фото для страницы объявления
    phone VARCHAR(50) NOT NULL,
    email VARCHAR(255) NOT NULL,
    description TEXT,
    photo_url TEXT,
    
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Индексы для ускорения частых запросов фильтрации
CREATE INDEX idx_warehouses_class ON warehouses (warehouse_class);
CREATE INDEX idx_warehouses_price ON warehouses (price_per_month);
CREATE INDEX idx_warehouses_area ON warehouses (area);