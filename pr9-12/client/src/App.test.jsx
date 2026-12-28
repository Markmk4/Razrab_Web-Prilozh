import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';

// В тестах App изолируем Leaflet — сама карта подробно проверяется в WarehouseMap.test.jsx
vi.mock('./components/WarehouseMap', () => ({
  default: ({ warehouses, pickMode, pickedCoords, onPickCoordinates, onCancelPick }) => (
    <div data-testid="map-stub" data-pick-mode={pickMode ? 'true' : 'false'}>
      Маркеров: {warehouses.length}
      {pickMode && (
        <>
          <button type="button" onClick={() => onPickCoordinates?.([47.3, 39.8])}>
            Клик по карте
          </button>
          <button type="button" onClick={onCancelPick}>
            Отменить выбор
          </button>
        </>
      )}
      {pickedCoords && <span data-testid="picked-coords">{pickedCoords.join(',')}</span>}
    </div>
  ),
}));

import App from './App';

const CATALOG_ITEM = {
  id: 1,
  documentId: 'doc-1',
  title: 'Логистический комплекс «Южный»',
  warehouseClass: 'A',
  address: 'ул. 1-я Луговая, 42',
  latitude: 47.2015,
  longitude: 39.7128,
  area: 1200,
  pricePerMonth: 65000,
  heating: true,
  ramp: true,
  security: true,
  phone: '+7 (863) 200-11-22',
  email: 'south@skladplus.ru',
  description: 'Тёплый склад класса A',
  photo: { url: '/uploads/south.jpg' },
  isOwner: false,
};

const OWN_ITEM = { ...CATALOG_ITEM, isOwner: true };

const jsonRes = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const listRes = (items = [CATALOG_ITEM]) => jsonRes({ data: items, meta: {} });

async function openAddForm(user) {
  await user.click(screen.getByRole('button', { name: /^добавить склад$/i }));
  expect(await screen.findByLabelText(/название склада/i)).toBeInTheDocument();
}

async function fillWarehouseFields(user, { title, address, area, price }) {
  await user.type(screen.getByLabelText(/^название склада$/i), title);
  await user.type(screen.getByLabelText(/^площадь/i), area);
  await user.type(screen.getByLabelText(/^адрес$/i), address);
  await user.type(screen.getByLabelText(/^ставка/i), price);
}

describe('App — smoke-набор', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('TC-CAT-01 / TC-NFR-01: загружает каталог без входа и содержит адаптивные классы разметки', async () => {
    const fetchMock = vi.fn().mockResolvedValue(listRes());
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<App />);

    expect(await screen.findByText(/Логистический комплекс «Южный»/i)).toBeInTheDocument();
    expect(screen.getByTestId('map-stub')).toHaveTextContent('Маркеров: 1');
    // Чужие склады не показывают кнопку удаления
    expect(screen.queryByTitle(/удалить из списка/i)).not.toBeInTheDocument();

    // Структурная проверка (не заменяет реальный тест на ширине 360–390px)
    expect(container.querySelector('.min-vh-100')).not.toBeNull();
    expect(container.querySelector('header.site-header')).not.toBeNull();
    expect(container.querySelector('footer.site-footer')).not.toBeNull();
    expect(container.querySelector('nav.navbar-expand-lg')).not.toBeNull();
  });

  it('TC-CAT-02 / TC-CAT-03: отправляет поиск в Strapi и сбрасывает фильтры', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(listRes());
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Южный/i);

    await user.type(screen.getByPlaceholderText(/Южный/i), 'Юж');
    await waitFor(() => {
      const lastUrl = new URL(fetchMock.mock.calls.at(-1)[0]);
      expect(lastUrl.searchParams.get('filters[$or][0][title][$containsi]')).toBe('Юж');
    });

    await user.click(screen.getByRole('button', { name: /сбросить фильтры/i }));
    await waitFor(() => {
      const lastUrl = new URL(fetchMock.mock.calls.at(-1)[0]);
      expect(lastUrl.searchParams.get('filters[$or][0][title][$containsi]')).toBeNull();
    });
  });

  it('TC-AUTH-01 / TC-AUTH-03 / TC-AUTH-04: регистрация, ошибка дубликата, выход и повторный вход', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url) => {
      if (String(url).includes('/api/warehouses')) {
        return Promise.resolve(listRes());
      }
      if (String(url).includes('/api/auth/local/register')) {
        const calls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/register')).length;
        return calls === 1
          ? Promise.resolve(jsonRes({ error: { message: 'Email or Username are already taken' } }, 400))
          : Promise.resolve(jsonRes({ jwt: 'reg-jwt', user: { id: 5, username: 'Иван', email: 'ivan@test.ru' } }));
      }
      if (String(url).includes('/api/auth/local')) {
        return Promise.resolve(jsonRes({ jwt: 'login-jwt', user: { id: 5, username: 'Иван', email: 'ivan@test.ru' } }));
      }
      return Promise.resolve(jsonRes({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const { container } = render(<App />);
    await screen.findByText(/Южный/i);

    // Открытие регистрации и ошибка дубликата (TC-AUTH-03)
    await user.click(screen.getByRole('button', { name: /^регистрация$/i }));
    await user.type(container.querySelector('form input[type="text"]'), 'Иван');
    await user.type(container.querySelector('form input[type="email"]'), 'taken@test.ru');
    await user.type(container.querySelector('form input[type="password"]'), 'password123');
    await user.click(screen.getByRole('button', { name: /создать аккаунт/i }));

    expect(await screen.findByText(/already taken/i)).toBeInTheDocument();
    expect(localStorage.getItem('strapi_jwt')).toBeNull();

    // Успешная регистрация (TC-AUTH-01)
    await user.click(screen.getByRole('button', { name: /создать аккаунт/i }));
    expect(await screen.findByText('Иван')).toBeInTheDocument();
    expect(localStorage.getItem('strapi_jwt')).toBe('reg-jwt');

    // После входа каталог перезапрашивается с JWT для расчёта isOwner
    await waitFor(() => {
      const authedCall = fetchMock.mock.calls.find(
        ([url, opts]) => String(url).includes('/api/warehouses') && opts?.headers?.Authorization === 'Bearer reg-jwt'
      );
      expect(authedCall).toBeTruthy();
    });

    // Выход и повторный вход (TC-AUTH-04)
    await user.click(screen.getByRole('button', { name: /выйти/i }));
    expect(localStorage.getItem('strapi_jwt')).toBeNull();

    await user.click(screen.getByRole('button', { name: /^вход$/i }));
    await user.type(container.querySelector('form input[type="email"]'), 'ivan@test.ru');
    await user.type(container.querySelector('form input[type="password"]'), 'password123');
    await user.click(screen.getByRole('button', { name: /^войти$/i }));

    expect(await screen.findByText('Иван')).toBeInTheDocument();
    expect(localStorage.getItem('strapi_jwt')).toBe('login-jwt');
  });

  it('TC-WH-02: без авторизации предлагает войти и не отправляет POST', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(listRes());
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Южный/i);

    await user.click(screen.getByRole('button', { name: /^добавить склад$/i }));
    expect(
      await screen.findByText(/войдите в систему, чтобы добавить склад/i)
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/название склада/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^войти$/i }));
    expect(await screen.findByRole('heading', { name: /вход в систему/i })).toBeInTheDocument();

    const postCalls = fetchMock.mock.calls.filter(([, opts]) => opts?.method === 'POST');
    expect(postCalls).toHaveLength(0);
  });

  it('TC-AUTH-07: обрабатывает 401 на битый JWT, очищает сессию и перезагружает каталог', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem('strapi_jwt', 'expired-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Тест' }));

    const fetchMock = vi.fn((url, opts = {}) => {
      if (opts.method === 'DELETE') {
        return Promise.resolve(jsonRes({ error: { message: 'Invalid token' } }, 401));
      }
      const authed = Boolean(opts.headers?.Authorization);
      return Promise.resolve(listRes(authed ? [OWN_ITEM] : [CATALOG_ITEM]));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Южный/i);

    await user.click(screen.getByTitle(/удалить из списка/i));
    expect(await screen.findByText(/сессия истекла|войдите/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(localStorage.getItem('strapi_jwt')).toBeNull();
    });

    // После сброса сессии каталог загружается публично и кнопка удаления исчезает
    await waitFor(() => {
      expect(screen.queryByTitle(/удалить из списка/i)).not.toBeInTheDocument();
    });
  });

  it('TC-WH-01 / TC-WH-03 / TC-WH-06: создаёт склад с координатами с карты, открывает фото и удаляет по documentId (204)', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const createdItem = {
      ...OWN_ITEM,
      id: 2,
      documentId: 'doc-new',
      title: 'Склад «Восток»',
      photo: null,
    };

    const fetchMock = vi.fn((url, opts = {}) => {
      const href = String(url);
      if (opts.method === 'POST') return Promise.resolve(jsonRes({ data: createdItem }, 201));
      if (opts.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      if (href.includes('/api/warehouses')) {
        const authed = Boolean(opts.headers?.Authorization);
        return Promise.resolve(listRes(authed ? [OWN_ITEM] : [CATALOG_ITEM]));
      }
      return Promise.resolve(jsonRes({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Южный/i);

    // Открытие карточки с фото (TC-WH-03)
    await user.click(screen.getByRole('button', { name: /детали/i }));
    const photoImg = screen.getByRole('img', { name: /Фотография склада.*Южный/i });
    expect(photoImg).toHaveAttribute('src', 'http://localhost:1337/uploads/south.jpg');

    await user.click(screen.getByRole('button', { name: /показать на карте/i }));
    await screen.findByText(/Южный/i);

    // Создание (TC-WH-01): координаты выбираем кликом на карте
    await openAddForm(user);
    await fillWarehouseFields(user, {
      title: 'Склад «Восток»',
      address: 'ул. Мира, 5',
      area: '800',
      price: '45000',
    });
    await user.click(document.getElementById('warehouse-heating'));
    await user.click(document.getElementById('warehouse-security'));
    await user.click(screen.getByRole('button', { name: /выбрать на карте/i }));

    const mapStub = screen.getByTestId('map-stub');
    expect(mapStub).toHaveAttribute('data-pick-mode', 'true');
    await user.click(within(mapStub).getByRole('button', { name: /клик по карте/i }));

    expect(mapStub).toHaveAttribute('data-pick-mode', 'false');
    expect(screen.getByLabelText(/широта/i)).toHaveValue(47.3);
    expect(screen.getByLabelText(/долгота/i)).toHaveValue(39.8);
    expect(screen.getByTestId('picked-coords')).toHaveTextContent('47.3,39.8');

    await user.click(screen.getByRole('button', { name: /сохранить склад/i }));
    expect(
      await screen.findByRole('heading', { name: /Склад «Восток»/i })
    ).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'POST');
    expect(postCall).toBeTruthy();
    expect(postCall[1].headers.Authorization).toBe('Bearer valid-jwt');
    expect(JSON.parse(postCall[1].body).data).toMatchObject({
      title: 'Склад «Восток»',
      address: 'ул. Мира, 5',
      latitude: 47.3,
      longitude: 39.8,
      area: 800,
      pricePerMonth: 45000,
      heating: true,
      ramp: false,
      security: true,
    });
    // Форма закрылась после успешного создания
    expect(screen.queryByLabelText(/название склада/i)).not.toBeInTheDocument();

    // Удаление по documentId с 204 No Content (TC-WH-06)
    const deleteButtons = screen.getAllByTitle(/удалить из списка/i);
    expect(deleteButtons).toHaveLength(2);
    await user.click(deleteButtons[0]);

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: /Склад «Восток»/i })
      ).not.toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/warehouses/doc-new'),
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('TC-WH-04: загружает фото в /api/upload и создаёт склад с photoId', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const uploadedFile = {
      id: 77,
      documentId: 'file-77',
      name: 'east.jpg',
      url: '/uploads/east.jpg',
      formats: { thumbnail: { url: '/uploads/thumbnail_east.jpg' } },
    };
    const createdItem = {
      ...OWN_ITEM,
      id: 3,
      documentId: 'doc-photo',
      title: 'Склад с фото',
      photo: uploadedFile,
    };

    const fetchMock = vi.fn((url, opts = {}) => {
      const href = String(url);
      if (href.includes('/api/upload')) {
        return Promise.resolve(jsonRes([uploadedFile], 201));
      }
      if (opts.method === 'POST' && href.includes('/api/warehouses')) {
        return Promise.resolve(jsonRes({ data: createdItem }, 201));
      }
      if (href.includes('/api/warehouses')) {
        return Promise.resolve(listRes([OWN_ITEM]));
      }
      return Promise.resolve(jsonRes({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Южный/i);

    await openAddForm(user);
    await fillWarehouseFields(user, {
      title: 'Склад с фото',
      address: 'ул. Фото, 7',
      area: '500',
      price: '40000',
    });
    await user.type(screen.getByLabelText(/широта/i), '47.25');
    await user.type(screen.getByLabelText(/долгота/i), '39.72');

    const photoFile = new File(['image-bytes'], 'east.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText(/фотография склада/i), photoFile);
    await user.click(screen.getByRole('button', { name: /сохранить склад/i }));

    expect(await screen.findByRole('heading', { name: /Склад с фото/i })).toBeInTheDocument();

    const uploadCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/upload'));
    expect(uploadCall).toBeTruthy();
    expect(uploadCall[1].method).toBe('POST');
    expect(uploadCall[1].headers.Authorization).toBe('Bearer valid-jwt');
    expect(uploadCall[1].body).toBeInstanceOf(FormData);
    expect(uploadCall[1].body.get('files')).toBe(photoFile);

    const createCall = fetchMock.mock.calls.find(
      ([url, opts]) => opts?.method === 'POST' && String(url).includes('/api/warehouses')
    );
    expect(JSON.parse(createCall[1].body).data.photo).toBe(77);

    // Новая миниатюра склада отображается в списке
    const createdHeading = screen.getByRole('heading', { name: /Склад с фото/i });
    const createdRow = createdHeading.closest('.list-group-item');
    const thumb = within(createdRow).getByRole('img', { name: /Фотография склада.*Склад с фото/i });
    expect(thumb).toHaveAttribute('src', 'http://localhost:1337/uploads/thumbnail_east.jpg');
  });

  it('TC-WH-05: скрывает кнопки удаления и редактирования у чужого склада и показывает у своего', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const foreignItem = {
      ...CATALOG_ITEM,
      id: 3,
      documentId: 'doc-foreign',
      title: 'Чужой склад',
      isOwner: false,
    };

    const fetchMock = vi.fn(() => Promise.resolve(listRes([OWN_ITEM, foreignItem])));
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByText(/Чужой склад/i);

    const ownRow = screen.getByText('Логистический комплекс «Южный»').closest('.list-group-item');
    const foreignRow = screen.getByText('Чужой склад').closest('.list-group-item');

    expect(within(ownRow).getByTitle(/удалить из списка/i)).toBeInTheDocument();
    expect(within(ownRow).getByTitle(/редактировать склад/i)).toBeInTheDocument();
    expect(within(foreignRow).queryByTitle(/удалить из списка/i)).not.toBeInTheDocument();
    expect(within(foreignRow).queryByTitle(/редактировать склад/i)).not.toBeInTheDocument();

    // В карточке чужого объекта кнопок управления тоже нет
    await user.click(within(foreignRow).getByRole('button', { name: /детали/i }));
    expect(await screen.findByRole('heading', { name: 'Чужой склад' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^редактировать$/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^удалить$/i })).not.toBeInTheDocument();
  });

  it('TC-WH-07: редактирует свой склад: подставляет данные, берёт координаты с карты и отправляет PUT', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const updatedItem = {
      ...OWN_ITEM,
      title: 'Обновлённый «Южный»',
      warehouseClass: 'B',
      address: 'ул. Новая, 10',
      latitude: 47.3,
      longitude: 39.8,
      area: 1500,
      pricePerMonth: 70000,
      heating: false,
      ramp: true,
      security: false,
      phone: '+7 (863) 111-22-33',
      email: 'new@skladplus.ru',
      description: 'Обновлённое описание склада',
    };

    const fetchMock = vi.fn((url, opts = {}) => {
      const href = String(url);
      if (opts.method === 'PUT') return Promise.resolve(jsonRes({ data: updatedItem }));
      if (href.includes('/api/warehouses')) return Promise.resolve(listRes([OWN_ITEM]));
      return Promise.resolve(jsonRes({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('heading', { name: /Логистический комплекс «Южный»/i });

    await user.click(screen.getByTitle(/редактировать склад/i));

    expect(
      await screen.findByRole('heading', { name: /редактирование склада/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^название склада$/i)).toHaveValue(OWN_ITEM.title);
    expect(document.getElementById('warehouse-class')).toHaveValue('A');
    expect(screen.getByLabelText(/^площадь/i)).toHaveValue(1200);
    expect(screen.getByLabelText(/^адрес$/i)).toHaveValue(OWN_ITEM.address);
    expect(screen.getByLabelText(/^ставка/i)).toHaveValue(65000);
    expect(screen.getByLabelText(/телефон/i)).toHaveValue(OWN_ITEM.phone);
    expect(screen.getByLabelText(/электронная почта/i)).toHaveValue(OWN_ITEM.email);
    expect(screen.getByLabelText(/описание/i)).toHaveValue(OWN_ITEM.description);
    expect(document.getElementById('warehouse-heating')).toBeChecked();
    expect(document.getElementById('warehouse-ramp')).toBeChecked();
    expect(document.getElementById('warehouse-security')).toBeChecked();
    expect(screen.getByLabelText(/широта/i)).toHaveValue(47.2015);
    expect(screen.getByLabelText(/долгота/i)).toHaveValue(39.7128);
    expect(screen.getByAltText(/предпросмотр фотографии склада/i)).toHaveAttribute(
      'src',
      'http://localhost:1337/uploads/south.jpg'
    );
    expect(screen.getByTestId('picked-coords')).toHaveTextContent('47.2015,39.7128');

    const titleInput = screen.getByLabelText(/^название склада$/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Обновлённый «Южный»');
    await user.selectOptions(document.getElementById('warehouse-class'), 'B');
    const areaInput = screen.getByLabelText(/^площадь/i);
    await user.clear(areaInput);
    await user.type(areaInput, '1500');
    const addressInput = screen.getByLabelText(/^адрес$/i);
    await user.clear(addressInput);
    await user.type(addressInput, 'ул. Новая, 10');
    const priceInput = screen.getByLabelText(/^ставка/i);
    await user.clear(priceInput);
    await user.type(priceInput, '70000');
    const phoneInput = screen.getByLabelText(/телефон/i);
    await user.clear(phoneInput);
    await user.type(phoneInput, '+7 (863) 111-22-33');
    const emailInput = screen.getByLabelText(/электронная почта/i);
    await user.clear(emailInput);
    await user.type(emailInput, 'new@skladplus.ru');
    const descriptionInput = screen.getByLabelText(/описание/i);
    await user.clear(descriptionInput);
    await user.type(descriptionInput, 'Обновлённое описание склада');
    await user.click(document.getElementById('warehouse-heating'));
    await user.click(document.getElementById('warehouse-security'));

    // Координаты меняем кликом по карте
    await user.click(screen.getByRole('button', { name: /выбрать на карте/i }));
    const mapStub = screen.getByTestId('map-stub');
    expect(mapStub).toHaveAttribute('data-pick-mode', 'true');
    await user.click(within(mapStub).getByRole('button', { name: /клик по карте/i }));
    expect(mapStub).toHaveAttribute('data-pick-mode', 'false');
    expect(screen.getByLabelText(/широта/i)).toHaveValue(47.3);
    expect(screen.getByLabelText(/долгота/i)).toHaveValue(39.8);
    expect(screen.getByTestId('picked-coords')).toHaveTextContent('47.3,39.8');

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));

    expect(
      await screen.findByText('Склад «Обновлённый «Южный»» обновлён.')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Обновлённый «Южный»/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /редактирование склада/i })
    ).not.toBeInTheDocument();

    const putCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PUT');
    expect(putCall).toBeTruthy();
    expect(putCall[0]).toBe(`${'http://localhost:1337'}/api/warehouses/doc-1?populate=photo`);
    expect(putCall[1].headers.Authorization).toBe('Bearer valid-jwt');
    const putData = JSON.parse(putCall[1].body).data;
    expect(putData).toMatchObject({
      title: 'Обновлённый «Южный»',
      warehouseClass: 'B',
      address: 'ул. Новая, 10',
      latitude: 47.3,
      longitude: 39.8,
      area: 1500,
      pricePerMonth: 70000,
      heating: false,
      ramp: true,
      security: false,
      phone: '+7 (863) 111-22-33',
      email: 'new@skladplus.ru',
      description: 'Обновлённое описание склада',
    });
    // Фото не менялось — поле photo в запросе отсутствует
    expect(putData.photo).toBeUndefined();
    expect(fetchMock.mock.calls.some(([, opts]) => opts?.method === 'POST')).toBe(false);
  });

  it('TC-WH-08: при редактировании загружает новое фото и отправляет его id', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const uploadedFile = {
      id: 88,
      documentId: 'file-88',
      name: 'new-photo.jpg',
      url: '/uploads/new-photo.jpg',
      formats: { thumbnail: { url: '/uploads/thumbnail_new_photo.jpg' } },
    };
    const updatedItem = { ...OWN_ITEM, photo: uploadedFile };

    const fetchMock = vi.fn((url, opts = {}) => {
      const href = String(url);
      if (href.includes('/api/upload')) return Promise.resolve(jsonRes([uploadedFile], 201));
      if (opts.method === 'PUT') return Promise.resolve(jsonRes({ data: updatedItem }));
      if (href.includes('/api/warehouses')) return Promise.resolve(listRes([OWN_ITEM]));
      return Promise.resolve(jsonRes({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('heading', { name: /Логистический комплекс «Южный»/i });
    await user.click(screen.getByTitle(/редактировать склад/i));
    await screen.findByRole('heading', { name: /редактирование склада/i });

    const newPhoto = new File(['new-image'], 'new-photo.jpg', { type: 'image/jpeg' });
    await user.upload(screen.getByLabelText(/фотография склада/i), newPhoto);
    expect(screen.getByRole('button', { name: /удалить фото/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));
    expect(
      await screen.findByText('Склад «Логистический комплекс «Южный»» обновлён.')
    ).toBeInTheDocument();

    const uploadCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/upload'));
    expect(uploadCall).toBeTruthy();
    expect(uploadCall[1].method).toBe('POST');
    expect(uploadCall[1].headers.Authorization).toBe('Bearer valid-jwt');
    expect(uploadCall[1].body).toBeInstanceOf(FormData);
    expect(uploadCall[1].body.get('files')).toBe(newPhoto);

    const putCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PUT');
    expect(JSON.parse(putCall[1].body).data.photo).toBe(88);

    // В списке появилась новая миниатюра
    const thumb = await screen.findByRole('img', { name: new RegExp(`Фотография склада.*${OWN_ITEM.title}`, 'i') });
    expect(thumb).toHaveAttribute(
      'src',
      'http://localhost:1337/uploads/thumbnail_new_photo.jpg'
    );
  });

  it('TC-WH-09: при редактировании удаляет текущее фото (photo: null), а отмена не отправляет запрос', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const updatedItem = { ...OWN_ITEM, photo: null };
    const fetchMock = vi.fn((url, opts = {}) => {
      if (opts.method === 'PUT') return Promise.resolve(jsonRes({ data: updatedItem }));
      return Promise.resolve(listRes([OWN_ITEM]));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('heading', { name: /Логистический комплекс «Южный»/i });
    await user.click(screen.getByTitle(/редактировать склад/i));
    await screen.findByRole('heading', { name: /редактирование склада/i });

    // Отмена закрывает форму и не отправляет запрос
    await user.click(screen.getAllByRole('button', { name: /^отмена$/i })[0]);
    expect(
      screen.queryByRole('heading', { name: /редактирование склада/i })
    ).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, opts]) => opts?.method === 'PUT')).toBe(false);

    // Повторно открываем форму и удаляем текущее фото
    await user.click(screen.getByTitle(/редактировать склад/i));
    await screen.findByRole('heading', { name: /редактирование склада/i });
    expect(screen.getByAltText(/предпросмотр фотографии склада/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /удалить фото/i }));
    expect(screen.queryByAltText(/предпросмотр фотографии склада/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/текущее фото будет удалено после сохранения/i)
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /сохранить изменения/i }));
    expect(
      await screen.findByText('Склад «Логистический комплекс «Южный»» обновлён.')
    ).toBeInTheDocument();

    const putCall = fetchMock.mock.calls.find(([, opts]) => opts?.method === 'PUT');
    expect(JSON.parse(putCall[1].body).data.photo).toBeNull();
    expect(screen.queryByRole('img', { name: OWN_ITEM.title })).not.toBeInTheDocument();
  });

  it('TC-WH-10: удаление спрашивает подтверждение и не вызывает DELETE при отказе', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    const fetchMock = vi.fn((url, opts = {}) => {
      if (opts.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(listRes([OWN_ITEM]));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('heading', { name: /Логистический комплекс «Южный»/i });

    await user.click(screen.getByTitle(/удалить из списка/i));
    expect(confirmSpy).toHaveBeenCalledWith(
      'Удалить склад «Логистический комплекс «Южный»»? Это действие нельзя отменить.'
    );
    expect(fetchMock.mock.calls.some(([, opts]) => opts?.method === 'DELETE')).toBe(false);
    expect(
      screen.getByRole('heading', { name: /Логистический комплекс «Южный»/i })
    ).toBeInTheDocument();

    confirmSpy.mockReturnValue(true);
    await user.click(screen.getByTitle(/удалить из списка/i));
    expect(
      await screen.findByText('Склад «Логистический комплекс «Южный»» удалён.')
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Логистический комплекс «Южный»/i })
    ).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/warehouses/doc-1'),
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('TC-WH-07: из карточки своего объекта владелец переходит к редактированию', async () => {
    const user = userEvent.setup();
    localStorage.setItem('strapi_jwt', 'valid-jwt');
    localStorage.setItem('strapi_user', JSON.stringify({ id: 1, username: 'Арендодатель' }));

    const fetchMock = vi.fn((url, opts = {}) => {
      const authed = Boolean(opts?.headers?.Authorization);
      return Promise.resolve(listRes(authed ? [OWN_ITEM] : [CATALOG_ITEM]));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);
    await screen.findByRole('heading', { name: /Логистический комплекс «Южный»/i });

    await user.click(screen.getByRole('button', { name: /детали/i }));
    expect(await screen.findByRole('heading', { name: OWN_ITEM.title })).toBeInTheDocument();

    const editButton = screen.getByRole('button', { name: /^редактировать$/i });
    expect(editButton).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^удалить$/i })).toBeInTheDocument();

    await user.click(editButton);
    expect(
      await screen.findByRole('heading', { name: /редактирование склада/i })
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^название склада$/i)).toHaveValue(OWN_ITEM.title);
  });
});
