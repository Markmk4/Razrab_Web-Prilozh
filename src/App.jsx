import React, { useState, useEffect } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import './styles/sklad+_styles.css';

import { initialWarehouses } from './data/warehousesData';
import WarehouseFilters from './components/WarehouseFilters';
import WarehouseMap from './components/WarehouseMap';
import WarehouseList from './components/WarehouseList';

// Начальное состояние фильтров вынесено в константу для удобного сброса
const DEFAULT_FILTERS = {
  warehouseClass: 'ALL',
  maxPrice: '',
  minArea: '',
  heating: false,
  ramp: false,
  security: false
};

export default function App() {
  // Навигация между страницами макета ('main' | 'search' | 'details' | 'login' | 'register')
  const [activePage, setActivePage] = useState('search');

  // Основной список всех доступных складов
  const [warehouses, setWarehouses] = useState(initialWarehouses);

  // Состояние строки поиска и объекта фильтров
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  // ID склада, выбранного на карте или в списке
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);

  // Склад, открытый на странице подробной информации и контактов (аналог sklad+_messages.html)
  const [viewedWarehouse, setViewedWarehouse] = useState(initialWarehouses[0]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.append('q', searchQuery);
    if (filters.warehouseClass !== 'ALL') params.append('warehouseClass', filters.warehouseClass);
    if (filters.maxPrice) params.append('maxPrice', filters.maxPrice);
    if (filters.minArea) params.append('minArea', filters.minArea);
    if (filters.heating) params.append('heating', 'true');
    if (filters.ramp) params.append('ramp', 'true');
    if (filters.security) params.append('security', 'true');

    fetch(`http://localhost:3001/api/warehouses?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => setWarehouses(data))
      .catch((err) => console.error('Ошибка загрузки:', err));
  }, [searchQuery, filters]);

  // Сброс всех параметров поиска и выделения на карте
  const handleResetFilters = () => {
    setSearchQuery('');
    setFilters(DEFAULT_FILTERS);
    setSelectedWarehouseId(null);
  };

  // Добавление нового склада в общий список
  const handleAddWarehouse = (newWarehouse) => {
    setWarehouses((prev) => [newWarehouse, ...prev]);
    setSelectedWarehouseId(newWarehouse.id);
  };

  // Удаление склада из списка
  const handleDeleteWarehouse = (id) => {
    setWarehouses((prev) => prev.filter((item) => item.id !== id));
    if (selectedWarehouseId === id) {
      setSelectedWarehouseId(null);
    }
  };

  // Переход на страницу подробной карточки склада (фото, описание, контакты)
  const handleOpenDetails = (warehouse) => {
    setViewedWarehouse(warehouse);
    setActivePage('details');
  };

  return (
    <div className="d-flex flex-column min-vh-100 bg-light">
      {/* Единый Header (#6B9F90) */}
      <header className="site-header shadow-sm">
        <nav className="navbar navbar-expand-lg navbar-dark container py-3">
          <button
            type="button"
            className="navbar-brand fw-bold btn btn-link text-white text-decoration-none p-0"
            onClick={() => setActivePage('main')}
          >
            Склад+
          </button>

          <div className="collapse navbar-collapse show">
            <ul className="navbar-nav me-auto mb-2 mb-lg-0">
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'main' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('main')}
                >
                  Главная
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'search' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('search')}
                >
                  Поиск и карта
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'details' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('details')}
                >
                  Карточка объекта
                </button>
              </li>
            </ul>

            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-outline-light btn-sm"
                onClick={() => setActivePage('login')}
              >
                Вход
              </button>
              <button
                type="button"
                className="btn btn-light btn-sm text-dark"
                onClick={() => setActivePage('register')}
              >
                Регистрация
              </button>
            </div>
          </div>
        </nav>
      </header>

      {/* Основная рабочая область */}
      <main className="flex-grow-1 py-5">
        <div className="container">
          {/* СТРАНИЦА 1: Главная (sklad+_main.html) */}
          {activePage === 'main' && (
            <div className="p-5 mb-4 bg-white rounded-3 shadow-sm">
              <h1 className="display-6 fw-bold">Маркетплейс складов «Склад+»</h1>
              <p className="col-md-8 fs-5 text-muted">
                Выбор различных предложений на любой запрос и бюджет. Поиск по параметрам и интерактивная карта объектов.
              </p>
              <button
                type="button"
                className="btn btn-brand btn-lg mt-3"
                onClick={() => setActivePage('search')}
              >
                Перейти к поиску складов
              </button>
            </div>
          )}

          {/* СТРАНИЦА 2: Поиск, фильтрация, карта и список (sklad+_search.html) */}
          {activePage === 'search' && (
            <>
              <h2 className="mb-4">Поиск складов и карта локаций</h2>

              {/* Блок поиска и фильтров */}
              <WarehouseFilters
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                filters={filters}
                onFilterChange={setFilters}
                onResetFilters={handleResetFilters}
                totalFound={warehouses.length}
              />

              {/* Двухколоночная сетка: слева карта, справа список */}
              <div className="row g-4">
                <div className="col-lg-6">
                  <WarehouseMap
                    warehouses={warehouses}
                    selectedWarehouseId={selectedWarehouseId}
                    onSelectWarehouse={setSelectedWarehouseId}
                    onOpenDetails={handleOpenDetails}
                  />
                </div>
                <div className="col-lg-6">
                  <WarehouseList
                    warehouses={warehouses}
                    selectedWarehouseId={selectedWarehouseId}
                    onSelectWarehouse={setSelectedWarehouseId}
                    onOpenDetails={handleOpenDetails}
                    onAddWarehouse={handleAddWarehouse}
                    onDeleteWarehouse={handleDeleteWarehouse}
                  />
                </div>
              </div>
            </>
          )}

          {/* СТРАНИЦА 3: Фото, описание и контакты выбранного склада (sklad+_messages.html) */}
          {activePage === 'details' && viewedWarehouse && (
            <>
              <div className="d-flex justify-content-between align-items-center mb-4">
                <h2 className="mb-0">{viewedWarehouse.title}</h2>
                <button
                  type="button"
                  className="btn btn-outline-brand"
                  onClick={() => {
                    setSelectedWarehouseId(viewedWarehouse.id);
                    setActivePage('search');
                  }}
                >
                  Показать на карте
                </button>
              </div>

              <div className="row g-4 mb-4">
                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-header bg-white fw-semibold">Фотография склада</div>
                    <div className="card-body d-flex flex-column align-items-center justify-content-center">
                      <img
                        src="data:image/svg+xml;charset=UTF-8,%3Csvg%20width%3D%22400%22%20height%3D%22300%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20width%3D%22100%25%22%20height%3D%22100%25%22%20fill%3D%22%23dee2e6%22%2F%3E%3Ctext%20x%3D%2250%25%22%20y%3D%2250%25%22%20font-family%3D%22sans-serif%22%20font-size%3D%2218%22%20fill%3D%22%236c757d%22%20text-anchor%3D%22middle%22%20dy%3D%22.3em%22%3E%D0%A4%D0%BE%D1%82%D0%BE%20%D1%81%D0%BA%D0%BB%D0%B0%D0%B4%D0%B0%3C%2Ftext%3E%3C%2Fsvg%3E"
                        className="img-fluid rounded border"
                        alt={viewedWarehouse.title}
                      />
                    </div>
                  </div>
                </div>

                <div className="col-md-8">
                  <div className="card h-100">
                    <div className="card-header bg-white fw-semibold">Описание и характеристики</div>
                    <div className="card-body">
                      <p className="card-text">{viewedWarehouse.description}</p>
                      <ul className="list-unstyled small text-muted mb-0">
                        <li>Класс помещения: <strong>{viewedWarehouse.warehouseClass}</strong></li>
                        <li>Общая площадь: <strong>{viewedWarehouse.area} м²</strong></li>
                        <li>Отопление: <strong>{viewedWarehouse.features.heating ? 'Да' : 'Нет'}</strong></li>
                        <li>Погрузочная рампа: <strong>{viewedWarehouse.features.ramp ? 'Да' : 'Нет'}</strong></li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header bg-white fw-semibold">Контактные данные и условия</div>
                <div className="card-body">
                  <div className="row g-3">
                    <div className="col-sm-6 col-lg-3">
                      <div className="p-3 bg-light rounded h-100">
                        <div className="small text-muted">Телефон</div>
                        <div className="fw-semibold">{viewedWarehouse.phone}</div>
                      </div>
                    </div>
                    <div className="col-sm-6 col-lg-3">
                      <div className="p-3 bg-light rounded h-100">
                        <div className="small text-muted">Электронная почта</div>
                        <div className="fw-semibold">{viewedWarehouse.email}</div>
                      </div>
                    </div>
                    <div className="col-sm-6 col-lg-3">
                      <div className="p-3 bg-light rounded h-100">
                        <div className="small text-muted">Адрес</div>
                        <div className="fw-semibold">{viewedWarehouse.address}</div>
                      </div>
                    </div>
                    <div className="col-sm-6 col-lg-3">
                      <div className="p-3 bg-light rounded h-100">
                        <div className="small text-muted">Стоимость</div>
                        <div className="fw-semibold">
                          {viewedWarehouse.pricePerMonth.toLocaleString('ru-RU')} руб/мес
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* СТРАНИЦЫ 4 и 5: Авторизация и регистрация (sklad+_author.html, sklad+_register.html) */}
          {(activePage === 'login' || activePage === 'register') && (
            <div className="row justify-content-center">
              <div className="col-md-5 col-lg-4">
                <div className="card p-4">
                  <div className="card-body">
                    <h2 className="card-title text-center mb-4">
                      {activePage === 'login' ? 'Вход в систему' : 'Регистрация'}
                    </h2>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        setActivePage('search');
                      }}
                    >
                      {activePage === 'register' && (
                        <div className="mb-3">
                          <label className="form-label">Имя пользователя</label>
                          <input type="text" className="form-control" required />
                        </div>
                      )}
                      <div className="mb-3">
                        <label className="form-label">Электронная почта</label>
                        <input type="email" className="form-control" required />
                      </div>
                      <div className="mb-3">
                        <label className="form-label">Пароль</label>
                        <input type="password" className="form-control" required />
                      </div>
                      <button type="submit" className="btn btn-brand w-100">
                        {activePage === 'login' ? 'Войти' : 'Создать аккаунт'}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Единый Footer (#707E7A) */}
      <footer className="site-footer text-white py-4 mt-auto">
        <div className="container d-flex flex-column flex-md-row justify-content-between align-items-center">
          <span>&copy; 2026 Склад+. Все права защищены.</span>
          <div className="mt-2 mt-md-0 d-flex gap-3">
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('main')}
            >
              Главная
            </button>
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('search')}
            >
              Поиск
            </button>
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('details')}
            >
              Контакты
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}