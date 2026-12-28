/**
 * Начальный массив объектов складов.
 * Каждый объект содержит характеристики для фильтрации и координаты [lat, lng]
 * для отображения маркера на интерактивной карте.
 */
export const initialWarehouses = [
  {
    id: 1,
    title: 'Логистический комплекс «Южный»',
    warehouseClass: 'A', // Класс склада: A, B или C
    address: 'г. Ростов-на-Дону, ул. 1-я Луговая, 42',
    coords: [47.2015, 39.7128],
    area: 1200,          // Площадь в кв. м
    pricePerMonth: 65000, // Арендная ставка, руб/мес
    features: {
      heating: true,     // Отапливаемый
      ramp: true,        // Наличие погрузочной рампы/пандуса
      security: true     // Круглосуточная охрана
    },
    phone: '+7 (863) 200-11-22',
    email: 'south@skladplus.ru',
    description: 'Современный отапливаемый склад класса A с высотой потолков 12 м, антипылевым полом и удобным подъездом для еврофур.'
  },
  {
    id: 2,
    title: 'Складской терминал «Северный»',
    warehouseClass: 'B',
    address: 'г. Ростов-на-Дону, ул. Особенная, 78',
    coords: [47.2842, 39.6895],
    area: 450,
    pricePerMonth: 28000,
    features: {
      heating: true,
      ramp: false,
      security: true
    },
    phone: '+7 (863) 200-33-44',
    email: 'north@skladplus.ru',
    description: 'Сухое отапливаемое помещение с нулевым заездом для малотоннажного транспорта. Огороженная территория с видеонаблюдением.'
  },
  {
    id: 3,
    title: 'Ангар «Западный промузел»',
    warehouseClass: 'C',
    address: 'г. Ростов-на-Дону, ул. Доватора, 154',
    coords: [47.2361, 39.6154],
    area: 800,
    pricePerMonth: 32000,
    features: {
      heating: false,
      ramp: true,
      security: false
    },
    phone: '+7 (863) 200-55-66',
    email: 'west@skladplus.ru',
    description: 'Холодный металлический ангар для хранения строительных материалов, техники и нетребовательных к температуре грузов.'
  },
  {
    id: 4,
    title: 'Мини-склад «Центральный»',
    warehouseClass: 'B',
    address: 'г. Ростов-на-Дону, пр. Будённовский, 93',
    coords: [47.2314, 39.7061],
    area: 150,
    pricePerMonth: 14000,
    features: {
      heating: true,
      ramp: false,
      security: true
    },
    phone: '+7 (863) 200-77-88',
    email: 'center@skladplus.ru',
    description: 'Компактный складской бокс в центре города для интернет-магазинов и дистрибьюторов. Доступ 24/7.'
  }
];