import purgecss from '@fullhuman/postcss-purgecss';

// Удаляем из итогового CSS неиспользуемые классы Bootstrap, сохраняя
// динамические классы Leaflet и собственные классы карты.
export default {
  plugins: [
    purgecss({
      content: ['./index.html', './src/**/*.{js,jsx}'],
      safelist: {
        standard: [/^leaflet/, /^custom-warehouse/, /^map-/],
      },
    }),
  ],
};
