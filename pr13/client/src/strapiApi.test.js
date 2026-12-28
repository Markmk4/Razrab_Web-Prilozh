import { describe, it, expect, vi } from 'vitest';
import {
  STRAPI_URL,
  mapStrapiWarehouse,
  fetchWarehouses,
  createWarehouse,
  updateWarehouse,
  uploadWarehousePhoto,
  deleteWarehouse,
  loginUser,
  registerUser,
} from './strapiApi';

const EMPTY_FILTERS = {
  warehouseClass: 'ALL',
  maxPrice: '',
  minArea: '',
  heating: false,
  ramp: false,
  security: false,
};

describe('strapiApi — маппинг и контракт Strapi 5', () => {
  it('TC-CAT-01: преобразует плоский объект Strapi 5 (без attributes) и относительный photo.url', () => {
    // Входные данные — «плоский» ответ Strapi 5: булевы поля и media-объект photo на верхнем уровне
    const mapped = mapStrapiWarehouse({
      id: 1,
      documentId: 'doc-1',
      title: 'Комплекс «Южный»',
      warehouseClass: 'A',
      address: 'ул. 1-я Луговая, 42',
      latitude: 47.2015,
      longitude: 39.7128,
      area: 1200,
      pricePerMonth: 65000,
      heating: true,
      ramp: false,
      security: true,
      phone: '+7 (863) 200-11-22',
      email: 'south@skladplus.ru',
      description: 'Тёплый склад',
      photo: { url: '/uploads/south.jpg' },
    });

    expect(mapped).toEqual({
      id: 1,
      documentId: 'doc-1',
      title: 'Комплекс «Южный»',
      warehouseClass: 'A',
      address: 'ул. 1-я Луговая, 42',
      latitude: 47.2015,
      longitude: 39.7128,
      coords: [47.2015, 39.7128],
      area: 1200,
      pricePerMonth: 65000,
      features: { heating: true, ramp: false, security: true },
      phone: '+7 (863) 200-11-22',
      email: 'south@skladplus.ru',
      description: 'Тёплый склад',
      photoUrl: `${STRAPI_URL}/uploads/south.jpg`,
      photoThumbUrl: `${STRAPI_URL}/uploads/south.jpg`,
      isOwner: false,
    });
  });

  it('TC-WH-04: переносит признак владельца isOwner из ответа Strapi', () => {
    const mapped = mapStrapiWarehouse({
      id: 5,
      documentId: 'doc-5',
      latitude: 47.2,
      longitude: 39.7,
      isOwner: true,
    });

    expect(mapped.isOwner).toBe(true);
  });

  it('TC-WH-03: сохраняет абсолютный URL фото и возвращает null при отсутствии photo', () => {
    const withAbsolute = mapStrapiWarehouse({
      id: 2,
      documentId: 'doc-2',
      latitude: 47.2,
      longitude: 39.7,
      photo: { url: 'https://cdn.example.com/wh.png' },
    });
    const withoutPhoto = mapStrapiWarehouse({
      id: 3,
      documentId: 'doc-3',
      latitude: 47.2,
      longitude: 39.7,
      photo: null,
    });

    expect(withAbsolute.photoUrl).toBe('https://cdn.example.com/wh.png');
    expect(withoutPhoto.photoUrl).toBeNull();
  });

  it('TC-CAT-01: запрашивает каталог с populate=photo без заголовка Authorization', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const items = await fetchWarehouses({ searchQuery: '', filters: EMPTY_FILTERS });

    expect(items).toEqual([]);
    const [rawUrl, options] = fetchMock.mock.calls[0];
    const url = new URL(rawUrl);
    expect(url.pathname).toBe('/api/warehouses');
    expect(url.searchParams.get('populate')).toBe('photo');
    expect(url.searchParams.get('sort')).toBe('createdAt:desc');
    expect(options?.headers?.Authorization).toBeUndefined();
  });

  it('TC-WH-04: передаёт Bearer JWT при загрузке каталога, чтобы получить isOwner', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchWarehouses({ searchQuery: '', filters: EMPTY_FILTERS, token: 'jwt-123' });

    const [, options] = fetchMock.mock.calls[0];
    expect(options?.headers?.Authorization).toBe('Bearer jwt-123');
  });

  it('TC-CAT-02 / TC-CAT-03: передаёт поиск ($or/$containsi) и все фильтры в Strapi 5', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: [], meta: {} }), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchWarehouses({
      searchQuery: ' Южный ',
      filters: {
        warehouseClass: 'A',
        maxPrice: '70000',
        minArea: '500',
        heating: true,
        ramp: true,
        security: true,
      },
    });

    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('filters[$or][0][title][$containsi]')).toBe('Южный');
    expect(url.searchParams.get('filters[$or][1][address][$containsi]')).toBe('Южный');
    expect(url.searchParams.get('filters[$or][2][description][$containsi]')).toBe('Южный');
    expect(url.searchParams.get('filters[warehouseClass][$eq]')).toBe('A');
    expect(url.searchParams.get('filters[pricePerMonth][$lte]')).toBe('70000');
    expect(url.searchParams.get('filters[area][$gte]')).toBe('500');
    expect(url.searchParams.get('filters[heating][$eq]')).toBe('true');
    expect(url.searchParams.get('filters[ramp][$eq]')).toBe('true');
    expect(url.searchParams.get('filters[security][$eq]')).toBe('true');
  });

  it('TC-WH-01: отправляет POST /api/warehouses с обёрткой data и Bearer JWT', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: 10,
            documentId: 'doc-10',
            title: 'Новый склад',
            warehouseClass: 'B',
            address: 'ул. Примерная, 1',
            latitude: 47.25,
            longitude: 39.72,
            area: 300,
            pricePerMonth: 25000,
            heating: true,
            ramp: false,
            security: true,
          },
        }),
        { status: 201 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const created = await createWarehouse(
      {
        title: 'Новый склад',
        warehouseClass: 'B',
        address: 'ул. Примерная, 1',
        coords: [47.25, 39.72],
        area: 300,
        pricePerMonth: 25000,
        features: { heating: true, ramp: false, security: true },
      },
      'jwt-123'
    );

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`${STRAPI_URL}/api/warehouses?populate=photo`);
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer jwt-123');
    expect(JSON.parse(options.body).data).toMatchObject({
      title: 'Новый склад',
      latitude: 47.25,
      longitude: 39.72,
      pricePerMonth: 25000,
    });
    expect(JSON.parse(options.body).data.photo).toBeUndefined();
    expect(created.documentId).toBe('doc-10');
  });

  it('TC-WH-04: загружает фото в /api/upload и передаёт photoId при создании склада', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: 77,
              documentId: 'file-77',
              name: 'warehouse.jpg',
              url: '/uploads/warehouse.jpg',
              formats: { thumbnail: { url: '/uploads/thumbnail_warehouse.jpg' } },
            },
          ]),
          { status: 201 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              id: 20,
              documentId: 'doc-20',
              title: 'Склад с фото',
              warehouseClass: 'A',
              address: 'ул. Фото, 7',
              latitude: 47.3,
              longitude: 39.8,
              area: 500,
              pricePerMonth: 40000,
              isOwner: true,
              photo: {
                url: '/uploads/warehouse.jpg',
                formats: { thumbnail: { url: '/uploads/thumbnail_warehouse.jpg' } },
              },
            },
          }),
          { status: 201 }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['image-bytes'], 'warehouse.jpg', { type: 'image/jpeg' });
    const uploaded = await uploadWarehousePhoto(file, 'jwt-123');
    expect(uploaded.id).toBe(77);

    const [uploadUrl, uploadOptions] = fetchMock.mock.calls[0];
    expect(uploadUrl).toBe(`${STRAPI_URL}/api/upload`);
    expect(uploadOptions.method).toBe('POST');
    expect(uploadOptions.headers.Authorization).toBe('Bearer jwt-123');
    expect(uploadOptions.body).toBeInstanceOf(FormData);
    expect(uploadOptions.body.get('files')).toBe(file);

    const created = await createWarehouse(
      {
        title: 'Склад с фото',
        warehouseClass: 'A',
        address: 'ул. Фото, 7',
        coords: [47.3, 39.8],
        area: 500,
        pricePerMonth: 40000,
        photoId: uploaded.id,
      },
      'jwt-123'
    );

    const [, createOptions] = fetchMock.mock.calls[1];
    expect(JSON.parse(createOptions.body).data.photo).toBe(77);
    expect(created.photoUrl).toBe(`${STRAPI_URL}/uploads/warehouse.jpg`);
    expect(created.photoThumbUrl).toBe(`${STRAPI_URL}/uploads/thumbnail_warehouse.jpg`);
    expect(created.isOwner).toBe(true);
  });

  it('TC-WH-04: не позволяет загрузить фото без авторизации', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['image-bytes'], 'warehouse.jpg', { type: 'image/jpeg' });
    await expect(uploadWarehousePhoto(file, '')).rejects.toThrow(/войдите в систему/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC-WH-07: обновляет склад через PUT по documentId с populate=photo и Bearer JWT', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: 10,
            documentId: 'doc-10',
            title: 'Обновлённый склад',
            warehouseClass: 'A',
            address: 'ул. Новая, 2',
            latitude: 47.3,
            longitude: 39.8,
            area: 600,
            pricePerMonth: 50000,
            heating: false,
            ramp: true,
            security: true,
            photo: {
              url: '/uploads/updated.jpg',
              formats: { thumbnail: { url: '/uploads/thumbnail_updated.jpg' } },
            },
            isOwner: true,
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const updated = await updateWarehouse(
      'doc-10',
      {
        title: 'Обновлённый склад',
        warehouseClass: 'A',
        address: 'ул. Новая, 2',
        coords: [47.3, 39.8],
        area: 600,
        pricePerMonth: 50000,
        features: { heating: false, ramp: true, security: true },
        photoId: 77,
      },
      'jwt-123'
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(`${STRAPI_URL}/api/warehouses/doc-10?populate=photo`);
    expect(options.method).toBe('PUT');
    expect(options.headers.Authorization).toBe('Bearer jwt-123');
    expect(JSON.parse(options.body).data).toMatchObject({
      title: 'Обновлённый склад',
      latitude: 47.3,
      longitude: 39.8,
      area: 600,
      pricePerMonth: 50000,
      heating: false,
      ramp: true,
      security: true,
      photo: 77,
    });
    expect(updated.title).toBe('Обновлённый склад');
    expect(updated.photoUrl).toBe(`${STRAPI_URL}/uploads/updated.jpg`);
    expect(updated.photoThumbUrl).toBe(`${STRAPI_URL}/uploads/thumbnail_updated.jpg`);
    expect(updated.isOwner).toBe(true);
  });

  it('TC-WH-09: передаёт photo: null при удалении фото и не добавляет photo без изменений', async () => {
    const updateResponse = () =>
      new Response(
        JSON.stringify({
          data: {
            id: 10,
            documentId: 'doc-10',
            title: 'Склад',
            latitude: 47.3,
            longitude: 39.8,
            area: 600,
            pricePerMonth: 50000,
            photo: null,
            isOwner: true,
          },
        }),
        { status: 200 }
      );
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(updateResponse())
      .mockResolvedValueOnce(updateResponse());
    vi.stubGlobal('fetch', fetchMock);

    const base = {
      title: 'Склад',
      warehouseClass: 'B',
      address: 'ул. Тест, 1',
      coords: [47.3, 39.8],
      area: 600,
      pricePerMonth: 50000,
    };

    await updateWarehouse('doc-10', { ...base, photoId: null }, 'jwt-123');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).data.photo).toBeNull();

    await updateWarehouse('doc-10', base, 'jwt-123');
    const dataWithoutEmail = JSON.parse(fetchMock.mock.calls[1][1].body).data;
    expect(dataWithoutEmail).not.toHaveProperty('photo');
    expect(dataWithoutEmail).not.toHaveProperty('email');
  });

  it('TC-WH-09: очищает email через null при редактировании и сохраняет 0 в ставке', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            id: 10,
            documentId: 'doc-10',
            title: 'Бесплатный склад',
            latitude: 47.3,
            longitude: 39.8,
            area: 600,
            pricePerMonth: 0,
            email: null,
            isOwner: true,
          },
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await updateWarehouse(
      'doc-10',
      {
        title: 'Бесплатный склад',
        warehouseClass: 'B',
        address: 'ул. Тест, 1',
        coords: [47.3, 39.8],
        area: 600,
        pricePerMonth: 0,
        email: '',
      },
      'jwt-123'
    );

    const data = JSON.parse(fetchMock.mock.calls[0][1].body).data;
    expect(data.email).toBeNull();
    expect(data.pricePerMonth).toBe(0);
  });

  it('TC-WH-07: не позволяет обновить склад без авторизации или без documentId', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const base = {
      title: 'Склад',
      address: 'ул. Тест, 1',
      coords: [47.3, 39.8],
      area: 600,
      pricePerMonth: 50000,
    };

    await expect(updateWarehouse('doc-10', base, '')).rejects.toThrow(/войдите в систему/i);
    await expect(updateWarehouse('', base, 'jwt-123')).rejects.toThrow(/documentId/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('TC-WH-05: пробрасывает 403 при попытке изменить чужой склад', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { status: 403, name: 'ForbiddenError', message: 'Вы можете изменять и удалять только свои склады.' },
        }),
        { status: 403 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      updateWarehouse(
        'doc-foreign',
        {
          title: 'Чужой склад',
          address: 'ул. Тест, 1',
          coords: [47.3, 39.8],
          area: 600,
          pricePerMonth: 50000,
        },
        'jwt-123'
      )
    ).rejects.toMatchObject({
      status: 403,
      message: expect.stringContaining('только свои склады'),
    });
  });

  it('TC-WH-06: удаляет склад по documentId и не падает на ответе 204 No Content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(deleteWarehouse('doc-10', 'jwt-123')).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      `${STRAPI_URL}/api/warehouses/doc-10`,
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-123' }),
      })
    );
  });

  it('TC-AUTH-07: выбрасывает сообщение ошибки при ответе 401 на битый JWT', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Invalid token' } }), { status: 401 })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(deleteWarehouse('doc-10', 'bad-jwt')).rejects.toThrow('Invalid token');
  });

  it('TC-AUTH-01 / TC-AUTH-03 / TC-AUTH-04: регистрация, вход и обработка ошибки Strapi', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ jwt: 'reg-jwt', user: { id: 1, username: 'Иван', email: 'ivan@test.ru' } }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ jwt: 'login-jwt', user: { id: 1, username: 'Иван', email: 'ivan@test.ru' } }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Invalid identifier or password' } }),
          { status: 400 }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const reg = await registerUser({ username: 'Иван', email: 'ivan@test.ru', password: 'password123' });
    expect(reg.jwt).toBe('reg-jwt');
    expect(fetchMock.mock.calls[0][0]).toBe(`${STRAPI_URL}/api/auth/local/register`);

    const login = await loginUser('ivan@test.ru', 'password123');
    expect(login.jwt).toBe('login-jwt');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      identifier: 'ivan@test.ru',
      password: 'password123',
    });

    await expect(loginUser('ivan@test.ru', 'wrong')).rejects.toThrow('Invalid identifier or password');
  });
});