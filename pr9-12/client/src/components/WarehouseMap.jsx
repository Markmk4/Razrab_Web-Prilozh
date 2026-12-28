import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const DEFAULT_CENTER = [47.2357, 39.7015];
const DEFAULT_ZOOM = 12;

/**
 * Проверяет корректность координат [lat, lng] перед передачей в Leaflet.
 */
function hasValidCoords(warehouse) {
  if (!warehouse || !Array.isArray(warehouse.coords) || warehouse.coords.length !== 2) {
    return false;
  }
  const [lat, lng] = warehouse.coords;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Проверяет массив координат [lat, lng] (для выбранной на карте точки).
 */
function isValidCoordinatePair(coords) {
  if (!Array.isArray(coords) || coords.length !== 2) return false;
  const [lat, lng] = coords;
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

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
 * Временный маркер для координат нового склада, выбранных на карте.
 */
function createDraftMarkerIcon() {
  return L.divIcon({
    className: 'custom-warehouse-pin custom-warehouse-pin--draft',
    html: `
      <div>
        <svg width="32" height="42" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 0C7.163 0 0 7.163 0 16C0 28 16 42 16 42C16 42 32 28 32 16C32 7.163 24.837 0 16 0Z" fill="#0d6efd"/>
          <circle cx="16" cy="16" r="6" fill="white"/>
        </svg>
      </div>
    `,
    iconSize: [32, 42],
    iconAnchor: [16, 42]
  });
}

/**
 * Безопасно собирает DOM-элемент всплывающего окна (Popup) без вставки сырых строк в innerHTML,
 * что защищает от XSS при выводе пользовательских названий и адресов складов.
 */
function buildPopupElement(warehouse, onOpenDetails) {
  const root = document.createElement('div');
  root.style.minWidth = '200px';

  const titleEl = document.createElement('div');
  titleEl.className = 'fw-bold mb-1';
  titleEl.textContent = warehouse.title || 'Без названия';
  root.appendChild(titleEl);

  const addressEl = document.createElement('div');
  addressEl.className = 'small text-muted mb-1';
  addressEl.textContent = warehouse.address || '';
  root.appendChild(addressEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'small mb-2';

  const classBadge = document.createElement('span');
  classBadge.className = 'badge bg-secondary me-1';
  classBadge.textContent = `Класс ${warehouse.warehouseClass || 'B'}`;
  metaEl.appendChild(classBadge);

  const statsSpan = document.createElement('span');
  const areaValue = Number.isFinite(Number(warehouse.area)) ? Number(warehouse.area) : 0;
  statsSpan.appendChild(document.createTextNode(`${areaValue} м² • `));

  const priceStrong = document.createElement('strong');
  const priceValue = Number.isFinite(Number(warehouse.pricePerMonth))
    ? Number(warehouse.pricePerMonth)
    : 0;
  priceStrong.textContent = `${priceValue.toLocaleString('ru-RU')} ₽/мес`;
  statsSpan.appendChild(priceStrong);

  metaEl.appendChild(statsSpan);
  root.appendChild(metaEl);

  const detailsBtn = document.createElement('button');
  detailsBtn.type = 'button';
  detailsBtn.className = 'btn btn-sm btn-brand w-100';
  detailsBtn.textContent = 'Подробнее и контакты';
  detailsBtn.addEventListener('click', () => onOpenDetails(warehouse));
  root.appendChild(detailsBtn);

  return root;
}

/**
 * Компонент карты локаций складов.
 * Синхронизирует отфильтрованный список объектов с маркерами на карте,
 * а также поддерживает режим выбора координат для нового склада.
 */
export default function WarehouseMap({
  warehouses,
  selectedWarehouseId,
  onSelectWarehouse,
  onOpenDetails,
  pickMode = false,
  pickedCoords = null,
  onPickCoordinates,
  onCancelPick
}) {
  const mapContainerRef = useRef(null); // Ссылка на DOM-элемент контейнера карты
  const mapInstanceRef = useRef(null);  // Ссылка на экземпляр карты L.Map
  const markersLayerRef = useRef(null); // Слой для группового управления маркерами
  const markersByIdRef = useRef({});    // Словарь { [id]: L.Marker } для быстрого открытия Popup
  const pickedMarkerRef = useRef(null); // Временный маркер координат нового склада
  const pickConfigRef = useRef({ pickMode: false, onPickCoordinates: null });

  // Актуальные параметры режима выбора координат без пересоздания карты
  useEffect(() => {
    pickConfigRef.current = { pickMode, onPickCoordinates };
  }, [pickMode, onPickCoordinates]);

  // 1. Первичная инициализация карты при монтировании компонента (совместимо с StrictMode)
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return undefined;

    const map = L.map(mapContainerRef.current).setView(DEFAULT_CENTER, DEFAULT_ZOOM);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);

    mapInstanceRef.current = map;
    markersLayerRef.current = markersLayer;

    // Клик по карте в режиме выбора координат задаёт положение нового склада
    const handleMapClick = (event) => {
      const config = pickConfigRef.current;
      if (!config.pickMode || typeof config.onPickCoordinates !== 'function') return;
      const lat = Number(event?.latlng?.lat);
      const lng = Number(event?.latlng?.lng);
      if (isValidCoordinatePair([lat, lng])) {
        config.onPickCoordinates([lat, lng]);
      }
    };
    map.on('click', handleMapClick);

    // Безопасная очистка ресурсов при размонтировании (важно для React <StrictMode>)
    return () => {
      if (pickedMarkerRef.current) {
        pickedMarkerRef.current.remove();
        pickedMarkerRef.current = null;
      }
      map.off('click', handleMapClick);
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      markersByIdRef.current = {};
    };
  }, []);

  // 2. Перерисовка маркеров при изменении списка складов или выбранного объекта
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    markersByIdRef.current = {};

    const validWarehouses = warehouses.filter(hasValidCoords);
    if (validWarehouses.length === 0) {
      map.closePopup();
      if (!selectedWarehouseId) {
        map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
      }
      return;
    }

    const bounds = [];

    validWarehouses.forEach((warehouse) => {
      const isSelected = warehouse.id === selectedWarehouseId;
      const marker = L.marker(warehouse.coords, {
        icon: createCustomMarkerIcon(isSelected)
      });

      const popupEl = buildPopupElement(warehouse, onOpenDetails);
      marker.bindPopup(popupEl);

      // При клике на маркер выделяем соответствующий склад в списке справа
      marker.on('click', () => {
        onSelectWarehouse(warehouse.id);
      });

      marker.addTo(markersLayer);
      markersByIdRef.current[warehouse.id] = marker;
      bounds.push(warehouse.coords);
    });

    // Подстраиваем масштаб под найденные точки, если конкретный склад не выбран
    if (!selectedWarehouseId) {
      map.closePopup();
      if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    }
  }, [warehouses, selectedWarehouseId, onSelectWarehouse, onOpenDetails]);

  // 3. Плавный перелёт камеры (flyTo) и открытие Popup при выборе склада
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !selectedWarehouseId) return;

    const selected = warehouses.find((w) => w.id === selectedWarehouseId);
    const marker = markersByIdRef.current[selectedWarehouseId];

    if (selected && hasValidCoords(selected) && marker) {
      map.flyTo(selected.coords, 14, { duration: 0.8 });
      marker.openPopup();
    }
  }, [selectedWarehouseId, warehouses]);

  // 4. Временный маркер с координатами нового склада (выбранными на карте или введёнными вручную)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (pickedMarkerRef.current) {
      pickedMarkerRef.current.remove();
      pickedMarkerRef.current = null;
    }

    if (isValidCoordinatePair(pickedCoords)) {
      const marker = L.marker(pickedCoords, {
        icon: createDraftMarkerIcon(),
        zIndexOffset: 1000
      });
      marker.addTo(map);
      pickedMarkerRef.current = marker;
    }
  }, [pickedCoords]);

  return (
    <div className="card h-100">
      <div className="card-header bg-white fw-semibold d-flex justify-content-between align-items-center gap-2">
        <span>Карта локаций складов</span>
        <div className="d-flex align-items-center gap-2">
          {pickMode && onCancelPick && (
            <button
              type="button"
              className="btn btn-sm btn-outline-danger py-0"
              onClick={onCancelPick}
            >
              Отменить выбор
            </button>
          )}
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
      </div>
      <div className="card-body d-flex flex-column">
        {/* Контейнер Leaflet-карты с гарантированной ненулевой высотой */}
        <div
          ref={mapContainerRef}
          className={`border rounded overflow-hidden map-placeholder flex-grow-1${
            pickMode ? ' map-picking' : ''
          }`}
          style={{ minHeight: '420px', height: '420px' }}
        />
        <small className={pickMode ? 'text-primary mt-2' : 'text-muted mt-2'}>
          {pickMode
            ? 'Кликните по карте, чтобы указать координаты нового склада.'
            : 'Нажмите на маркер на карте или выберите склад в списке справа для фокусировки.'}
        </small>
      </div>
    </div>
  );
}
