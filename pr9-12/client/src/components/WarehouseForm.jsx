import { useEffect, useRef, useState } from 'react';

export const MAX_PHOTO_SIZE_MB = 5;
const MAX_PHOTO_SIZE_BYTES = MAX_PHOTO_SIZE_MB * 1024 * 1024;

const EMPTY_COORDINATES = { latitude: '', longitude: '' };

const EMPTY_VALUES = {
  title: '',
  warehouseClass: 'B',
  address: '',
  area: '',
  pricePerMonth: '',
  heating: false,
  ramp: false,
  security: false,
  phone: '',
  email: '',
  description: ''
};

/**
 * Заполняет поля формы данными существующего склада (для режима редактирования).
 */
function buildInitialValues(warehouse) {
  if (!warehouse) return EMPTY_VALUES;

  return {
    title: warehouse.title || '',
    warehouseClass: warehouse.warehouseClass || 'B',
    address: warehouse.address || '',
    area:
      warehouse.area !== undefined && warehouse.area !== null ? String(warehouse.area) : '',
    pricePerMonth:
      warehouse.pricePerMonth !== undefined && warehouse.pricePerMonth !== null
        ? String(warehouse.pricePerMonth)
        : '',
    heating: Boolean(warehouse.features?.heating ?? warehouse.heating),
    ramp: Boolean(warehouse.features?.ramp ?? warehouse.ramp),
    security: Boolean(warehouse.features?.security ?? warehouse.security),
    phone: warehouse.phone || '',
    email: warehouse.email || '',
    description: warehouse.description || ''
  };
}

function validateForm(values, coordinates) {
  const errors = {};

  if (!values.title.trim()) {
    errors.title = 'Укажите название склада.';
  }
  if (!values.address.trim()) {
    errors.address = 'Укажите адрес склада.';
  }

  const rawArea = String(values.area ?? '').trim();
  const area = Number(rawArea);
  if (!rawArea || !Number.isInteger(area) || area <= 0) {
    errors.area = 'Площадь должна быть целым числом больше 0.';
  }

  const rawPrice = String(values.pricePerMonth ?? '').trim();
  const price = Number(rawPrice);
  if (!rawPrice || !Number.isInteger(price) || price < 0) {
    errors.pricePerMonth = 'Ставка должна быть целым числом не меньше 0.';
  }

  const rawLatitude = String(coordinates?.latitude ?? '').trim();
  const latitude = Number(rawLatitude);
  if (!rawLatitude || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    errors.latitude = 'Широта должна быть числом от -90 до 90.';
  }

  const rawLongitude = String(coordinates?.longitude ?? '').trim();
  const longitude = Number(rawLongitude);
  if (!rawLongitude || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    errors.longitude = 'Долгота должна быть числом от -180 до 180.';
  }

  const email = values.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Укажите корректный адрес электронной почты.';
  }

  const phone = values.phone.trim();
  if (phone && phone.length < 5) {
    errors.phone = 'Укажите корректный телефон.';
  }

  return errors;
}

/**
 * Полноценная форма добавления или редактирования склада: все характеристики объекта,
 * координаты (вручную или кликом по карте) и загрузка фотографии.
 * Если передан warehouse, форма работает в режиме редактирования.
 */
export default function WarehouseForm({
  warehouse = null,
  coordinates = EMPTY_COORDINATES,
  onCoordinatesChange,
  isSubmitting = false,
  isPickingOnMap = false,
  onStartPickOnMap,
  onCancelPickOnMap,
  onSubmit,
  onCancel
}) {
  const isEditMode = Boolean(warehouse);
  const [values, setValues] = useState(() => buildInitialValues(warehouse));
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');

  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [existingPhotoFailed, setExistingPhotoFailed] = useState(false);
  const photoInputRef = useRef(null);

  const existingPhotoSource = isEditMode ? warehouse.photoThumbUrl || warehouse.photoUrl || '' : '';
  const hasExistingPhoto = Boolean(existingPhotoSource && !removeExistingPhoto);
  const existingPhotoUrl = hasExistingPhoto && !existingPhotoFailed ? existingPhotoSource : '';
  // Если выбран новый файл, но браузер не смог построить для него превью, не показываем старое фото
  const previewUrl = photoPreviewUrl || (photoFile ? '' : existingPhotoUrl);
  // Кнопка удаления доступна и для битого текущего фото, чтобы его можно было отвязать
  const hasPhoto = Boolean(photoFile || photoPreviewUrl || hasExistingPhoto);

  // Освобождаем blob-URL предпросмотра при его замене или размонтировании компонента
  useEffect(
    () => () => {
      if (!photoPreviewUrl || typeof URL.revokeObjectURL !== 'function') return;
      try {
        URL.revokeObjectURL(photoPreviewUrl);
      } catch {
        // Игнорируем ошибку окружения (например, неполная реализация URL в jsdom)
      }
    },
    [photoPreviewUrl]
  );

  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoPreviewUrl('');
    setPhotoError('');
    if (photoInputRef.current) {
      photoInputRef.current.value = '';
    }
  };

  const resetForm = () => {
    setValues(EMPTY_VALUES);
    setFieldErrors({});
    setFormError('');
    setRemoveExistingPhoto(false);
    setExistingPhotoFailed(false);
    clearPhoto();
  };

  // Удаляет выбранный новый файл, а если его нет — помечает текущее фото склада на удаление
  const handleRemovePhoto = () => {
    if (photoFile || photoPreviewUrl) {
      clearPhoto();
      return;
    }
    setRemoveExistingPhoto(true);
    setPhotoError('');
  };

  const handleChange = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setValues((prev) => ({ ...prev, [field]: value }));
    setFormError('');
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleCoordinateChange = (field) => (e) => {
    const value = e.target.value;
    if (typeof onCoordinatesChange === 'function') {
      onCoordinatesChange({ ...coordinates, [field]: value });
    }
    setFormError('');
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      clearPhoto();
      return;
    }

    if (!file.type || !file.type.startsWith('image/')) {
      clearPhoto();
      setPhotoError('Можно загрузить только изображение (JPG, PNG или WebP).');
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      clearPhoto();
      setPhotoError(`Размер фотографии не должен превышать ${MAX_PHOTO_SIZE_MB} МБ.`);
      return;
    }

    let previewUrl = '';
    if (typeof URL.createObjectURL === 'function') {
      try {
        previewUrl = URL.createObjectURL(file);
      } catch {
        // Предпросмотр не критичен: файл всё равно можно загрузить на сервер
        previewUrl = '';
      }
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(previewUrl);
    setPhotoError('');
    setFormError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    const errors = validateForm(values, coordinates);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFormError('Проверьте правильность заполнения формы.');
      return;
    }
    if (photoError && photoFile) {
      return;
    }

    setFormError('');
    const latitude = Number(String(coordinates.latitude).trim());
    const longitude = Number(String(coordinates.longitude).trim());

    const draft = {
      title: values.title.trim(),
      warehouseClass: values.warehouseClass,
      address: values.address.trim(),
      latitude,
      longitude,
      coords: [latitude, longitude],
      area: Number(values.area),
      pricePerMonth: Number(values.pricePerMonth),
      features: {
        heating: Boolean(values.heating),
        ramp: Boolean(values.ramp),
        security: Boolean(values.security)
      },
      phone: values.phone.trim(),
      email: values.email.trim(),
      description: values.description.trim(),
      photoFile: photoFile || null
    };

    if (isEditMode) {
      // Текущее фото удаляется, только если не выбрано новое
      draft.removePhoto = Boolean(removeExistingPhoto && !photoFile);
    }

    const ok = await onSubmit?.(draft);
    if (ok !== false && !isEditMode) {
      resetForm();
    }
  };

  const errorText = (field) =>
    fieldErrors[field] ? (
      <div className="small text-danger mt-1">{fieldErrors[field]}</div>
    ) : null;

  return (
    <form onSubmit={handleSubmit} noValidate className="mb-3 p-3 bg-light rounded border">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h6 className="mb-0 fw-semibold">
          {isEditMode ? 'Редактирование склада' : 'Новый склад'}
        </h6>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary py-0"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Отмена
        </button>
      </div>

      {formError && (
        <div className="alert alert-danger py-2 small" role="alert">
          {formError}
        </div>
      )}

      <div className="row g-2">
        <div className="col-12">
          <label htmlFor="warehouse-title" className="form-label small mb-1">
            Название склада
          </label>
          <input
            id="warehouse-title"
            type="text"
            className={`form-control form-control-sm ${fieldErrors.title ? 'is-invalid' : ''}`}
            placeholder="Например, склад «Восток»"
            value={values.title}
            onChange={handleChange('title')}
            disabled={isSubmitting}
          />
          {errorText('title')}
        </div>

        <div className="col-sm-6">
          <label htmlFor="warehouse-class" className="form-label small mb-1">
            Класс склада
          </label>
          <select
            id="warehouse-class"
            className="form-select form-select-sm"
            value={values.warehouseClass}
            onChange={handleChange('warehouseClass')}
            disabled={isSubmitting}
          >
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </div>

        <div className="col-sm-6">
          <label htmlFor="warehouse-area" className="form-label small mb-1">
            Площадь, м²
          </label>
          <input
            id="warehouse-area"
            type="number"
            min="1"
            step="1"
            className={`form-control form-control-sm ${fieldErrors.area ? 'is-invalid' : ''}`}
            placeholder="Например, 500"
            value={values.area}
            onChange={handleChange('area')}
            disabled={isSubmitting}
          />
          {errorText('area')}
        </div>

        <div className="col-12">
          <label htmlFor="warehouse-address" className="form-label small mb-1">
            Адрес
          </label>
          <input
            id="warehouse-address"
            type="text"
            className={`form-control form-control-sm ${fieldErrors.address ? 'is-invalid' : ''}`}
            placeholder="Город, улица, дом"
            value={values.address}
            onChange={handleChange('address')}
            disabled={isSubmitting}
          />
          {errorText('address')}
        </div>

        <div className="col-sm-6">
          <label htmlFor="warehouse-price" className="form-label small mb-1">
            Ставка, ₽/мес
          </label>
          <input
            id="warehouse-price"
            type="number"
            min="0"
            step="1"
            className={`form-control form-control-sm ${fieldErrors.pricePerMonth ? 'is-invalid' : ''}`}
            placeholder="Например, 30000"
            value={values.pricePerMonth}
            onChange={handleChange('pricePerMonth')}
            disabled={isSubmitting}
          />
          {errorText('pricePerMonth')}
        </div>

        <div className="col-sm-6">
          <label htmlFor="warehouse-phone" className="form-label small mb-1">
            Телефон
          </label>
          <input
            id="warehouse-phone"
            type="tel"
            className={`form-control form-control-sm ${fieldErrors.phone ? 'is-invalid' : ''}`}
            placeholder="+7 (999) 000-00-00"
            value={values.phone}
            onChange={handleChange('phone')}
            disabled={isSubmitting}
          />
          {errorText('phone')}
        </div>

        <div className="col-12">
          <label htmlFor="warehouse-email" className="form-label small mb-1">
            Электронная почта
          </label>
          <input
            id="warehouse-email"
            type="email"
            className={`form-control form-control-sm ${fieldErrors.email ? 'is-invalid' : ''}`}
            placeholder="owner@example.ru"
            value={values.email}
            onChange={handleChange('email')}
            disabled={isSubmitting}
          />
          {errorText('email')}
        </div>

        <div className="col-12">
          <div className="form-label small mb-1">Особенности склада</div>
          <div className="d-flex flex-wrap gap-3">
            <div className="form-check">
              <input
                id="warehouse-heating"
                type="checkbox"
                className="form-check-input"
                checked={values.heating}
                onChange={handleChange('heating')}
                disabled={isSubmitting}
              />
              <label htmlFor="warehouse-heating" className="form-check-label small">
                Отопление
              </label>
            </div>
            <div className="form-check">
              <input
                id="warehouse-ramp"
                type="checkbox"
                className="form-check-input"
                checked={values.ramp}
                onChange={handleChange('ramp')}
                disabled={isSubmitting}
              />
              <label htmlFor="warehouse-ramp" className="form-check-label small">
                Погрузочная рампа
              </label>
            </div>
            <div className="form-check">
              <input
                id="warehouse-security"
                type="checkbox"
                className="form-check-input"
                checked={values.security}
                onChange={handleChange('security')}
                disabled={isSubmitting}
              />
              <label htmlFor="warehouse-security" className="form-check-label small">
                Охрана 24/7
              </label>
            </div>
          </div>
        </div>

        <div className="col-12">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <span className="form-label small mb-0">Координаты</span>
            {isPickingOnMap ? (
              <button
                type="button"
                className="btn btn-sm btn-outline-danger py-0"
                onClick={onCancelPickOnMap}
                disabled={isSubmitting}
              >
                Отменить выбор на карте
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-outline-brand py-0"
                onClick={onStartPickOnMap}
                disabled={isSubmitting}
              >
                Выбрать на карте
              </button>
            )}
          </div>
          <div className="row g-2">
            <div className="col-6">
              <label htmlFor="warehouse-latitude" className="form-label small mb-1">
                Широта
              </label>
              <input
                id="warehouse-latitude"
                type="number"
                step="any"
                className={`form-control form-control-sm ${fieldErrors.latitude ? 'is-invalid' : ''}`}
                placeholder="47.2357"
                value={coordinates.latitude}
                onChange={handleCoordinateChange('latitude')}
                disabled={isSubmitting}
              />
              {errorText('latitude')}
            </div>
            <div className="col-6">
              <label htmlFor="warehouse-longitude" className="form-label small mb-1">
                Долгота
              </label>
              <input
                id="warehouse-longitude"
                type="number"
                step="any"
                className={`form-control form-control-sm ${fieldErrors.longitude ? 'is-invalid' : ''}`}
                placeholder="39.7015"
                value={coordinates.longitude}
                onChange={handleCoordinateChange('longitude')}
                disabled={isSubmitting}
              />
              {errorText('longitude')}
            </div>
          </div>
          {isPickingOnMap ? (
            <div className="small text-primary mt-1">
              Кликните по карте, чтобы отметить расположение склада.
            </div>
          ) : (
            <div className="small text-muted mt-1">
              Введите координаты вручную или выберите точку на карте.
            </div>
          )}
        </div>

        <div className="col-12">
          <label htmlFor="warehouse-description" className="form-label small mb-1">
            Описание
          </label>
          <textarea
            id="warehouse-description"
            rows="2"
            className="form-control form-control-sm"
            placeholder="Краткое описание склада, условия хранения и подъезд"
            value={values.description}
            onChange={handleChange('description')}
            disabled={isSubmitting}
          />
        </div>

        <div className="col-12">
          <label htmlFor="warehouse-photo" className="form-label small mb-1">
            Фотография склада
          </label>
          <input
            ref={photoInputRef}
            id="warehouse-photo"
            type="file"
            accept="image/*"
            className="form-control form-control-sm"
            onChange={handlePhotoChange}
            disabled={isSubmitting}
          />
          <div className="form-text">
            JPG, PNG или WebP, размер файла — до {MAX_PHOTO_SIZE_MB} МБ.
          </div>
          {photoError && (
            <div className="small text-danger mt-1" role="alert">
              {photoError}
            </div>
          )}
          {hasPhoto && (
            <div className="mt-2 d-flex align-items-start gap-2">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Предпросмотр фотографии склада"
                  className="rounded border"
                  style={{ width: '96px', height: '72px', objectFit: 'cover' }}
                  onError={() => {
                    if (!photoPreviewUrl) setExistingPhotoFailed(true);
                  }}
                />
              ) : (
                <div className="small text-muted">
                  {photoFile
                    ? `Выбран файл: ${photoFile.name}`
                    : existingPhotoFailed
                      ? 'Не удалось отобразить текущее фото.'
                      : 'Фотография не загружена.'}
                </div>
              )}
              <button
                type="button"
                className="btn btn-sm btn-outline-danger"
                onClick={handleRemovePhoto}
                disabled={isSubmitting}
              >
                Удалить фото
              </button>
            </div>
          )}
          {isEditMode && removeExistingPhoto && !photoFile && (
            <div className="small text-muted mt-1">
              Текущее фото будет удалено после сохранения.
            </div>
          )}
        </div>
      </div>

      <div className="d-flex gap-2 mt-3">
        <button type="submit" className="btn btn-brand btn-sm" disabled={isSubmitting}>
          {isSubmitting
            ? 'Сохранение...'
            : isEditMode
              ? 'Сохранить изменения'
              : 'Сохранить склад'}
        </button>
        <button
          type="button"
          className="btn btn-outline-secondary btn-sm"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Отмена
        </button>
      </div>
    </form>
  );
}
