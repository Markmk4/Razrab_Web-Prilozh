import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * Создаёт кастомный SVG-маркер в фирменных цветах сайта (#6B9F90).
 * Использование L.divIcon избавляет от проблем с путями к стандартным PNG-иконкам Leaflet в сборщиках.
 */
function createCustomMarkerIcon(isSelected) {
  const fillColor = isSelected ? '#d9534f' : '#6B9F90'; // Выбранный склад выделяется контрастным цветом
  const scale = isSelected ? 'scale(1.2)' : 'scale(1)';

  return L.divIcon({
    className: 'custom-warehouse-pin',
    html: `
      <div style="transform: ${scale}; transition: transform 0.2s ease;">
        <svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 0C7.163 0 0 7.163 0 16C0 28 16 42 16 42C16 42 32 28 32 16C32 7.163 24.837 0 16 0Z" fill="${fillColor}"/>
          <circle cx="16" cy="16" r="6" fill="white"/>
        </svg>
      </div>
    `,
    iconSize: [32, 42],
    iconAnchor: [16, 42],   // Точка привязки — острый кончик пина
    popupAnchor: [0, -38]   // Смещение всплывающего окна над пином
  });
}

/**
 * Компонент карты локаций складов.
 * Синхронизирует отфильтрованный список объектов с маркерами на карте.
 */
export default function WarehouseMap({
  warehouses,
  selectedWarehouseId,
  onSelectWarehouse,
  onOpenDetails
}) {
  const mapContainerRef = useRef(null); // Ссылка на DOM-элемент контейнера карты
  const mapInstanceRef = useRef(null);  // Ссылка на экземпляр карты L.Map
  const markersLayerRef = useRef(null); // Слой для группового управления маркерами
  const markersByIdRef = useRef({});    // Словарь { [id]: L.Marker } для быстрого открытия Popup

  // 1. Первичная инициализация карты при монтировании компонента
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Создаём карту с начальным центром (Ростов-на-Дону)
    const map = L.map(mapContainerRef.current).setView([47.2357, 39.7015], 12);

    // Подключаем тайлы OpenStreetMap
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // Создаём группу слоёв для маркеров, чтобы легко очищать их при фильтрации
    const markersLayer = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;

    // Очистка ресурсов карты при размонтировании компонента
    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // 2. Перерисовка маркеров при изменении отфильтрованного списка или выбранного склада
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    // Очищаем старые маркеры перед отрисовкой актуальных
    markersLayer.clearLayers();
    markersByIdRef.current = {};

    if (warehouses.length === 0) return;

    const bounds = [];

    warehouses.forEach((warehouse) => {
      const isSelected = warehouse.id === selectedWarehouseId;
      const marker = L.marker(warehouse.coords, {
        icon: createCustomMarkerIcon(isSelected)
      });

      // Формируем HTML-содержимое всплывающего окна (Popup) при клике на маркер
      const popupContainer = document.createElement('div');
      popupContainer.innerHTML = `
        <div style="min-width: 200px;">
          <div class="fw-bold mb-1">${warehouse.title}</div>
          <div class="small text-muted mb-1">${warehouse.address}</div>
          <div class="small mb-2">
            <span class="badge bg-secondary me-1">Класс ${warehouse.warehouseClass}</span>
            <span>${warehouse.area} м² • <strong>${warehouse.pricePerMonth.toLocaleString('ru-RU')} ₽/мес</strong></span>
          </div>
          <button type="button" class="btn btn-sm btn-brand w-100 details-popup-btn">
            Подробнее и контакты
          </button>
        </div>
      `;

      // Навешиваем обработчик на кнопку внутри Popup для перехода на страницу объявления
      const btn = popupContainer.querySelector('.details-popup-btn');
      if (btn) {
        btn.addEventListener('click', () => onOpenDetails(warehouse));
      }

      marker.bindPopup(popupContainer);

      // При клике на маркер выделяем соответствующий склад в списке справа
      marker.on('click', () => {
        onSelectWarehouse(warehouse.id);
      });

      marker.addTo(markersLayer);
      markersByIdRef.current[warehouse.id] = marker;
      bounds.push(warehouse.coords);
    });

    // Если конкретный склад не выбран, автоматически подстраиваем масштаб карты под все найденные точки
    if (!selectedWarehouseId && bounds.length > 0) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    }
  }, [warehouses, selectedWarehouseId, onSelectWarehouse, onOpenDetails]);

  // 3. Плавный перелёт камеры (flyTo) и открытие Popup при выборе склада из списка
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedWarehouseId) return;

    const selected = warehouses.find((w) => w.id === selectedWarehouseId);
    const marker = markersByIdRef.current[selectedWarehouseId];

    if (selected && marker) {
      map.flyTo(selected.coords, 14, { duration: 0.8 });
      marker.openPopup();
    }
  }, [selectedWarehouseId, warehouses]);

  return (
    <div className="card h-100">
      <div className="card-header bg-white fw-semibold d-flex justify-content-between align-items-center">
        <span>Карта локаций складов</span>
        {selectedWarehouseId && (
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary py-0"
            onClick={() => onSelectWarehouse(null)}
          >
            Показать все
          </button>
        )}
      </div>
      <div className="card-body d-flex flex-column">
        {/* Контейнер Leaflet-карты */}
        <div
          ref={mapContainerRef}
          className="border rounded overflow-hidden map-placeholder flex-grow-1"
          style={{ minHeight: '420px' }}
        />
        <small className="text-muted mt-2">
          Нажмите на маркер на карте или выберите склад в списке справа для фокусировки.
        </small>
      </div>
    </div>
  );
}