/**
 * Скрипт наполнения Strapi 5 тестовыми складами в Ростове-на-Дону.
 * Использует REST API POST /api/warehouses (без прямых SQL INSERT),
 * чтобы Strapi корректно создавал document_id и служебные связи.
 *
 * Запуск (PowerShell):
 *   $env:STRAPI_TOKEN="ВАШ_API_TOKEN_ИЛИ_JWT"
 *   node scripts/seed-warehouses.mjs
 *
 * Необязательная переменная:
 *   $env:STRAPI_URL="http://localhost:1337"
 */

import { initialWarehouses } from '../../client/src/data/warehousesData.js';

const STRAPI_URL = (process.env.STRAPI_URL || 'http://localhost:1337').replace(/\/+$/, '');
const STRAPI_TOKEN = process.env.STRAPI_TOKEN || '';

function buildHeaders() {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
  if (STRAPI_TOKEN) {
    headers.Authorization = `Bearer ${STRAPI_TOKEN}`;
  }
  return headers;
}

function makeDedupKey(title, address) {
  return `${String(title || '').trim().toLowerCase()}|${String(address || '').trim().toLowerCase()}`;
}

function toStrapiPayload(item) {
  const [latitude, longitude] = Array.isArray(item.coords) ? item.coords : [null, null];

  return {
    data: {
      title: item.title,
      warehouseClass: item.warehouseClass,
      address: item.address,
      latitude: Number(latitude),
      longitude: Number(longitude),
      area: Number(item.area),
      pricePerMonth: Number(item.pricePerMonth),
      heating: Boolean(item.features?.heating),
      ramp: Boolean(item.features?.ramp),
      security: Boolean(item.features?.security),
      phone: item.phone || '',
      email: item.email || undefined,
      description: item.description || ''
    }
  };
}

async function fetchExistingKeys() {
  const url = `${STRAPI_URL}/api/warehouses?pagination[pageSize]=100&fields[0]=title&fields[1]=address`;
  const res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders()
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const apiMsg = json?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Не удалось получить существующие склады (${url}): ${apiMsg}`);
  }

  const keys = new Set();
  if (Array.isArray(json?.data)) {
    for (const row of json.data) {
      keys.add(makeDedupKey(row.title, row.address));
    }
  }
  return keys;
}

async function createWarehouse(item) {
  const url = `${STRAPI_URL}/api/warehouses`;
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify(toStrapiPayload(item))
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const apiMsg = json?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Доступ запрещён (${res.status}): ${apiMsg}. Проверьте STRAPI_TOKEN (API Token с правом create для Warehouse или JWT авторизованного пользователя).`
      );
    }
    throw new Error(`Ошибка создания «${item.title}» (${res.status}): ${apiMsg}`);
  }

  return json?.data;
}

async function main() {
  if (!STRAPI_TOKEN) {
    console.error(
      'Ошибка: не задана переменная окружения STRAPI_TOKEN.\n' +
        'Пример в PowerShell:\n' +
        '  $env:STRAPI_TOKEN="ВАШ_API_TOKEN_ИЛИ_JWT"\n' +
        '  node scripts/seed-warehouses.mjs'
    );
    process.exitCode = 1;
    return;
  }

  console.log(`Подключение к Strapi: ${STRAPI_URL}`);
  const existingKeys = await fetchExistingKeys();
  console.log(`Найдено существующих складов: ${existingKeys.size}`);

  let createdCount = 0;
  let skippedCount = 0;

  for (const item of initialWarehouses) {
    const key = makeDedupKey(item.title, item.address);
    if (existingKeys.has(key)) {
      console.log(`[ПРОПУСК] Уже существует: ${item.title}`);
      skippedCount += 1;
      continue;
    }

    const created = await createWarehouse(item);
    existingKeys.add(key);
    createdCount += 1;
    console.log(
      `[СОЗДАН] ${item.title} (id=${created?.id ?? '?'}, documentId=${created?.documentId ?? '?'})`
    );
  }

  console.log(`Готово. Создано: ${createdCount}, пропущено (дубликаты): ${skippedCount}.`);
}

main().catch((err) => {
  console.error('Сбой выполнения seed-скрипта:', err.message);
  process.exitCode = 1;
});
