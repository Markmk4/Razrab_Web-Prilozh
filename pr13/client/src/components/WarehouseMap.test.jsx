import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const leafletMock = vi.hoisted(() => {
  const mapHandlers = {};
  const mapInstance = {
    setView: vi.fn().mockReturnThis(),
    fitBounds: vi.fn(),
    flyTo: vi.fn(),
    closePopup: vi.fn(),
    remove: vi.fn(),
    on: vi.fn((event, cb) => {
      mapHandlers[event] = cb;
      return mapInstance;
    }),
    off: vi.fn((event) => {
      delete mapHandlers[event];
      return mapInstance;
    }),
    trigger: (event, payload) => mapHandlers[event]?.(payload),
  };
  const layerInstance = {
    addTo: vi.fn().mockReturnThis(),
    clearLayers: vi.fn(),
  };
  const markers = [];

  const createMarker = (coords, options) => {
    const handlers = {};
    let popupContent = null;
    const marker = {
      coords,
      options,
      bindPopup: vi.fn((content) => {
        popupContent = content;
        return marker;
      }),
      on: vi.fn((event, cb) => {
        handlers[event] = cb;
        return marker;
      }),
      addTo: vi.fn(() => marker),
      openPopup: vi.fn(),
      remove: vi.fn(),
      getPopupContent: () => popupContent,
      trigger: (event) => handlers[event]?.(),
    };
    markers.push(marker);
    return marker;
  };

  return {
    mapInstance,
    mapHandlers,
    layerInstance,
    markers,
    L: {
      map: vi.fn(() => mapInstance),
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      layerGroup: vi.fn(() => layerInstance),
      divIcon: vi.fn((opts) => opts),
      marker: vi.fn(createMarker),
    },
  };
});

vi.mock('leaflet', () => ({ default: leafletMock.L }));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

import WarehouseMap from './WarehouseMap';

const WAREHOUSES = [
  {
    id: 1,
    documentId: 'doc-1',
    title: 'Склад «Южный»',
    address: 'ул. Луговая, 42',
    warehouseClass: 'A',
    area: 1200,
    pricePerMonth: 65000,
    coords: [47.2015, 39.7128],
  },
  {
    id: 2,
    documentId: 'doc-2',
    title: 'Склад «Северный»',
    address: 'ул. Особенная, 78',
    warehouseClass: 'B',
    area: 450,
    pricePerMonth: 28000,
    coords: [47.2842, 39.6895],
  },
];

describe('WarehouseMap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    leafletMock.markers.length = 0;
    delete leafletMock.mapHandlers.click;
  });

  it('TC-CAT-07: синхронизирует маркеры со списком, flyTo/openPopup, fitBounds и cleanup', async () => {
    const user = userEvent.setup();
    const onSelectWarehouse = vi.fn();
    const onOpenDetails = vi.fn();

    const { rerender, unmount } = render(
      <WarehouseMap
        warehouses={WAREHOUSES}
        selectedWarehouseId={null}
        onSelectWarehouse={onSelectWarehouse}
        onOpenDetails={onOpenDetails}
      />
    );

    expect(leafletMock.L.marker).toHaveBeenCalledTimes(2);
    expect(leafletMock.mapInstance.fitBounds).toHaveBeenCalledWith(
      [WAREHOUSES[0].coords, WAREHOUSES[1].coords],
      expect.any(Object)
    );

    // Клик по маркеру -> выбор в списке
    leafletMock.markers[0].trigger('click');
    expect(onSelectWarehouse).toHaveBeenCalledWith(1);

    // Клик по кнопке внутри Popup -> открытие карточки объекта
    const popupEl = leafletMock.markers[0].getPopupContent();
    popupEl.querySelector('button').click();
    expect(onOpenDetails).toHaveBeenCalledWith(WAREHOUSES[0]);

    // Выбор из списка -> flyTo и openPopup
    rerender(
      <WarehouseMap
        warehouses={WAREHOUSES}
        selectedWarehouseId={2}
        onSelectWarehouse={onSelectWarehouse}
        onOpenDetails={onOpenDetails}
      />
    );
    expect(leafletMock.mapInstance.flyTo).toHaveBeenCalledWith(
      WAREHOUSES[1].coords,
      14,
      expect.any(Object)
    );
    expect(leafletMock.markers.at(-1).openPopup).toHaveBeenCalled();

    // Кнопка «Показать все» сбрасывает выделение
    await user.click(screen.getByRole('button', { name: /показать все/i }));
    expect(onSelectWarehouse).toHaveBeenCalledWith(null);

    // Безопасная очистка при размонтировании (совместимость со StrictMode)
    unmount();
    expect(leafletMock.mapInstance.remove).toHaveBeenCalledTimes(1);
  });

  it('TC-CAT-07: пропускает невалидные координаты и не падает при 0 точках', () => {
    const invalidList = [
      { ...WAREHOUSES[0], id: 10, coords: [null, 39.7] },
      { ...WAREHOUSES[0], id: 11, coords: [Number.NaN, 39.7] },
      { ...WAREHOUSES[0], id: 12, coords: ['47.2', 39.7] },
    ];

    render(
      <WarehouseMap
        warehouses={invalidList}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    );

    expect(leafletMock.L.marker).not.toHaveBeenCalled();
    expect(leafletMock.mapInstance.fitBounds).not.toHaveBeenCalled();
  });

  it('TC-CAT-08: экранирует HTML в названии и адресе внутри Popup (защита от XSS)', () => {
    const xssItem = {
      ...WAREHOUSES[0],
      id: 99,
      title: '<img src=x onerror=alert(1)>Склад',
      address: '<script>window.__xss=true</script>ул. Тест, 1',
    };

    render(
      <WarehouseMap
        warehouses={[xssItem]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
      />
    );

    const popupEl = leafletMock.markers[0].getPopupContent();
    expect(popupEl).toBeInstanceOf(HTMLElement);
    expect(popupEl.querySelector('img')).toBeNull();
    expect(popupEl.querySelector('script')).toBeNull();
    expect(popupEl.textContent).toContain('<img src=x onerror=alert(1)>Склад');
    expect(popupEl.textContent).toContain('<script>window.__xss=true</script>ул. Тест, 1');
  });

  it('TC-WH-04: в режиме выбора координат клик по карте передаёт [lat, lng] и показывает подсказку', async () => {
    const user = userEvent.setup();
    const onPickCoordinates = vi.fn();
    const onCancelPick = vi.fn();

    const { rerender, unmount } = render(
      <WarehouseMap
        warehouses={WAREHOUSES}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickMode={false}
        onPickCoordinates={onPickCoordinates}
        onCancelPick={onCancelPick}
      />
    );

    // В обычном режиме клик по карте не выбирает координаты
    leafletMock.mapInstance.trigger('click', { latlng: { lat: 47.3, lng: 39.8 } });
    expect(onPickCoordinates).not.toHaveBeenCalled();

    rerender(
      <WarehouseMap
        warehouses={WAREHOUSES}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickMode
        onPickCoordinates={onPickCoordinates}
        onCancelPick={onCancelPick}
      />
    );

    expect(screen.getByText(/кликните по карте/i)).toBeInTheDocument();

    leafletMock.mapInstance.trigger('click', { latlng: { lat: 47.31, lng: 39.81 } });
    expect(onPickCoordinates).toHaveBeenCalledWith([47.31, 39.81]);

    // Некорректные координаты игнорируются
    leafletMock.mapInstance.trigger('click', { latlng: { lat: 999, lng: 39.81 } });
    expect(onPickCoordinates).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /отменить выбор/i }));
    expect(onCancelPick).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('TC-WH-04: показывает временный маркер выбранных координат и убирает предыдущий', () => {
    const { rerender, unmount } = render(
      <WarehouseMap
        warehouses={[]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickedCoords={null}
      />
    );

    expect(leafletMock.L.marker).not.toHaveBeenCalled();

    rerender(
      <WarehouseMap
        warehouses={[]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickedCoords={[47.3, 39.8]}
      />
    );
    expect(leafletMock.L.marker).toHaveBeenCalledTimes(1);
    expect(leafletMock.L.marker).toHaveBeenCalledWith(
      [47.3, 39.8],
      expect.objectContaining({ zIndexOffset: 1000 })
    );
    const firstDraftMarker = leafletMock.markers.at(-1);

    rerender(
      <WarehouseMap
        warehouses={[]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickedCoords={[47.4, 39.9]}
      />
    );
    expect(firstDraftMarker.remove).toHaveBeenCalledTimes(1);
    expect(leafletMock.L.marker).toHaveBeenCalledTimes(2);

    const secondDraftMarker = leafletMock.markers.at(-1);
    rerender(
      <WarehouseMap
        warehouses={[]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        pickedCoords={null}
      />
    );
    expect(secondDraftMarker.remove).toHaveBeenCalledTimes(1);
    expect(leafletMock.L.marker).toHaveBeenCalledTimes(2);

    unmount();
  });
});
