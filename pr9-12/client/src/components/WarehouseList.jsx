import { useState } from 'react';
import WarehouseForm from './WarehouseForm';

/**
 * Компонент списка предлагаемых складов.
 * Поддерживает выбор склада для показа на карте, добавление, редактирование
 * и удаление (только владельцем) объекта через полноценную форму.
 */
export default function WarehouseList({
  warehouses,
  selectedWarehouseId,
  onSelectWarehouse,
  onOpenDetails,
  onAddWarehouse,
  onDeleteWarehouse,
  isSubmitting = false,
  isAuthenticated = false,
  isAddFormOpen = false,
  onToggleAddForm,
  onRequireLogin,
  coordinates,
  onCoordinatesChange,
  isPickingOnMap = false,
  onStartPickOnMap,
  onCancelPickOnMap,
  editingWarehouse = null,
  onStartEdit,
  onUpdateWarehouse,
  onCancelEdit
}) {
  // Храним URL «битой» миниатюры, чтобы повторно пробовать загрузить новое фото после редактирования
  const [brokenImages, setBrokenImages] = useState({});

  return (
    <div className="card h-100">
      <div className="card-header bg-white fw-semibold d-flex justify-content-between align-items-center">
        <span>Предлагаемые склады</span>
        <span className="badge bg-secondary">{warehouses.length}</span>
      </div>

      <div className="card-body d-flex flex-column">
        {/* Кнопка раскрытия формы добавления нового склада */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <button
            type="button"
            className="btn btn-brand btn-sm"
            onClick={onToggleAddForm}
            disabled={isSubmitting}
            aria-expanded={Boolean(isAddFormOpen)}
          >
            {isAddFormOpen ? 'Скрыть форму добавления' : 'Добавить склад'}
          </button>
          {!isAuthenticated && (
            <span className="small text-muted">
              Добавление и редактирование доступны после входа
            </span>
          )}
        </div>

        {/* Форма редактирования выбранного своего склада */}
        {editingWarehouse ? (
          isAuthenticated ? (
            <WarehouseForm
              key={editingWarehouse.documentId || editingWarehouse.id}
              warehouse={editingWarehouse}
              coordinates={coordinates}
              onCoordinatesChange={onCoordinatesChange}
              isSubmitting={isSubmitting}
              isPickingOnMap={isPickingOnMap}
              onStartPickOnMap={onStartPickOnMap}
              onCancelPickOnMap={onCancelPickOnMap}
              onSubmit={(draft) => onUpdateWarehouse?.(editingWarehouse.id, draft)}
              onCancel={onCancelEdit}
            />
          ) : (
            <div
              className="alert alert-info py-2 small mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2"
              role="status"
            >
              <span>Войдите в систему, чтобы редактировать склад.</span>
              <button type="button" className="btn btn-brand btn-sm" onClick={onRequireLogin}>
                Войти
              </button>
            </div>
          )
        ) : (
          isAddFormOpen &&
          (isAuthenticated ? (
            <WarehouseForm
              coordinates={coordinates}
              onCoordinatesChange={onCoordinatesChange}
              isSubmitting={isSubmitting}
              isPickingOnMap={isPickingOnMap}
              onStartPickOnMap={onStartPickOnMap}
              onCancelPickOnMap={onCancelPickOnMap}
              onSubmit={onAddWarehouse}
              onCancel={onToggleAddForm}
            />
          ) : (
            <div
              className="alert alert-info py-2 small mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2"
              role="status"
            >
              <span>Войдите в систему, чтобы добавить склад.</span>
              <button type="button" className="btn btn-brand btn-sm" onClick={onRequireLogin}>
                Войти
              </button>
            </div>
          ))
        )}

        {/* Вывод списка или заглушки при отсутствии совпадений */}
        {warehouses.length === 0 ? (
          <div className="alert alert-light border text-center my-auto py-4">
            <p className="mb-1 fw-semibold">По заданным фильтрам склады не найдены</p>
            <small className="text-muted">Попробуйте изменить параметры поиска или сбросить фильтры.</small>
          </div>
        ) : (
          <div className="list-group overflow-auto" style={{ maxHeight: '420px' }}>
            {warehouses.map((warehouse) => {
              const isSelected = warehouse.id === selectedWarehouseId;
              const isEditing = editingWarehouse?.id === warehouse.id;
              const isActive = isSelected || isEditing;
              const thumbSrc = warehouse.photoThumbUrl || warehouse.photoUrl;
              const showThumb = Boolean(thumbSrc) && brokenImages[warehouse.id] !== thumbSrc;

              return (
                <div
                  key={warehouse.documentId || warehouse.id}
                  onClick={() => onSelectWarehouse(warehouse.id)}
                  className={`list-group-item list-group-item-action ${
                    isActive ? 'border-success bg-light' : ''
                  }`}
                  style={{
                    cursor: 'pointer',
                    borderLeft: isActive ? '4px solid #6B9F90' : undefined
                  }}
                >
                  <div className="d-flex justify-content-between align-items-start gap-2">
                    <div className="d-flex align-items-start gap-2 flex-grow-1 min-w-0">
                      {showThumb && (
                        <img
                          src={thumbSrc}
                          alt={`Фотография склада «${warehouse.title}»`}
                          width="56"
                          height="56"
                          loading="lazy"
                          decoding="async"
                          className="rounded border flex-shrink-0"
                          style={{ width: '56px', height: '56px', objectFit: 'cover' }}
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [warehouse.id]: thumbSrc }))
                          }
                        />
                      )}
                      <div className="min-w-0">
                        <h6 className="mb-1 fw-bold">
                          {warehouse.title}{' '}
                          <span className="badge bg-secondary ms-1">
                            Класс {warehouse.warehouseClass}
                          </span>
                        </h6>
                        <p className="mb-1 small text-muted">{warehouse.address}</p>
                        <div className="small">
                          <span className="me-3">
                            Площадь: <strong>{warehouse.area} м²</strong>
                          </span>
                          <span>
                            Ставка:{' '}
                            <strong>
                              {Number(warehouse.pricePerMonth || 0).toLocaleString('ru-RU')} ₽/мес
                            </strong>
                          </span>
                        </div>
                        {/* Бейджи доступных опций */}
                        <div className="mt-1 d-flex flex-wrap gap-1">
                          {warehouse.features?.heating && (
                            <span className="badge bg-white text-dark border">Отопление</span>
                          )}
                          {warehouse.features?.ramp && (
                            <span className="badge bg-white text-dark border">Рампа</span>
                          )}
                          {warehouse.features?.security && (
                            <span className="badge bg-white text-dark border">Охрана</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Кнопки действий (stopPropagation предотвращает повторный клик по карточке) */}
                    <div
                      className="btn-group btn-group-sm ms-1 flex-shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn btn-outline-brand"
                        onClick={() => onOpenDetails(warehouse)}
                      >
                        Детали
                      </button>
                      {warehouse.isOwner && (
                        <>
                          <button
                            type="button"
                            className="btn btn-outline-brand"
                            onClick={() => onStartEdit?.(warehouse)}
                            title="Редактировать склад"
                            aria-label="Редактировать склад"
                            disabled={isSubmitting}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger"
                            onClick={() => onDeleteWarehouse(warehouse.id)}
                            title="Удалить из списка"
                            aria-label="Удалить склад"
                            disabled={isSubmitting}
                          >
                            ✕
                          </button>
                        </>
                      )}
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
