'use strict';

const { defineApp } = require('@strapi/strapi');

// Права, необходимые приложению для работы каталога и загрузки фотографий.
// Bootstrap идемпотентно добавляет только отсутствующие разрешения.
const REQUIRED_PERMISSIONS = {
  public: ['api::warehouse.warehouse.find', 'api::warehouse.warehouse.findOne'],
  authenticated: [
    'api::warehouse.warehouse.find',
    'api::warehouse.warehouse.findOne',
    'api::warehouse.warehouse.create',
    'api::warehouse.warehouse.update',
    'api::warehouse.warehouse.delete',
    'plugin::upload.content-api.upload',
  ],
};

async function ensurePermissions(strapi) {
  const allPermissions = await strapi.db
    .query('plugin::users-permissions.permission')
    .findMany({ populate: ['role'] });

  for (const [roleType, actions] of Object.entries(REQUIRED_PERMISSIONS)) {
    const role = await strapi.db
      .query('plugin::users-permissions.role')
      .findOne({ where: { type: roleType } });

    if (!role) continue;

    const existingActions = new Set(
      allPermissions.filter((permission) => permission.role?.id === role.id).map((p) => p.action)
    );

    for (const action of actions) {
      if (existingActions.has(action)) continue;
      await strapi.db.query('plugin::users-permissions.permission').create({
        data: { action, role: role.id },
      });
      strapi.log.info(`[bootstrap] Выдано право ${roleType}: ${action}`);
    }
  }
}

module.exports = defineApp({
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/*{ strapi }*/) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }) {
    await ensurePermissions(strapi);
  },
});
