import React from 'react';

/**
 * Компонент панели поиска и фильтрации.
 * Работает как управляемый компонент (Controlled Component):
 * все значения хранятся в родительском компоненте App, а изменения передаются наверх через коллбэки.
 */
export default function WarehouseFilters({
  searchQuery,
  onSearchChange,
  filters,
  onFilterChange,
  onResetFilters,
  totalFound
}) {
  // Универсальный обработчик для текстовых, числовых полей и выпадающих списков
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    onFilterChange({
      ...filters,
      [name]: value
    });
  };

  // Обработчик для чекбоксов дополнительных опций (отопление, рампа, охрана)
  const handleCheckboxChange = (e) => {
    const { name, checked } = e.target;
    onFilterChange({
      ...filters,
      [name]: checked
    });
  };

  return (
    <div className="card mb-4">
      <div className="card-header bg-white fw-semibold d-flex justify-content-between align-items-center">
        <span>Поиск и параметры фильтрации</span>
        <span className="badge bg-secondary">Найдено: {totalFound}</span>
      </div>

      <div className="card-body">
        <div className="row g-3">
          {/* Поле полнотекстового поиска по названию, адресу или описанию */}
          <div className="col-md-4">
            <label htmlFor="searchInput" className="form-label small text-muted mb-1">
              Поиск по названию или адресу
            </label>
            <input
              id="searchInput"
              type="text"
              className="form-control"
              placeholder="Например: Южный или Доватора..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          {/* Фильтр по классу склада */}
          <div className="col-md-2">
            <label htmlFor="classSelect" className="form-label small text-muted mb-1">
              Класс склада
            </label>
            <select
              id="classSelect"
              name="warehouseClass"
              className="form-select"
              value={filters.warehouseClass}
              onChange={handleInputChange}
            >
              <option value="ALL">Все классы</option>
              <option value="A">Класс A</option>
              <option value="B">Класс B</option>
              <option value="C">Класс C</option>
            </select>
          </div>

          {/* Фильтр по максимальной арендной ставке */}
          <div className="col-md-3">
            <label htmlFor="maxPriceInput" className="form-label small text-muted mb-1">
              Макс. цена (руб/мес)
            </label>
            <input
              id="maxPriceInput"
              name="maxPrice"
              type="number"
              min="0"
              step="1000"
              className="form-control"
              placeholder="Любая цена"
              value={filters.maxPrice}
              onChange={handleInputChange}
            />
          </div>

          {/* Фильтр по минимальной площади */}
          <div className="col-md-3">
            <label htmlFor="minAreaInput" className="form-label small text-muted mb-1">
              Мин. площадь (м²)
            </label>
            <input
              id="minAreaInput"
              name="minArea"
              type="number"
              min="0"
              step="50"
              className="form-control"
              placeholder="От 0 м²"
              value={filters.minArea}
              onChange={handleInputChange}
            />
          </div>
        </div>

        {/* Нижний ряд: чекбоксы оснащения и кнопка сброса */}
        <div className="d-flex flex-wrap justify-content-between align-items-center mt-3 pt-3 border-top gap-3">
          <div className="d-flex flex-wrap gap-4">
            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                id="heatingCheck"
                name="heating"
                checked={filters.heating}
                onChange={handleCheckboxChange}
              />
              <label className="form-check-label small" htmlFor="heatingCheck">
                Отапливаемый
              </label>
            </div>

            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                id="rampCheck"
                name="ramp"
                checked={filters.ramp}
                onChange={handleCheckboxChange}
              />
              <label className="form-check-label small" htmlFor="rampCheck">
                Есть рампа / пандус
              </label>
            </div>

            <div className="form-check">
              <input
                className="form-check-input"
                type="checkbox"
                id="securityCheck"
                name="security"
                checked={filters.security}
                onChange={handleCheckboxChange}
              />
              <label className="form-check-label small" htmlFor="securityCheck">
                Охрана 24/7
              </label>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            onClick={onResetFilters}
          >
            Сбросить фильтры
          </button>
        </div>
      </div>
    </div>
  );
}