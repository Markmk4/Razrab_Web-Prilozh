import React, { useState } from 'react';

/**
 * Компонент списка предлагаемых складов.
 * Сохраняет идею изменяемого списка из макета sklad+_search.html:
 * поддерживает выбор склада для показа на карте, удаление и быстрое добавление нового объекта.
 */
export default function WarehouseList({
  warehouses,
  selectedWarehouseId,
  onSelectWarehouse,
  onOpenDetails,
  onAddWarehouse,
  onDeleteWarehouse
}) {
  // Локальное состояние формы быстрого добавления склада
  const [newTitle, setNewTitle] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPrice, setNewPrice] = useState('');

  const handleQuickAdd = (e) => {
    e.preventDefault();
    if (!newTitle.trim() || !newAddress.trim()) return;

    // Генерируем новый объект склада с небольшим смещением координат в пределах города
    const randomLatOffset = (Math.random() - 0.5) * 0.04;
    const randomLngOffset = (Math.random() - 0.5) * 0.06;

    onAddWarehouse({
      id: Date.now(),
      title: newTitle.trim(),
      warehouseClass: 'B',
      address: newAddress.trim(),
      coords: [47.2357 + randomLatOffset, 39.7015 + randomLngOffset],
      area: 300,
      pricePerMonth: Number(newPrice) || 25000,
      features: { heating: true, ramp: false, security: true },
      phone: '+7 (999) 000-00-00',
      email: 'new@skladplus.ru',
      description: 'Новый складской объект, добавленный пользователем в каталог.'
    });

    setNewTitle('');
    setNewAddress('');
    setNewPrice('');
  };

  return (
    <div className="card h-100">
      <div className="card-header bg-white fw-semibold d-flex justify-content-between align-items-center">
        <span>Предлагаемые склады</span>
        <span className="badge bg-secondary">{warehouses.length}</span>
      </div>

      <div className="card-body d-flex flex-column">
        {/* Компактная форма добавления нового склада */}
        <form onSubmit={handleQuickAdd} className="mb-3 p-2 bg-light rounded border">
          <div className="row g-2">
            <div className="col-sm-5">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Название склада..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
              />
            </div>
            <div className="col-sm-4">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Адрес..."
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                required
              />
            </div>
            <div className="col-sm-3 d-flex gap-1">
              <input
                type="number"
                className="form-control form-control-sm"
                placeholder="Цена ₽"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
              />
              <button type="submit" className="btn btn-brand btn-sm" title="Добавить склад">
                +
              </button>
            </div>
          </div>
        </form>

        {/* Вывод отфильтрованного списка или заглушки при отсутствии совпадений */}
        {warehouses.length === 0 ? (
          <div className="alert alert-light border text-center my-auto py-4">
            <p className="mb-1 fw-semibold">По заданным фильтрам склады не найдены</p>
            <small className="text-muted">Попробуйте изменить параметры поиска или сбросить фильтры.</small>
          </div>
        ) : (
          <div className="list-group overflow-auto" style={{ maxHeight: '420px' }}>
            {warehouses.map((warehouse) => {
              const isSelected = warehouse.id === selectedWarehouseId;

              return (
                <div
                  key={warehouse.id}
                  onClick={() => onSelectWarehouse(warehouse.id)}
                  className={`list-group-item list-group-item-action cursor-pointer ${
                    isSelected ? 'border-success bg-light' : ''
                  }`}
                  style={{
                    cursor: 'pointer',
                    borderLeft: isSelected ? '4px solid #6B9F90' : undefined
                  }}
                >
                  <div className="d-flex justify-content-between align-items-start">
                    <div>
                      <h6 className="mb-1 fw-bold">
                        {warehouse.title}{' '}
                        <span className="badge bg-secondary ms-1">Класс {warehouse.warehouseClass}</span>
                      </h6>
                      <p className="mb-1 small text-muted">{warehouse.address}</p>
                      <div className="small">
                        <span className="me-3">Площадь: <strong>{warehouse.area} м²</strong></span>
                        <span>Ставка: <strong>{warehouse.pricePerMonth.toLocaleString('ru-RU')} ₽/мес</strong></span>
                      </div>
                      {/* Бейджи доступных опций */}
                      <div className="mt-1 d-flex flex-wrap gap-1">
                        {warehouse.features.heating && (
                          <span className="badge bg-white text-dark border">Отопление</span>
                        )}
                        {warehouse.features.ramp && (
                          <span className="badge bg-white text-dark border">Рампа</span>
                        )}
                        {warehouse.features.security && (
                          <span className="badge bg-white text-dark border">Охрана</span>
                        )}
                      </div>
                    </div>

                    {/* Кнопки действий (stopPropagation предотвращает повторный клик по карточке) */}
                    <div
                      className="btn-group btn-group-sm ms-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn btn-outline-brand"
                        onClick={() => onOpenDetails(warehouse)}
                      >
                        Детали
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger"
                        onClick={() => onDeleteWarehouse(warehouse.id)}
                        title="Удалить из списка"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}