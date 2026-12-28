import { useState } from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import WarehouseList from './WarehouseList';

const SAMPLE = [
  {
    id: 1,
    documentId: 'doc-1',
    title: 'Комплекс «Южный»',
    warehouseClass: 'A',
    address: 'ул. Луговая, 42',
    coords: [47.2015, 39.7128],
    area: 1200,
    pricePerMonth: 65000,
    features: { heating: true, ramp: true, security: true },
    photoUrl: 'http://localhost:1337/uploads/south.jpg',
    isOwner: true,
  },
  {
    id: 2,
    documentId: 'doc-2',
    title: 'Терминал «Северный»',
    warehouseClass: 'B',
    address: 'ул. Особенная, 78',
    coords: [47.2842, 39.6895],
    area: 450,
    pricePerMonth: 28000,
    features: { heating: true, ramp: false, security: true },
    photoUrl: null,
    isOwner: false,
  },
];

function ControlledList({ initialCoordinates = { latitude: '', longitude: '' }, ...props }) {
  const [coordinates, setCoordinates] = useState(initialCoordinates);
  return (
    <WarehouseList
      {...props}
      coordinates={coordinates}
      onCoordinatesChange={setCoordinates}
    />
  );
}

describe('WarehouseList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('TC-CAT-02: отображает заглушку при пустом списке', () => {
    render(
      <WarehouseList
        warehouses={[]}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
      />
    );

    expect(screen.getByText(/склады не найдены/i)).toBeInTheDocument();
  });

  it('TC-WH-02: без авторизации форма не показывается, а приглашает войти', async () => {
    const user = userEvent.setup();
    const onRequireLogin = vi.fn();
    const onToggleAddForm = vi.fn();

    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated={false}
        isAddFormOpen
        onToggleAddForm={onToggleAddForm}
        onRequireLogin={onRequireLogin}
      />
    );

    expect(screen.getByText(/войдите в систему, чтобы добавить склад/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/название склада/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^войти$/i }));
    expect(onRequireLogin).toHaveBeenCalledTimes(1);
  });

  it('TC-WH-01: раскрывает полную форму, валидирует поля и отправляет все характеристики', async () => {
    const user = userEvent.setup();
    const onAddWarehouse = vi.fn().mockResolvedValue(true);
    const onStartPickOnMap = vi.fn();
    const onToggleAddForm = vi.fn();

    render(
      <ControlledList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={onAddWarehouse}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        isAddFormOpen
        onToggleAddForm={onToggleAddForm}
        onStartPickOnMap={onStartPickOnMap}
        onCancelPickOnMap={vi.fn()}
      />
    );

    // Попытка отправки пустой формы
    await user.click(screen.getByRole('button', { name: /сохранить склад/i }));
    expect(onAddWarehouse).not.toHaveBeenCalled();
    expect(screen.getByText(/проверьте правильность заполнения формы/i)).toBeInTheDocument();
    expect(screen.getByText(/укажите название склада/i)).toBeInTheDocument();
    expect(screen.getByText(/укажите адрес склада/i)).toBeInTheDocument();

    // Заполнение всех характеристик
    await user.type(screen.getByLabelText(/название склада/i), 'Склад «Восток»');
    await user.selectOptions(screen.getByLabelText(/класс склада/i), 'A');
    await user.type(screen.getByLabelText(/площадь/i), '750');
    await user.type(screen.getByLabelText(/^адрес$/i), 'ул. Мира, 5');
    await user.type(screen.getByLabelText(/ставка/i), '40000');
    await user.type(screen.getByLabelText(/телефон/i), '+7 (999) 123-45-67');
    await user.type(screen.getByLabelText(/электронная почта/i), 'owner@example.ru');
    await user.click(screen.getByLabelText(/отопление/i));
    await user.click(screen.getByLabelText(/охрана/i));
    await user.type(screen.getByLabelText(/широта/i), '47.25');
    await user.type(screen.getByLabelText(/долгота/i), '39.72');
    await user.type(screen.getByLabelText(/описание/i), 'Тёплый склад с рампой');

    // Кнопка выбора координат на карте
    await user.click(screen.getByRole('button', { name: /выбрать на карте/i }));
    expect(onStartPickOnMap).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /сохранить склад/i }));

    expect(onAddWarehouse).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Склад «Восток»',
        warehouseClass: 'A',
        address: 'ул. Мира, 5',
        latitude: 47.25,
        longitude: 39.72,
        coords: [47.25, 39.72],
        area: 750,
        pricePerMonth: 40000,
        features: { heating: true, ramp: false, security: true },
        phone: '+7 (999) 123-45-67',
        email: 'owner@example.ru',
        description: 'Тёплый склад с рампой',
        photoFile: null,
      })
    );
  });

  it('TC-WH-04: показывает координаты, выбранные на карте, и загружает фото с превью', async () => {
    const user = userEvent.setup();
    const onAddWarehouse = vi.fn().mockResolvedValue(true);
    const createObjectURL = vi.fn(() => 'blob:warehouse-preview');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });

    const { rerender } = render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={onAddWarehouse}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        isAddFormOpen
        onToggleAddForm={vi.fn()}
        coordinates={{ latitude: '', longitude: '' }}
        onCoordinatesChange={vi.fn()}
        isPickingOnMap
        onStartPickOnMap={vi.fn()}
        onCancelPickOnMap={vi.fn()}
      />
    );

    // Подсказка режима выбора на карте
    expect(screen.getByText(/кликните по карте, чтобы отметить/i)).toBeInTheDocument();

    // Координаты, переданные из App после клика по карте
    rerender(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={onAddWarehouse}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        isAddFormOpen
        onToggleAddForm={vi.fn()}
        coordinates={{ latitude: '47.300000', longitude: '39.800000' }}
        onCoordinatesChange={vi.fn()}
      />
    );

    expect(screen.getByLabelText(/широта/i)).toHaveValue(47.3);
    expect(screen.getByLabelText(/долгота/i)).toHaveValue(39.8);

    // Выбор фотографии и превью
    const file = new File(['image-bytes'], 'warehouse.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText(/фотография склада/i), file);

    const preview = screen.getByAltText(/предпросмотр фотографии склада/i);
    expect(preview).toHaveAttribute('src', 'blob:warehouse-preview');
    expect(createObjectURL).toHaveBeenCalledWith(file);

    await user.type(screen.getByLabelText(/название склада/i), 'Склад с фото');
    await user.type(screen.getByLabelText(/площадь/i), '500');
    await user.type(screen.getByLabelText(/^адрес$/i), 'ул. Фото, 7');
    await user.type(screen.getByLabelText(/ставка/i), '40000');

    await user.click(screen.getByRole('button', { name: /сохранить склад/i }));

    await waitFor(() => {
      expect(onAddWarehouse).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Склад с фото',
          latitude: 47.3,
          longitude: 39.8,
          photoFile: file,
        })
      );
    });
  });

  it('TC-WH-04: отклоняет файл не-изображение и удаляет выбранное фото', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const createObjectURL = vi.fn(() => 'blob:preview');
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });

    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        isAddFormOpen
        onToggleAddForm={vi.fn()}
        coordinates={{ latitude: '', longitude: '' }}
        onCoordinatesChange={vi.fn()}
      />
    );

    const photoInput = screen.getByLabelText(/фотография склада/i);
    await user.upload(photoInput, new File(['text'], 'notes.txt', { type: 'text/plain' }));
    expect(await screen.findByText(/можно загрузить только изображение/i)).toBeInTheDocument();
    expect(screen.queryByAltText(/предпросмотр фотографии склада/i)).not.toBeInTheDocument();

    const image = new File(['image-bytes'], 'warehouse.png', { type: 'image/png' });
    await user.upload(photoInput, image);
    expect(screen.getByAltText(/предпросмотр фотографии склада/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /удалить фото/i }));
    expect(screen.queryByAltText(/предпросмотр фотографии склада/i)).not.toBeInTheDocument();
  });

  it('TC-WH-05: показывает кнопку удаления только у своих складов и не всплывает клик к карточке', async () => {
    const user = userEvent.setup();
    const onSelectWarehouse = vi.fn();
    const onOpenDetails = vi.fn();
    const onDeleteWarehouse = vi.fn();

    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={onSelectWarehouse}
        onOpenDetails={onOpenDetails}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={onDeleteWarehouse}
      />
    );

    const deleteButtons = screen.getAllByTitle(/удалить из списка/i);
    expect(deleteButtons).toHaveLength(1);

    const ownItem = screen.getByText('Комплекс «Южный»').closest('.list-group-item');
    const foreignItem = screen.getByText('Терминал «Северный»').closest('.list-group-item');
    expect(within(ownItem).getByTitle(/удалить из списка/i)).toBeInTheDocument();
    expect(within(foreignItem).queryByTitle(/удалить из списка/i)).not.toBeInTheDocument();

    await user.click(within(ownItem).getByRole('button', { name: /детали/i }));
    expect(onOpenDetails).toHaveBeenCalledWith(SAMPLE[0]);
    expect(onSelectWarehouse).not.toHaveBeenCalled();

    await user.click(within(ownItem).getByTitle(/удалить из списка/i));
    expect(onDeleteWarehouse).toHaveBeenCalledWith(1);
    expect(onSelectWarehouse).not.toHaveBeenCalled();

    await user.click(within(foreignItem).getByText(/терминал «северный»/i));
    expect(onSelectWarehouse).toHaveBeenCalledWith(2);
  });

  it('TC-WH-07: показывает кнопку редактирования только у своих складов', async () => {
    const user = userEvent.setup();
    const onStartEdit = vi.fn();
    const onSelectWarehouse = vi.fn();

    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={onSelectWarehouse}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        onStartEdit={onStartEdit}
      />
    );

    const editButtons = screen.getAllByTitle(/редактировать склад/i);
    expect(editButtons).toHaveLength(1);

    const ownItem = screen.getByText('Комплекс «Южный»').closest('.list-group-item');
    const foreignItem = screen.getByText('Терминал «Северный»').closest('.list-group-item');
    expect(within(ownItem).getByTitle(/редактировать склад/i)).toBeInTheDocument();
    expect(within(foreignItem).queryByTitle(/редактировать склад/i)).not.toBeInTheDocument();

    await user.click(within(ownItem).getByTitle(/редактировать склад/i));
    expect(onStartEdit).toHaveBeenCalledWith(SAMPLE[0]);
    expect(onSelectWarehouse).not.toHaveBeenCalled();
  });

  it('TC-WH-07: открывает заполненную форму редактирования и отправляет изменения', async () => {
    const user = userEvent.setup();
    const onUpdateWarehouse = vi.fn().mockResolvedValue(true);
    const onCancelEdit = vi.fn();
    const onStartPickOnMap = vi.fn();

    render(
      <ControlledList
        warehouses={SAMPLE}
        selectedWarehouseId={SAMPLE[0].id}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        isAddFormOpen={false}
        onToggleAddForm={vi.fn()}
        onStartPickOnMap={onStartPickOnMap}
        onCancelPickOnMap={vi.fn()}
        editingWarehouse={SAMPLE[0]}
        onUpdateWarehouse={onUpdateWarehouse}
        onCancelEdit={onCancelEdit}
        initialCoordinates={{ latitude: '47.2015', longitude: '39.7128' }}
      />
    );

    expect(screen.getByText(/редактирование склада/i)).toBeInTheDocument();
    expect(screen.queryByText(/новый склад/i)).not.toBeInTheDocument();

    // Поля заполнены данными выбранного склада
    expect(screen.getByLabelText(/название склада/i)).toHaveValue('Комплекс «Южный»');
    expect(screen.getByLabelText(/класс склада/i)).toHaveValue('A');
    expect(screen.getByLabelText(/площадь/i)).toHaveValue(1200);
    expect(screen.getByLabelText(/^адрес$/i)).toHaveValue('ул. Луговая, 42');
    expect(screen.getByLabelText(/ставка/i)).toHaveValue(65000);
    expect(screen.getByLabelText(/широта/i)).toHaveValue(47.2015);
    expect(screen.getByLabelText(/долгота/i)).toHaveValue(39.7128);
    expect(screen.getByLabelText(/отопление/i)).toBeChecked();
    expect(screen.getByLabelText(/погрузочная рампа/i)).toBeChecked();
    expect(screen.getByLabelText(/охрана/i)).toBeChecked();

    // Меняем часть полей
    const titleInput = screen.getByLabelText(/название склада/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Комплекс «Южный Плюс»');

    const areaInput = screen.getByLabelText(/площадь/i);
    await user.clear(areaInput);
    await user.type(areaInput, '1500');

    await user.click(screen.getByLabelText(/отопление/i));

    const latitudeInput = screen.getByLabelText(/широта/i);
    await user.clear(latitudeInput);
    await user.type(latitudeInput, '47.5');

    await user.click(screen.getByRole('button', { name: /выбрать на карте/i }));
    expect(onStartPickOnMap).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));

    expect(onUpdateWarehouse).toHaveBeenCalledWith(
      SAMPLE[0].id,
      expect.objectContaining({
        title: 'Комплекс «Южный Плюс»',
        warehouseClass: 'A',
        address: 'ул. Луговая, 42',
        latitude: 47.5,
        longitude: 39.7128,
        coords: [47.5, 39.7128],
        area: 1500,
        pricePerMonth: 65000,
        features: { heating: false, ramp: true, security: true },
        photoFile: null,
        removePhoto: false,
      })
    );
    expect(onCancelEdit).not.toHaveBeenCalled();
  });

  it('TC-WH-07: без авторизации форма редактирования не показывается, а приглашает войти', async () => {
    const user = userEvent.setup();
    const onRequireLogin = vi.fn();

    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated={false}
        editingWarehouse={SAMPLE[0]}
        onRequireLogin={onRequireLogin}
      />
    );

    expect(
      screen.getByText(/войдите в систему, чтобы редактировать склад/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/название склада/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^войти$/i }));
    expect(onRequireLogin).toHaveBeenCalledTimes(1);
  });

  it('TC-WH-09: в форме редактирования помечает текущее фото на удаление', async () => {
    const user = userEvent.setup();
    const onUpdateWarehouse = vi.fn().mockResolvedValue(true);

    render(
      <ControlledList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        editingWarehouse={SAMPLE[0]}
        onUpdateWarehouse={onUpdateWarehouse}
        onCancelEdit={vi.fn()}
        initialCoordinates={{ latitude: '47.2015', longitude: '39.7128' }}
      />
    );

    // Текущее фото склада показано в форме
    expect(screen.getByAltText(/предпросмотр фотографии склада/i)).toHaveAttribute(
      'src',
      SAMPLE[0].photoUrl
    );

    await user.click(screen.getByRole('button', { name: /удалить фото/i }));
    expect(screen.queryByAltText(/предпросмотр фотографии склада/i)).not.toBeInTheDocument();
    expect(screen.getByText(/текущее фото будет удалено после сохранения/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));

    expect(onUpdateWarehouse).toHaveBeenCalledWith(
      SAMPLE[0].id,
      expect.objectContaining({ photoFile: null, removePhoto: true })
    );
  });

  it('TC-WH-09: позволяет удалить текущее фото, даже если его превью не загрузилось', async () => {
    const user = userEvent.setup();
    const onUpdateWarehouse = vi.fn().mockResolvedValue(true);

    render(
      <ControlledList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        editingWarehouse={SAMPLE[0]}
        onUpdateWarehouse={onUpdateWarehouse}
        onCancelEdit={vi.fn()}
        initialCoordinates={{ latitude: '47.2015', longitude: '39.7128' }}
      />
    );

    fireEvent.error(screen.getByAltText(/предпросмотр фотографии склада/i));

    expect(screen.getByText(/не удалось отобразить текущее фото/i)).toBeInTheDocument();
    const removeButton = screen.getByRole('button', { name: /удалить фото/i });
    expect(removeButton).toBeInTheDocument();

    await user.click(removeButton);
    expect(screen.getByText(/текущее фото будет удалено после сохранения/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));
    expect(onUpdateWarehouse).toHaveBeenCalledWith(
      SAMPLE[0].id,
      expect.objectContaining({ photoFile: null, removePhoto: true })
    );
  });

  it('TC-WH-08: заменяет текущее фото новым файлом с превью', async () => {
    const user = userEvent.setup();
    const onUpdateWarehouse = vi.fn().mockResolvedValue(true);
    const createObjectURL = vi.fn(() => 'blob:new-warehouse-photo');
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });

    render(
      <ControlledList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
        isAuthenticated
        editingWarehouse={SAMPLE[0]}
        onUpdateWarehouse={onUpdateWarehouse}
        onCancelEdit={vi.fn()}
        initialCoordinates={{ latitude: '47.2015', longitude: '39.7128' }}
      />
    );

    // Сначала убираем текущее фото, затем выбираем новое
    await user.click(screen.getByRole('button', { name: /удалить фото/i }));
    const newPhoto = new File(['image-bytes'], 'new.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText(/фотография склада/i), newPhoto);

    const preview = screen.getByAltText(/предпросмотр фотографии склада/i);
    expect(preview).toHaveAttribute('src', 'blob:new-warehouse-photo');
    expect(createObjectURL).toHaveBeenCalledWith(newPhoto);
    expect(
      screen.queryByText(/текущее фото будет удалено после сохранения/i)
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));

    expect(onUpdateWarehouse).toHaveBeenCalledWith(
      SAMPLE[0].id,
      expect.objectContaining({ photoFile: newPhoto, removePhoto: false })
    );
  });

  it('TC-WH-03: рендерит миниатюру photoUrl и обрабатывает ошибку загрузки', async () => {
    render(
      <WarehouseList
        warehouses={SAMPLE}
        selectedWarehouseId={null}
        onSelectWarehouse={vi.fn()}
        onOpenDetails={vi.fn()}
        onAddWarehouse={vi.fn()}
        onDeleteWarehouse={vi.fn()}
      />
    );

    const img = screen.getByRole('img', { name: new RegExp(`Фотография склада.*${SAMPLE[0].title}`, 'i') });
    expect(img).toHaveAttribute('src', SAMPLE[0].photoUrl);
    fireEvent.error(img);
    await waitFor(() => {
      expect(screen.queryByRole('img', { name: SAMPLE[0].title })).not.toBeInTheDocument();
    });
  });
});
