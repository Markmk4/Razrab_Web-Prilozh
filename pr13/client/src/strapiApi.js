/**
 * Адаптер REST API Strapi 5 для прототипа маркетплейса «Склад+».
 * Работает с плоским форматом ответа Strapi 5 (без обёртки attributes).
 */

export const STRAPI_URL = (import.meta.env.VITE_STRAPI_URL || 'http://localhost:1337').replace(/\/+$/, '');

/**
 * Специальный класс ошибки для различения статусов HTTP (особенно 401/403).
 */
export class StrapiApiError extends Error {
  constructor(message, status = 0, code = null) {
    super(message);
    this.name = 'StrapiApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Преобразует относительный путь Strapi (/uploads/...) в абсолютный URL.
 */
function resolveMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  return `${STRAPI_URL}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
}

/**
 * Приводит плоскую запись Strapi 5 коллекции Warehouse к формату фронтенда.
 */
export function mapStrapiWarehouse(item) {
  if (!item || typeof item !== 'object') return null;

  const lat = Number(item.latitude);
  const lng = Number(item.longitude);

  const photo = item.photo && typeof item.photo === 'object' ? item.photo : null;
  const photoUrl = resolveMediaUrl(photo?.url);
  const photoThumbUrl = resolveMediaUrl(
    photo?.formats?.thumbnail?.url || photo?.formats?.small?.url || photo?.url
  );

  return {
    id: item.id,
    documentId: item.documentId || String(item.id),
    title: item.title || '',
    warehouseClass: item.warehouseClass || 'B',
    address: item.address || '',
    latitude: lat,
    longitude: lng,
    coords: [lat, lng],
    area: Number(item.area) || 0,
    pricePerMonth: Number(item.pricePerMonth) || 0,
    features: {
      heating: Boolean(item.heating),
      ramp: Boolean(item.ramp),
      security: Boolean(item.security)
    },
    phone: item.phone || '',
    email: item.email || '',
    description: item.description || '',
    photoUrl,
    photoThumbUrl,
    isOwner: Boolean(item.isOwner)
  };
}

/**
 * Безопасный разбор ответа fetch: корректно обрабатывает 204 No Content и пустое тело.
 */
async function parseStrapiResponse(res) {
  if (res.status === 204) {
    return null;
  }

  const text = await res.text();
  let data = null;

  if (text && text.trim().length > 0) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new StrapiApiError(`Ошибка сервера (HTTP ${res.status}).`, res.status);
      }
      throw new StrapiApiError('Некорректный JSON в ответе от сервера Strapi.', res.status);
    }
  }

  if (!res.ok) {
    const apiMessage = data?.error?.message;
    let message = apiMessage || `Ошибка запроса (HTTP ${res.status}).`;

    if (res.status === 401) {
      message = apiMessage
        ? `Требуется авторизация (401): ${apiMessage}`
        : 'Сессия недействительна или истекла. Пожалуйста, войдите в систему снова.';
    } else if (res.status === 403) {
      message = apiMessage
        ? `Недостаточно прав (403): ${apiMessage}`
        : 'Доступ запрещён. Проверьте права роли в Strapi Admin или выполните вход.';
    } else if (res.status === 404) {
      message = apiMessage || 'Запрошенный объект или эндпоинт не найден (404).';
    } else if (res.status >= 500) {
      message = apiMessage || 'Внутренняя ошибка сервера Strapi (500).';
    }

    throw new StrapiApiError(message, res.status, data?.error?.name || null);
  }

  return data;
}

/**
 * Загружает список складов с учётом поиска и фильтров.
 */
export async function fetchWarehouses({ searchQuery = '', filters = {}, signal, token } = {}) {
  const params = new URLSearchParams();
  params.set('populate', 'photo');
  params.set('sort', 'createdAt:desc');
  params.set('pagination[pageSize]', '100');

  const trimmedQuery = String(searchQuery || '').trim();
  if (trimmedQuery) {
    params.set('filters[$or][0][title][$containsi]', trimmedQuery);
    params.set('filters[$or][1][address][$containsi]', trimmedQuery);
    params.set('filters[$or][2][description][$containsi]', trimmedQuery);
  }

  if (filters.warehouseClass && filters.warehouseClass !== 'ALL') {
    params.set('filters[warehouseClass][$eq]', filters.warehouseClass);
  }

  if (filters.maxPrice !== '' && filters.maxPrice !== null && filters.maxPrice !== undefined) {
    const maxPrice = Number(filters.maxPrice);
    if (Number.isFinite(maxPrice) && maxPrice >= 0) {
      params.set('filters[pricePerMonth][$lte]', String(maxPrice));
    }
  }

  if (filters.minArea !== '' && filters.minArea !== null && filters.minArea !== undefined) {
    const minArea = Number(filters.minArea);
    if (Number.isFinite(minArea) && minArea >= 0) {
      params.set('filters[area][$gte]', String(minArea));
    }
  }

  if (filters.heating) {
    params.set('filters[heating][$eq]', 'true');
  }
  if (filters.ramp) {
    params.set('filters[ramp][$eq]', 'true');
  }
  if (filters.security) {
    params.set('filters[security][$eq]', 'true');
  }

  let res;
  try {
    const headers = { Accept: 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    res = await fetch(`${STRAPI_URL}/api/warehouses?${params.toString()}`, {
      method: 'GET',
      headers,
      signal
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new StrapiApiError(
      `Не удалось подключиться к Strapi по адресу ${STRAPI_URL}. Убедитесь, что сервер запущен.`
    );
  }

  const payload = await parseStrapiResponse(res);
  if (!payload || !Array.isArray(payload.data)) {
    throw new StrapiApiError('Неожиданный формат ответа от /api/warehouses (ожидался массив data).');
  }

  return payload.data.map(mapStrapiWarehouse).filter(Boolean);
}

/**
 * Формирует тело запроса data для создания или изменения склада.
 */
function buildWarehouseData(warehouse) {
  const coords = Array.isArray(warehouse.coords) ? warehouse.coords : [];
  const latitude = Number(warehouse.latitude ?? coords[0]);
  const longitude = Number(warehouse.longitude ?? coords[1]);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new StrapiApiError('Указаны некорректные координаты склада.');
  }

  // Числовые поля: 0 — допустимая ставка, поэтому не заменяем её значением по умолчанию
  const areaNumber = warehouse.area === '' || warehouse.area == null ? NaN : Number(warehouse.area);
  const priceNumber =
    warehouse.pricePerMonth === '' || warehouse.pricePerMonth == null
      ? NaN
      : Number(warehouse.pricePerMonth);

  const data = {
    title: String(warehouse.title || '').trim(),
    warehouseClass: warehouse.warehouseClass || 'B',
    address: String(warehouse.address || '').trim(),
    latitude,
    longitude,
    area: Math.round(Number.isFinite(areaNumber) ? areaNumber : 300),
    pricePerMonth: Math.round(Number.isFinite(priceNumber) ? priceNumber : 25000),
    heating: Boolean(warehouse.features?.heating ?? warehouse.heating),
    ramp: Boolean(warehouse.features?.ramp ?? warehouse.ramp),
    security: Boolean(warehouse.features?.security ?? warehouse.security),
    phone: warehouse.phone ? String(warehouse.phone).trim() : '',
    description: warehouse.description ? String(warehouse.description).trim() : ''
  };

  if (warehouse.photoId !== undefined && warehouse.photoId !== null && warehouse.photoId !== '') {
    data.photo = warehouse.photoId;
  }

  return data;
}

/**
 * Нормализует email склада (пустая строка означает отсутствие email).
 */
function normalizeEmail(warehouse) {
  return warehouse.email ? String(warehouse.email).trim() : '';
}

/**
 * Создаёт новый склад в Strapi 5 (требуется JWT авторизованного пользователя).
 */
export async function createWarehouse(warehouse, token) {
  if (!token) {
    throw new StrapiApiError('Войдите в систему, чтобы добавить склад.', 401);
  }

  const data = buildWarehouseData(warehouse);
  const email = normalizeEmail(warehouse);
  if (email) {
    data.email = email;
  }
  const body = { data };

  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/warehouses?populate=photo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(body)
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  const payload = await parseStrapiResponse(res);
  if (!payload?.data) {
    throw new StrapiApiError('Сервер не вернул данные созданного склада.');
  }

  return mapStrapiWarehouse(payload.data);
}

/**
 * Обновляет существующий склад в Strapi 5 по documentId (требуется JWT владельца).
 * Передайте photoId для замены фото или photoId: null, чтобы удалить фотографию.
 */
export async function updateWarehouse(documentId, warehouse, token) {
  if (!token) {
    throw new StrapiApiError('Войдите в систему, чтобы изменить склад.', 401);
  }
  if (!documentId) {
    throw new StrapiApiError('Не указан идентификатор склада (documentId) для изменения.');
  }

  const data = buildWarehouseData(warehouse);
  if (Object.prototype.hasOwnProperty.call(warehouse, 'photoId')) {
    if (warehouse.photoId === null || warehouse.photoId === '') {
      data.photo = null;
    } else if (warehouse.photoId !== undefined) {
      data.photo = warehouse.photoId;
    }
  }
  // Strapi не принимает пустую строку для email, поэтому для очистки передаём null
  if (Object.prototype.hasOwnProperty.call(warehouse, 'email')) {
    data.email = normalizeEmail(warehouse) || null;
  }

  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/warehouses/${encodeURIComponent(documentId)}?populate=photo`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ data })
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  const payload = await parseStrapiResponse(res);
  if (!payload?.data) {
    throw new StrapiApiError('Сервер не вернул данные обновлённого склада.');
  }

  return mapStrapiWarehouse(payload.data);
}

/**
 * Загружает фотографию склада в медиабиблиотеку Strapi (POST /api/upload).
 * Возвращает объект загруженного файла (id, documentId, url и т.д.).
 */
export async function uploadWarehousePhoto(file, token) {
  if (!token) {
    throw new StrapiApiError('Войдите в систему, чтобы загрузить фотографию склада.', 401);
  }
  if (!file) {
    throw new StrapiApiError('Не выбран файл фотографии.');
  }

  const formData = new FormData();
  formData.append('files', file);

  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/upload`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: formData
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  const payload = await parseStrapiResponse(res);
  const uploaded = Array.isArray(payload)
    ? payload[0]
    : Array.isArray(payload?.data)
      ? payload.data[0]
      : payload?.data;

  if (!uploaded || uploaded.id === undefined || uploaded.id === null) {
    throw new StrapiApiError('Сервер не вернул данные загруженного файла.');
  }

  return uploaded;
}

/**
 * Удаляет склад в Strapi 5 по documentId (корректно обрабатывает ответ 204 No Content).
 */
export async function deleteWarehouse(documentId, token) {
  if (!token) {
    throw new StrapiApiError('Войдите в систему, чтобы удалить склад.', 401);
  }
  if (!documentId) {
    throw new StrapiApiError('Не указан идентификатор склада (documentId) для удаления.');
  }

  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/warehouses/${encodeURIComponent(documentId)}`, {
      method: 'DELETE',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      }
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  await parseStrapiResponse(res);
  return true;
}

/**
 * Авторизация пользователя через Strapi Users & Permissions.
 */
export async function loginUser(identifier, password) {
  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/auth/local`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        identifier: String(identifier || '').trim(),
        password: String(password || '')
      })
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  const payload = await parseStrapiResponse(res);
  if (!payload?.jwt || !payload?.user) {
    throw new StrapiApiError('Сервер не вернул токен авторизации.');
  }

  return { jwt: payload.jwt, user: payload.user };
}

/**
 * Регистрация нового пользователя через Strapi Users & Permissions.
 */
export async function registerUser({ username, email, password }) {
  let res;
  try {
    res = await fetch(`${STRAPI_URL}/api/auth/local/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        username: String(username || '').trim(),
        email: String(email || '').trim(),
        password: String(password || '')
      })
    });
  } catch {
    throw new StrapiApiError(`Не удалось связаться с сервером Strapi (${STRAPI_URL}).`);
  }

  const payload = await parseStrapiResponse(res);
  if (!payload?.jwt || !payload?.user) {
    throw new StrapiApiError(
      'Аккаунт создан, но токен не выдан (возможно, в Strapi включено подтверждение email).'
    );
  }

  return { jwt: payload.jwt, user: payload.user };
}
