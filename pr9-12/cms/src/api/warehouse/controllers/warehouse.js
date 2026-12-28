'use strict';

/**
 * warehouse controller
 *
 * Дополнительно к стандартному CRUD:
 * - назначает владельца склада при создании (по JWT пользователя);
 * - разрешает update/delete только владельцу склада (API-токены Strapi имеют доступ);
 * - добавляет в ответы поле isOwner, чтобы клиент мог скрывать чужие кнопки управления.
 */

const { createCoreController } = require('@strapi/strapi').factories;
const { errors } = require('@strapi/utils');

const UID = 'api::warehouse.warehouse';
const ALLOWED_CLASSES = new Set(['A', 'B', 'C']);

function isApiTokenRequest(ctx) {
  return ctx.state?.auth?.strategy?.name === 'content-api-token';
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

function validateWarehouseData(data, { partial = false } = {}) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new errors.ValidationError('Необходимо передать объект data.');
  }

  if (!partial) {
    for (const field of ['title', 'address', 'latitude', 'longitude', 'area', 'pricePerMonth']) {
      if (!hasValue(data[field])) {
        throw new errors.ValidationError(`Поле "${field}" обязательно для заполнения.`);
      }
    }
  }

  if (hasValue(data.title) && !String(data.title).trim()) {
    throw new errors.ValidationError('Укажите название склада.');
  }
  if (hasValue(data.address) && !String(data.address).trim()) {
    throw new errors.ValidationError('Укажите адрес склада.');
  }

  if (hasValue(data.warehouseClass) && !ALLOWED_CLASSES.has(String(data.warehouseClass))) {
    throw new errors.ValidationError('Класс склада должен быть A, B или C.');
  }

  if (hasValue(data.latitude)) {
    const latitude = Number(data.latitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new errors.ValidationError('Широта должна быть числом от -90 до 90.');
    }
  }

  if (hasValue(data.longitude)) {
    const longitude = Number(data.longitude);
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new errors.ValidationError('Долгота должна быть числом от -180 до 180.');
    }
  }

  if (hasValue(data.area)) {
    const area = Number(data.area);
    if (!Number.isInteger(area) || area <= 0) {
      throw new errors.ValidationError('Площадь должна быть целым положительным числом.');
    }
  }

  if (hasValue(data.pricePerMonth)) {
    const price = Number(data.pricePerMonth);
    if (!Number.isInteger(price) || price < 0) {
      throw new errors.ValidationError('Ставка должна быть целым неотрицательным числом.');
    }
  }
}

/**
 * Разбирает значение поля photo из тела запроса (id файла, объект с id или null для удаления фото).
 * Возвращает целочисленный id файла либо null.
 */
function parsePhotoId(rawPhoto) {
  if (!hasValue(rawPhoto)) {
    return null;
  }

  const candidate =
    typeof rawPhoto === 'object' && rawPhoto !== null ? rawPhoto.id : rawPhoto;
  const photoId = Number(candidate);

  if (!Number.isInteger(photoId) || photoId <= 0) {
    throw new errors.ValidationError('Некорректный идентификатор фотографии.');
  }

  return photoId;
}

/**
 * Проверяет, что файл фотографии действительно загружен в медиабиблиотеку Strapi.
 */
async function ensurePhotoExists(photoId) {
  if (photoId === null) {
    return null;
  }

  const file = await strapi.db.query('plugin::upload.file').findOne({
    where: { id: photoId },
    select: ['id'],
  });

  if (!file) {
    throw new errors.ValidationError('Фотография не найдена. Загрузите файл заново.');
  }

  return file.id;
}

async function ensureCanManageWarehouse(ctx) {
  if (isApiTokenRequest(ctx)) {
    return null;
  }

  const user = ctx.state.user;
  if (!user) {
    throw new errors.UnauthorizedError('Войдите в систему, чтобы управлять складом.');
  }

  const warehouse = await strapi.db.query(UID).findOne({
    where: { documentId: ctx.params.id },
    populate: ['owner'],
  });

  if (!warehouse) {
    throw new errors.NotFoundError('Склад не найден.');
  }

  if (!warehouse.owner || warehouse.owner.id !== user.id) {
    throw new errors.ForbiddenError('Вы можете изменять и удалять только свои склады.');
  }

  return warehouse;
}

/**
 * Добавляет в уже сформированный ответ поле isOwner для текущего пользователя.
 */
async function attachOwnershipInfo(response, ctx) {
  const items = Array.isArray(response?.data)
    ? response.data
    : response?.data
      ? [response.data]
      : [];

  if (items.length === 0) {
    return response;
  }

  const documentIds = [...new Set(items.map((item) => item.documentId).filter(Boolean))];
  if (documentIds.length === 0) {
    return response;
  }

  const rows = await strapi.db.query(UID).findMany({
    where: { documentId: { $in: documentIds } },
    populate: ['owner'],
  });
  const ownerByDocumentId = new Map(rows.map((row) => [row.documentId, row.owner?.id ?? null]));
  const userId = ctx.state.user?.id ?? null;

  for (const item of items) {
    const ownerId = ownerByDocumentId.get(item.documentId) ?? null;
    item.isOwner = Boolean(userId && ownerId === userId);
  }

  return response;
}

module.exports = createCoreController(UID, () => ({
  async find(ctx) {
    const response = await super.find(ctx);
    return attachOwnershipInfo(response, ctx);
  },

  async findOne(ctx) {
    const response = await super.findOne(ctx);
    return attachOwnershipInfo(response, ctx);
  },

  async create(ctx) {
    const body = ctx.request.body;
    if (!body || typeof body.data !== 'object' || body.data === null || Array.isArray(body.data)) {
      throw new errors.ValidationError('Missing "data" payload in the request body');
    }

    const data = { ...body.data };

    // Связи owner и photo назначает только сервер: стандартная валидация Content API
    // запрещает клиенту записывать отношения к пользователям и файлам напрямую.
    const photoId = hasValue(data.photo) ? await ensurePhotoExists(parsePhotoId(data.photo)) : null;
    delete data.photo;
    delete data.owner;

    let ownerId = null;
    if (ctx.state.user) {
      // Владелец всегда берётся из проверенного JWT, а не из тела запроса.
      ownerId = ctx.state.user.documentId ?? ctx.state.user.id;
    } else if (!isApiTokenRequest(ctx)) {
      throw new errors.UnauthorizedError('Войдите в систему, чтобы добавить склад.');
    }
    // API-токены (например, seed-скрипт) создают склады без владельца.

    validateWarehouseData(data, { partial: false });
    await this.validateQuery(ctx);
    const sanitizedQuery = await this.sanitizeQuery(ctx);
    await this.validateInput(data, ctx);
    const sanitizedInputData = await this.sanitizeInput(data, ctx);

    const entity = await strapi.service(UID).create({
      ...sanitizedQuery,
      data: {
        ...sanitizedInputData,
        ...(ownerId ? { owner: ownerId } : {}),
        ...(photoId !== null ? { photo: photoId } : {}),
      },
    });

    const sanitizedEntity = await this.sanitizeOutput(entity, ctx);
    const response = await this.transformResponse(sanitizedEntity);
    ctx.status = 201;
    if (response?.data) {
      response.data.isOwner = Boolean(ctx.state.user);
    }
    return response;
  },

  async update(ctx) {
    await ensureCanManageWarehouse(ctx);

    const body = ctx.request.body;
    if (!body || typeof body.data !== 'object' || body.data === null || Array.isArray(body.data)) {
      throw new errors.ValidationError('Missing "data" payload in the request body');
    }

    const data = { ...body.data };

    // Фото меняется только через сервер (id загруженного файла или null для удаления).
    let hasPhotoUpdate = false;
    let photoId = null;
    if (Object.prototype.hasOwnProperty.call(data, 'photo')) {
      hasPhotoUpdate = true;
      photoId = data.photo === null || data.photo === '' ? null : await ensurePhotoExists(parsePhotoId(data.photo));
    }
    delete data.photo;
    // Не позволяем переназначать владельца склада через update.
    delete data.owner;

    validateWarehouseData(data, { partial: true });
    if (Object.keys(data).length === 0 && !hasPhotoUpdate) {
      throw new errors.ValidationError('Нет данных для обновления склада.');
    }

    await this.validateQuery(ctx);
    const sanitizedQuery = await this.sanitizeQuery(ctx);
    await this.validateInput(data, ctx);
    const sanitizedInputData = await this.sanitizeInput(data, ctx);

    const entity = await strapi.service(UID).update(ctx.params.id, {
      ...sanitizedQuery,
      data: {
        ...sanitizedInputData,
        ...(hasPhotoUpdate ? { photo: photoId } : {}),
      },
    });

    const sanitizedEntity = await this.sanitizeOutput(entity, ctx);
    const response = await this.transformResponse(sanitizedEntity);
    if (response?.data) {
      response.data.isOwner = Boolean(ctx.state.user);
    }
    return response;
  },

  async delete(ctx) {
    await ensureCanManageWarehouse(ctx);
    return super.delete(ctx);
  },
}));
