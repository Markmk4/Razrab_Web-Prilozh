import { lazy, Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import 'bootstrap/dist/css/bootstrap.min.css';
import './styles/sklad+_styles.css';

import WarehouseFilters from './components/WarehouseFilters';
import WarehouseList from './components/WarehouseList';

// Leaflet и компонент карты выделяются в отдельный чанк и загружаются только на экране поиска
const WarehouseMap = lazy(() => import('./components/WarehouseMap'));
import {
  fetchWarehouses,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
  uploadWarehousePhoto,
  loginUser,
  registerUser
} from './strapiApi';

// Ключи хранения сессии в localStorage
const STORAGE_JWT_KEY = 'strapi_jwt';
const STORAGE_USER_KEY = 'strapi_user';

// SVG-заглушка при отсутствии фотографии склада
const PLACEHOLDER_PHOTO_SVG =
  "data:image/svg+xml;charset=UTF-8,%3Csvg%20width%3D%22400%22%20height%3D%22300%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%3Crect%20width%3D%22100%25%22%20height%3D%22100%25%22%20fill%3D%22%23dee2e6%22%2F%3E%3Ctext%20x%3D%2250%25%22%20y%3D%2250%25%22%20font-family%3D%22sans-serif%22%20font-size%3D%2218%22%20fill%3D%22%236c757d%22%20text-anchor%3D%22middle%22%20dy%3D%22.3em%22%3E%D0%A4%D0%BE%D1%82%D0%BE%20%D1%81%D0%BA%D0%BB%D0%B0%D0%B4%D0%B0%3C%2Ftext%3E%3C%2Fsvg%3E";

// Начальное состояние фильтров вынесено в константу для удобного сброса
const DEFAULT_FILTERS = {
  warehouseClass: 'ALL',
  maxPrice: '',
  minArea: '',
  heating: false,
  ramp: false,
  security: false
};

// Пустые координаты формы нового склада
const EMPTY_COORDINATES = { latitude: '', longitude: '' };

// Безопасное чтение сохранённой сессии пользователя
function loadStoredAuth() {
  try {
    const token = localStorage.getItem(STORAGE_JWT_KEY) || '';
    const rawUser = localStorage.getItem(STORAGE_USER_KEY);
    const user = rawUser ? JSON.parse(rawUser) : null;
    if (!token || !user) return { token: '', user: null };
    return { token, user };
  } catch {
    return { token: '', user: null };
  }
}

export default function App() {
  // Навигация между 5 экранами прототипа ('main' | 'search' | 'details' | 'login' | 'register')
  const [activePage, setActivePage] = useState('search');

  // Список складов из Strapi 5
  const [warehouses, setWarehouses] = useState([]);
  const [fetchState, setFetchState] = useState({ key: '', error: '' });
  const [isMutating, setIsMutating] = useState(false);
  const [apiError, setApiError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Состояние строки поиска и фильтров
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  const queryKey = JSON.stringify([searchQuery, filters]);
  const isLoading = fetchState.key !== queryKey;
  const displayedError = apiError || (fetchState.key === queryKey ? fetchState.error : '');

  // Выделенный на карте/в списке склад и объект на экране подробной карточки
  const [selectedWarehouseId, setSelectedWarehouseId] = useState(null);
  const [viewedWarehouse, setViewedWarehouse] = useState(null);
  const [detailsPhotoFailed, setDetailsPhotoFailed] = useState(false);

  // Авторизация (JWT + пользователь)
  const [auth, setAuth] = useState(loadStoredAuth);
  const [authUsername, setAuthUsername] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);

  // Форма добавления/редактирования склада: раскрытие, координаты и режим выбора на карте
  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState(null);
  const [formCoordinates, setFormCoordinates] = useState(EMPTY_COORDINATES);
  const [isPickingOnMap, setIsPickingOnMap] = useState(false);

  // Открыта ли форма склада (добавление или редактирование)
  const isFormOpen = isAddFormOpen || Boolean(editingWarehouse);

  // Координаты формы в формате [lat, lng] для временного маркера на карте
  const draftCoords = useMemo(() => {
    const rawLat = String(formCoordinates.latitude ?? '').trim();
    const rawLng = String(formCoordinates.longitude ?? '').trim();
    if (!rawLat || !rawLng) return null;
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return [lat, lng];
  }, [formCoordinates]);

  // Сохранение сессии в localStorage
  const saveSession = useCallback((token, user) => {
    setAuth({ token, user });
    try {
      localStorage.setItem(STORAGE_JWT_KEY, token);
      localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
    } catch {
      // Игнорируем ошибку, если localStorage недоступен
    }
  }, []);

  // Очистка сессии (выход или 401 от Strapi)
  const clearSession = useCallback((notice = '') => {
    setAuth({ token: '', user: null });
    try {
      localStorage.removeItem(STORAGE_JWT_KEY);
      localStorage.removeItem(STORAGE_USER_KEY);
    } catch {
      // Игнорируем ошибку, если localStorage недоступен
    }
    setIsAddFormOpen(false);
    setEditingWarehouse(null);
    setFormCoordinates(EMPTY_COORDINATES);
    setIsPickingOnMap(false);
    if (notice) {
      setApiError(notice);
    }
  }, []);

  // Загрузка списка складов из Strapi 5 при изменении поиска, фильтров или сессии
  useEffect(() => {
    const controller = new AbortController();
    let isCancelled = false;

    fetchWarehouses({
      searchQuery,
      filters,
      signal: controller.signal,
      token: auth.token
    })
      .then((data) => {
        if (isCancelled) return;
        setWarehouses(data);
        setFetchState({ key: queryKey, error: '' });

        // Актуализируем выбранный склад на карте и открытую карточку
        setSelectedWarehouseId((prevId) =>
          prevId && data.some((item) => item.id === prevId) ? prevId : null
        );
        setViewedWarehouse((prevViewed) => {
          if (data.length === 0) return prevViewed;
          if (!prevViewed) return data[0];
          return data.find((item) => item.id === prevViewed.id) || prevViewed;
        });
      })
      .catch((err) => {
        if (isCancelled || err.name === 'AbortError') return;
        if (err.status === 401 && auth.token) {
          // Токен устарел: сбрасываем сессию и перезагружаем публичный каталог
          clearSession('Сессия истекла или токен недействителен. Войдите в систему снова.');
          return;
        }
        setWarehouses([]);
        setFetchState({
          key: queryKey,
          error: err.message || 'Ошибка загрузки складов из Strapi.'
        });
      });

    return () => {
      isCancelled = true;
      controller.abort();
    };
  }, [searchQuery, filters, queryKey, auth.token, clearSession]);

  // Заголовок вкладки браузера для текущего экрана SPA (учитывается поисковыми системами)
  useEffect(() => {
    const titles = {
      main: 'Склад+ — маркетплейс складских помещений',
      search: 'Поиск складов и карта — Склад+',
      details: viewedWarehouse ? `${viewedWarehouse.title} — Склад+` : 'Карточка объекта — Склад+',
      login: 'Вход — Склад+',
      register: 'Регистрация — Склад+'
    };
    document.title = titles[activePage] || titles.main;
  }, [activePage, viewedWarehouse]);

  // Сброс всех параметров поиска и выделения на карте
  const handleResetFilters = () => {
    setSearchQuery('');
    setFilters(DEFAULT_FILTERS);
    setSelectedWarehouseId(null);
  };

  // Раскрытие/скрытие формы добавления склада (закрывает форму редактирования)
  const handleToggleAddForm = () => {
    const nextOpen = !isAddFormOpen;
    setIsAddFormOpen(nextOpen);
    setEditingWarehouse(null);
    setFormCoordinates(EMPTY_COORDINATES);
    setIsPickingOnMap(false);
  };

  // Переход к форме входа из уведомления о необходимости авторизации
  const handleRequireLogin = () => {
    setIsAddFormOpen(false);
    setEditingWarehouse(null);
    setFormCoordinates(EMPTY_COORDINATES);
    setIsPickingOnMap(false);
    openAuthPage('login');
  };

  // Открытие формы редактирования своего склада с подстановкой его данных
  const handleStartEdit = useCallback(
    (warehouse) => {
      if (!warehouse) return;
      if (!auth.token) {
        setApiError('Войдите в систему, чтобы редактировать склад.');
        return;
      }
      if (!warehouse.isOwner) {
        setApiError('Вы можете редактировать только свои склады.');
        return;
      }
      setApiError('');
      setStatusMessage('');
      setIsAddFormOpen(false);
      setEditingWarehouse(warehouse);
      setFormCoordinates({
        latitude: String(warehouse.latitude ?? ''),
        longitude: String(warehouse.longitude ?? '')
      });
      setIsPickingOnMap(false);
      setSelectedWarehouseId(warehouse.id);
    },
    [auth.token]
  );

  // Закрытие формы редактирования без сохранения
  const handleCancelEdit = useCallback(() => {
    setEditingWarehouse(null);
    setFormCoordinates(EMPTY_COORDINATES);
    setIsPickingOnMap(false);
  }, []);

  // Выбор координат нового склада кликом по карте
  const handlePickCoordinates = useCallback((coords) => {
    if (!Array.isArray(coords) || coords.length !== 2) return;
    const [lat, lng] = coords.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
    setFormCoordinates({
      latitude: lat.toFixed(6),
      longitude: lng.toFixed(6)
    });
    setIsPickingOnMap(false);
  }, []);

  const handleCancelPickOnMap = useCallback(() => {
    setIsPickingOnMap(false);
  }, []);

  // Добавление нового склада через Strapi API (с предварительной загрузкой фото)
  const handleAddWarehouse = async (newWarehouseDraft) => {
    setApiError('');
    setStatusMessage('');

    if (!auth.token) {
      setApiError('Войдите в систему, чтобы добавить склад.');
      return false;
    }

    if (!newWarehouseDraft || typeof newWarehouseDraft !== 'object') {
      setApiError('Не удалось подготовить данные склада.');
      return false;
    }

    setIsMutating(true);
    try {
      const payload = { ...newWarehouseDraft };
      const photoFile = payload.photoFile;
      delete payload.photoFile;

      if (photoFile) {
        const uploaded = await uploadWarehousePhoto(photoFile, auth.token);
        payload.photoId = uploaded.id;
      }

      const created = await createWarehouse(payload, auth.token);
      setWarehouses((prev) => [created, ...prev]);
      setSelectedWarehouseId(created.id);
      setViewedWarehouse(created);
      setDetailsPhotoFailed(false);
      setIsAddFormOpen(false);
      setFormCoordinates(EMPTY_COORDINATES);
      setIsPickingOnMap(false);
      setStatusMessage(`Склад «${created.title}» успешно добавлен.`);
      return true;
    } catch (err) {
      if (err.status === 401) {
        clearSession('Сессия истекла или токен недействителен. Войдите в систему снова.');
      } else {
        setApiError(err.message || 'Не удалось добавить склад.');
      }
      return false;
    } finally {
      setIsMutating(false);
    }
  };

  // Сохранение изменений существующего склада (с заменой/удалением фото при необходимости)
  const handleUpdateWarehouse = async (id, updatedDraft) => {
    setApiError('');
    setStatusMessage('');

    if (!auth.token) {
      setApiError('Войдите в систему, чтобы изменить склад.');
      return false;
    }

    if (!updatedDraft || typeof updatedDraft !== 'object') {
      setApiError('Не удалось подготовить данные склада.');
      return false;
    }

    const target = warehouses.find((item) => item.id === id);
    if (!target) {
      setApiError('Склад не найден в текущем списке.');
      return false;
    }

    if (!target.isOwner) {
      setApiError('Вы можете редактировать только свои склады.');
      return false;
    }

    setIsMutating(true);
    try {
      const payload = { ...updatedDraft };
      const photoFile = payload.photoFile;
      const removePhoto = Boolean(payload.removePhoto);
      delete payload.photoFile;
      delete payload.removePhoto;

      if (photoFile) {
        const uploaded = await uploadWarehousePhoto(photoFile, auth.token);
        payload.photoId = uploaded.id;
      } else if (removePhoto) {
        // null сообщает Strapi, что текущее фото нужно отвязать от склада
        payload.photoId = null;
      }

      const updated = await updateWarehouse(target.documentId, payload, auth.token);
      setWarehouses((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setViewedWarehouse((prev) => (prev?.id === id ? updated : prev));
      setDetailsPhotoFailed(false);
      setEditingWarehouse(null);
      setFormCoordinates(EMPTY_COORDINATES);
      setIsPickingOnMap(false);
      setSelectedWarehouseId(updated.id);
      setStatusMessage(`Склад «${updated.title}» обновлён.`);
      return true;
    } catch (err) {
      if (err.status === 401) {
        clearSession('Сессия истекла или токен недействителен. Войдите в систему снова.');
      } else {
        setApiError(err.message || 'Не удалось сохранить изменения склада.');
      }
      return false;
    } finally {
      setIsMutating(false);
    }
  };

  // Удаление склада через Strapi API по documentId (с подтверждением)
  const handleDeleteWarehouse = async (id) => {
    setApiError('');
    setStatusMessage('');

    if (!auth.token) {
      setApiError('Войдите в систему, чтобы удалить склад.');
      return;
    }

    const target = warehouses.find((item) => item.id === id);
    if (!target) {
      setApiError('Склад не найден в текущем списке.');
      return;
    }

    if (!target.isOwner) {
      setApiError('Вы можете удалять только свои склады.');
      return;
    }

    const confirmed =
      typeof window === 'undefined' || typeof window.confirm !== 'function'
        ? true
        : window.confirm(`Удалить склад «${target.title}»? Это действие нельзя отменить.`);
    if (!confirmed) return;

    setIsMutating(true);
    try {
      await deleteWarehouse(target.documentId, auth.token);
      setWarehouses((prev) => prev.filter((item) => item.id !== id));
      if (viewedWarehouse?.id === id) {
        setViewedWarehouse(warehouses.find((item) => item.id !== id) || null);
        setDetailsPhotoFailed(false);
      }
      if (selectedWarehouseId === id) {
        setSelectedWarehouseId(null);
      }
      if (editingWarehouse?.id === id) {
        setEditingWarehouse(null);
        setFormCoordinates(EMPTY_COORDINATES);
        setIsPickingOnMap(false);
      }
      setStatusMessage(`Склад «${target.title}» удалён.`);
    } catch (err) {
      if (err.status === 401) {
        clearSession('Сессия истекла или токен недействителен. Войдите в систему снова.');
      } else {
        setApiError(err.message || 'Не удалось удалить склад.');
      }
    } finally {
      setIsMutating(false);
    }
  };

  // Переход на страницу подробной карточки склада
  const handleOpenDetails = useCallback((warehouse) => {
    setViewedWarehouse(warehouse);
    setDetailsPhotoFailed(false);
    setActivePage('details');
  }, []);

  // Переключение на страницы входа/регистрации со сбросом старых ошибок
  const openAuthPage = (page) => {
    setAuthError('');
    setActivePage(page);
  };

  // Отправка формы входа или регистрации в Strapi Users & Permissions
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setApiError('');
    setStatusMessage('');

    const email = authEmail.trim();
    const password = authPassword;

    if (!email || !password) {
      setAuthError('Заполните электронную почту и пароль.');
      return;
    }

    if (activePage === 'register') {
      const username = authUsername.trim();
      if (!username) {
        setAuthError('Укажите имя пользователя.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Пароль должен содержать не менее 6 символов.');
        return;
      }
    }

    setIsAuthSubmitting(true);
    try {
      const result =
        activePage === 'login'
          ? await loginUser(email, password)
          : await registerUser({ username: authUsername.trim(), email, password });

      saveSession(result.jwt, result.user);
      setAuthUsername('');
      setAuthEmail('');
      setAuthPassword('');
      setStatusMessage(
        activePage === 'login'
          ? `Добро пожаловать, ${result.user.username || result.user.email}!`
          : `Аккаунт «${result.user.username}» создан. Вы вошли в систему.`
      );
      setActivePage('search');
    } catch (err) {
      setAuthError(err.message || 'Не удалось выполнить операцию авторизации.');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  // Выход из аккаунта
  const handleLogout = () => {
    clearSession();
    setAuthUsername('');
    setAuthEmail('');
    setAuthPassword('');
    setApiError('');
    setStatusMessage('Вы вышли из системы.');
  };

  const detailsImgSrc =
    viewedWarehouse?.photoUrl && !detailsPhotoFailed
      ? viewedWarehouse.photoUrl
      : PLACEHOLDER_PHOTO_SVG;

  return (
    <div className="d-flex flex-column min-vh-100 bg-light">
      {/* Единый Header (#6B9F90) */}
      <header className="site-header shadow-sm">
        <nav className="navbar navbar-expand-lg navbar-dark container py-3">
          <button
            type="button"
            className="navbar-brand fw-bold btn btn-link text-white text-decoration-none p-0"
            onClick={() => setActivePage('main')}
          >
            Склад+
          </button>

          <div className="collapse navbar-collapse show">
            <ul className="navbar-nav me-auto mb-2 mb-lg-0">
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'main' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('main')}
                >
                  Главная
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'search' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('search')}
                >
                  Поиск и карта
                </button>
              </li>
              <li className="nav-item">
                <button
                  type="button"
                  className={`nav-link btn btn-link ${activePage === 'details' ? 'active fw-semibold' : ''}`}
                  onClick={() => setActivePage('details')}
                >
                  Карточка объекта
                </button>
              </li>
            </ul>

            <div className="d-flex align-items-center gap-2">
              {auth.user ? (
                <>
                  <span className="text-white small">
                    {auth.user.username || auth.user.email}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline-light btn-sm"
                    onClick={handleLogout}
                  >
                    Выйти
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-outline-light btn-sm"
                    onClick={() => openAuthPage('login')}
                  >
                    Вход
                  </button>
                  <button
                    type="button"
                    className="btn btn-light btn-sm text-dark"
                    onClick={() => openAuthPage('register')}
                  >
                    Регистрация
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>
      </header>

      {/* Основная рабочая область */}
      <main className="flex-grow-1 py-5">
        <div className="container">
          {/* Глобальные уведомления об ошибках и успешных действиях */}
          {displayedError && (
            <div className="alert alert-danger alert-dismissible fade show" role="alert">
              {displayedError}
              <button
                type="button"
                className="btn-close"
                aria-label="Закрыть"
                onClick={() => {
                  setApiError('');
                  setFetchState((prev) => ({ ...prev, error: '' }));
                }}
              />
            </div>
          )}

          {statusMessage && (
            <div className="alert alert-success alert-dismissible fade show" role="alert">
              {statusMessage}
              <button
                type="button"
                className="btn-close"
                aria-label="Закрыть"
                onClick={() => setStatusMessage('')}
              />
            </div>
          )}

          {/* СТРАНИЦА 1: Главная */}
          {activePage === 'main' && (
            <>
              <div className="p-5 mb-4 bg-white rounded-3 shadow-sm">
                <h1 className="display-6 fw-bold">Маркетплейс складов «Склад+»</h1>
                <p className="col-md-8 fs-5 text-muted">
                  Выбор различных предложений на любой запрос и бюджет. Поиск по параметрам и
                  интерактивная карта объектов на базе Strapi 5 и PostgreSQL.
                </p>
                <button
                  type="button"
                  className="btn btn-brand btn-lg mt-3"
                  onClick={() => setActivePage('search')}
                >
                  Перейти к поиску складов
                </button>
              </div>

              <div className="row g-4">
                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-body d-flex flex-column">
                      <h5 className="card-title fw-semibold">Поиск и карта</h5>
                      <p className="card-text text-muted small flex-grow-1">
                        Фильтруйте склады по классу, площади, ставке и опциям с отображением на
                        интерактивной карте OpenStreetMap.
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline-brand btn-sm align-self-start"
                        onClick={() => setActivePage('search')}
                      >
                        Открыть каталог
                      </button>
                    </div>
                  </div>
                </div>

                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-body d-flex flex-column">
                      <h5 className="card-title fw-semibold">Карточка объекта</h5>
                      <p className="card-text text-muted small flex-grow-1">
                        Просматривайте фотографию, подробные характеристики, адрес, ставку и
                        контакты владельца склада.
                      </p>
                      <button
                        type="button"
                        className="btn btn-outline-brand btn-sm align-self-start"
                        onClick={() => setActivePage('details')}
                      >
                        Посмотреть объект
                      </button>
                    </div>
                  </div>
                </div>

                <div className="col-md-4">
                  <div className="card h-100">
                    <div className="card-body d-flex flex-column">
                      <h5 className="card-title fw-semibold">Личный доступ</h5>
                      <p className="card-text text-muted small flex-grow-1">
                        Авторизуйтесь или зарегистрируйтесь, чтобы добавлять новые склады и
                        управлять записями в каталоге.
                      </p>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-brand btn-sm"
                          onClick={() => openAuthPage('login')}
                        >
                          Вход
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline-brand btn-sm"
                          onClick={() => openAuthPage('register')}
                        >
                          Регистрация
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* СТРАНИЦА 2: Поиск, фильтрация, карта и список */}
          {activePage === 'search' && (
            <>
              <div className="d-flex justify-content-between align-items-center mb-4">
                <h1 className="h2 mb-0">Поиск складов и карта локаций</h1>
                {isLoading && (
                  <div className="d-flex align-items-center gap-2 text-muted small">
                    <span
                      className="spinner-border spinner-border-sm"
                      role="status"
                      aria-hidden="true"
                    />
                    <span>Загрузка складов...</span>
                  </div>
                )}
              </div>

              {/* Блок поиска и фильтров */}
              <WarehouseFilters
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                filters={filters}
                onFilterChange={setFilters}
                onResetFilters={handleResetFilters}
                totalFound={warehouses.length}
              />

              {/* Двухколоночная сетка: слева карта, справа список */}
              <div className="row g-4">
                <div className="col-lg-6">
                  <Suspense
                    fallback={
                      <div className="card h-100" role="status" aria-live="polite">
                        <div className="card-header bg-white fw-semibold">Карта складов</div>
                        <div
                          className="card-body d-flex align-items-center justify-content-center text-muted"
                          style={{ minHeight: '420px' }}
                        >
                          Загрузка карты...
                        </div>
                      </div>
                    }
                  >
                    <WarehouseMap
                      warehouses={warehouses}
                      selectedWarehouseId={selectedWarehouseId}
                      onSelectWarehouse={setSelectedWarehouseId}
                      onOpenDetails={handleOpenDetails}
                      pickMode={isFormOpen && Boolean(auth.token) && isPickingOnMap}
                      pickedCoords={isFormOpen ? draftCoords : null}
                      onPickCoordinates={handlePickCoordinates}
                      onCancelPick={handleCancelPickOnMap}
                    />
                  </Suspense>
                </div>
                <div className="col-lg-6">
                  <WarehouseList
                    warehouses={warehouses}
                    selectedWarehouseId={selectedWarehouseId}
                    onSelectWarehouse={setSelectedWarehouseId}
                    onOpenDetails={handleOpenDetails}
                    onAddWarehouse={handleAddWarehouse}
                    onDeleteWarehouse={handleDeleteWarehouse}
                    isSubmitting={isMutating}
                    isAuthenticated={Boolean(auth.token)}
                    isAddFormOpen={isAddFormOpen}
                    onToggleAddForm={handleToggleAddForm}
                    onRequireLogin={handleRequireLogin}
                    coordinates={formCoordinates}
                    onCoordinatesChange={setFormCoordinates}
                    isPickingOnMap={isPickingOnMap}
                    onStartPickOnMap={() => setIsPickingOnMap(true)}
                    onCancelPickOnMap={handleCancelPickOnMap}
                    editingWarehouse={editingWarehouse}
                    onStartEdit={handleStartEdit}
                    onUpdateWarehouse={handleUpdateWarehouse}
                    onCancelEdit={handleCancelEdit}
                  />
                </div>
              </div>
            </>
          )}

          {/* СТРАНИЦА 3: Фото, описание и контакты выбранного склада */}
          {activePage === 'details' && (
            <>
              {!viewedWarehouse ? (
                <div className="card p-5 text-center">
                  <h4 className="mb-2">Склад не выбран</h4>
                  <p className="text-muted mb-3">
                    Перейдите в каталог и выберите объект, чтобы посмотреть подробные
                    характеристики и контакты.
                  </p>
                  <div>
                    <button
                      type="button"
                      className="btn btn-brand"
                      onClick={() => setActivePage('search')}
                    >
                      Перейти к поиску
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
                    <h1 className="h2 mb-0">{viewedWarehouse.title}</h1>
                    <div className="d-flex gap-2">
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setActivePage('search')}
                      >
                        Назад к списку
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-brand"
                        onClick={() => {
                          setSelectedWarehouseId(viewedWarehouse.id);
                          setActivePage('search');
                        }}
                      >
                        Показать на карте
                      </button>
                      {viewedWarehouse.isOwner && auth.token && (
                        <>
                          <button
                            type="button"
                            className="btn btn-brand"
                            onClick={() => {
                              handleStartEdit(viewedWarehouse);
                              setActivePage('search');
                            }}
                            disabled={isMutating}
                          >
                            Редактировать
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger"
                            onClick={() => handleDeleteWarehouse(viewedWarehouse.id)}
                            disabled={isMutating}
                          >
                            Удалить
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="row g-4 mb-4">
                    <div className="col-md-4">
                      <div className="card h-100">
                        <div className="card-header bg-white fw-semibold">Фотография склада</div>
                        <div className="card-body d-flex flex-column align-items-center justify-content-center">
                          <img
                            src={detailsImgSrc}
                            className="img-fluid rounded border"
                            style={{ maxHeight: '260px', width: '100%', objectFit: 'cover' }}
                            alt={`Фотография склада «${viewedWarehouse.title}»`}
                            decoding="async"
                            loading="lazy"
                            onError={() => setDetailsPhotoFailed(true)}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="col-md-8">
                      <div className="card h-100">
                        <div className="card-header bg-white fw-semibold">
                          Описание и характеристики
                        </div>
                        <div className="card-body">
                          <p className="card-text">
                            {viewedWarehouse.description || 'Описание не заполнено.'}
                          </p>
                          <ul className="list-unstyled small text-muted mb-0">
                            <li>
                              Класс помещения: <strong>{viewedWarehouse.warehouseClass}</strong>
                            </li>
                            <li>
                              Общая площадь: <strong>{viewedWarehouse.area} м²</strong>
                            </li>
                            <li>
                              Отопление:{' '}
                              <strong>{viewedWarehouse.features?.heating ? 'Да' : 'Нет'}</strong>
                            </li>
                            <li>
                              Погрузочная рампа:{' '}
                              <strong>{viewedWarehouse.features?.ramp ? 'Да' : 'Нет'}</strong>
                            </li>
                            <li>
                              Охрана 24/7:{' '}
                              <strong>{viewedWarehouse.features?.security ? 'Да' : 'Нет'}</strong>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="card-header bg-white fw-semibold">
                      Контактные данные и условия
                    </div>
                    <div className="card-body">
                      <div className="row g-3">
                        <div className="col-sm-6 col-lg-3">
                          <div className="p-3 bg-light rounded h-100">
                            <div className="small text-muted">Телефон</div>
                            <div className="fw-semibold">
                              {viewedWarehouse.phone || 'Не указан'}
                            </div>
                          </div>
                        </div>
                        <div className="col-sm-6 col-lg-3">
                          <div className="p-3 bg-light rounded h-100">
                            <div className="small text-muted">Электронная почта</div>
                            <div className="fw-semibold">
                              {viewedWarehouse.email || 'Не указана'}
                            </div>
                          </div>
                        </div>
                        <div className="col-sm-6 col-lg-3">
                          <div className="p-3 bg-light rounded h-100">
                            <div className="small text-muted">Адрес</div>
                            <div className="fw-semibold">{viewedWarehouse.address}</div>
                          </div>
                        </div>
                        <div className="col-sm-6 col-lg-3">
                          <div className="p-3 bg-light rounded h-100">
                            <div className="small text-muted">Стоимость</div>
                            <div className="fw-semibold">
                              {Number(viewedWarehouse.pricePerMonth || 0).toLocaleString('ru-RU')}{' '}
                              руб/мес
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* СТРАНИЦЫ 4 и 5: Авторизация и регистрация */}
          {(activePage === 'login' || activePage === 'register') && (
            <div className="row justify-content-center">
              <div className="col-md-5 col-lg-4">
                <div className="card p-4">
                  <div className="card-body">
                    <h1 className="h2 card-title text-center mb-4">
                      {activePage === 'login' ? 'Вход в систему' : 'Регистрация'}
                    </h1>

                    {authError && (
                      <div className="alert alert-danger py-2 small" role="alert">
                        {authError}
                      </div>
                    )}

                    <form onSubmit={handleAuthSubmit}>
                      {activePage === 'register' && (
                        <div className="mb-3">
                          <label htmlFor="authUsername" className="form-label">
                            Имя пользователя
                          </label>
                          <input
                            id="authUsername"
                            type="text"
                            className="form-control"
                            value={authUsername}
                            onChange={(e) => setAuthUsername(e.target.value)}
                            disabled={isAuthSubmitting}
                            required
                          />
                        </div>
                      )}
                      <div className="mb-3">
                        <label htmlFor="authEmail" className="form-label">
                          Электронная почта
                        </label>
                        <input
                          id="authEmail"
                          type="email"
                          className="form-control"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          disabled={isAuthSubmitting}
                          required
                        />
                      </div>
                      <div className="mb-3">
                        <label htmlFor="authPassword" className="form-label">
                          Пароль
                        </label>
                        <input
                          id="authPassword"
                          type="password"
                          className="form-control"
                          minLength={activePage === 'register' ? 6 : undefined}
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          disabled={isAuthSubmitting}
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-brand w-100"
                        disabled={isAuthSubmitting}
                      >
                        {isAuthSubmitting
                          ? 'Подождите...'
                          : activePage === 'login'
                            ? 'Войти'
                            : 'Создать аккаунт'}
                      </button>
                    </form>

                    <div className="text-center mt-3 small">
                      {activePage === 'login' ? (
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-decoration-none p-0"
                          onClick={() => openAuthPage('register')}
                        >
                          Нет аккаунта? Зарегистрируйтесь
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-link btn-sm text-decoration-none p-0"
                          onClick={() => openAuthPage('login')}
                        >
                          Уже есть аккаунт? Войти
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Единый Footer (#707E7A) */}
      <footer className="site-footer text-white py-4 mt-auto">
        <div className="container d-flex flex-column flex-md-row justify-content-between align-items-center">
          <span>&copy; 2026 Склад+. Все права защищены.</span>
          <div className="mt-2 mt-md-0 d-flex gap-3">
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('main')}
            >
              Главная
            </button>
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('search')}
            >
              Поиск
            </button>
            <button
              type="button"
              className="btn btn-link text-white text-decoration-none p-0"
              onClick={() => setActivePage('details')}
            >
              Контакты
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
