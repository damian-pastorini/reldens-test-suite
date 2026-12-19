/**
 *
 * Reldens - Test Custom Entities Overrides
 *
 * Tests that the customClasses of the server config reach the loaded entities through the data server initializer: the
 * entitiesConfig classes go over the built-in ones, the entitiesConfigOverride values change only their own entity (the
 * built-in menus are objects shared by every entity of the group) and never the next load, and the modelsOverrides
 * replace the generated models; without custom classes only the built-in overrides are loaded. The generated users
 * entity (without the changes of the built-in users override) and the players model are the custom classes. Every load
 * creates its own hot plug callbacks, so two loads are compared with the name of each function in place of it.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { DataServerInitializer } = projectRequire('./lib/game/server/data-server-initializer');
const { EntitiesConfigOverrides } = projectRequire('./lib/admin/server/entities-config-override');
const { UsersEntityOverride } = projectRequire('./lib/users/server/entities/users-entity-override');
const { UsersEntity } = projectRequire('./generated-entities/entities/users-entity');
const { rawRegisteredEntities } = projectRequire('./generated-entities/models/knex/registered-models-knex');
const { FileHandler } = projectRequire('@reldens/server-utils');
const { sc } = projectRequire('@reldens/utils');

class TestCustomEntitiesOverrides extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.themeManager = {
            projectRoot: process.cwd(),
            reldensModuleLibPath: FileHandler.joinPaths(process.cwd(), 'lib'),
            projectThemePath: FileHandler.joinPaths(process.cwd(), 'theme', 'default'),
            distPath: FileHandler.joinPaths(process.cwd(), 'dist')
        };
        this.menusEntities = ['skillsSkill', 'skillsGroups', 'users', 'players'];
        this.customMenus = {
            skillsSkill: {parentItemLabel: 'Custom Skills'},
            users: {parentItemLabel: 'Custom Users'}
        };
        this.customClassesWithoutEffect = [
            {},
            {objects: {npc_1: UsersEntity}},
            {entitiesConfig: {users: {navigationPosition: 12345}}},
            {entitiesConfig: {unknownEntity: UsersEntity}},
            {entitiesConfig: {}, entitiesConfigOverride: {}, modelsOverrides: {}}
        ];
    }

    initialize(customConfig)
    {
        let initialized = DataServerInitializer.initializeEntitiesAndDriver({
            config: Object.assign({user: 'test', database: 'test', storageDriver: 'knex'}, customConfig),
            dataServerDriver: {},
            serverManager: {isHotPlugEnabled: true, themeManager: this.themeManager}
        });
        this.assert.ok(initialized.dataServerConfig.loadedEntities);
        return initialized.dataServerConfig;
    }

    async testTheCustomEntityClassGoesOverTheBuiltInOne()
    {
        await this.test('a custom entitiesConfig class goes over the built-in override of its entity only', async () => {
            let usersMenu = {parentItemLabel: 'Users'};
            let builtIn = this.initialize({}).loadedEntities;
            let custom = this.initialize({customClasses: {entitiesConfig: {users: UsersEntity}}}).loadedEntities;
            this.assert.deepStrictEqual(builtIn.users.config, UsersEntityOverride.propertiesConfig(usersMenu));
            this.assert.deepStrictEqual(custom.users.config, UsersEntity.propertiesConfig(usersMenu));
            this.assert.notDeepStrictEqual(custom.users.config, builtIn.users.config);
            this.assert.deepStrictEqual(custom.players.config, builtIn.players.config);
        });
    }

    async testTheCustomMenuChangesOnlyItsEntity()
    {
        await this.test('an entitiesConfigOverride menu changes only its entity and never the next load', async () => {
            let builtInOverrides = sc.deepJsonClone(EntitiesConfigOverrides);
            let custom = this.initialize({customClasses: {entitiesConfigOverride: this.customMenus}}).loadedEntities;
            let next = this.initialize({}).loadedEntities;
            this.assert.deepStrictEqual(
                this.menusEntities.map(entityKey => custom[entityKey].config.parentItemLabel),
                ['Custom Skills', 'Skills', 'Custom Users', 'Users']
            );
            this.assert.deepStrictEqual(
                this.menusEntities.map(entityKey => next[entityKey].config.parentItemLabel),
                ['Skills', 'Skills', 'Users', 'Users']
            );
            this.assert.deepStrictEqual(EntitiesConfigOverrides, builtInOverrides);
        });
    }

    async testTheCustomModelReplacesTheGeneratedOne()
    {
        await this.test('a custom modelsOverrides class replaces the generated model of its entity only', async () => {
            let customModel = rawRegisteredEntities.players;
            let custom = this.initialize({customClasses: {modelsOverrides: {users: customModel}}});
            this.assert.notStrictEqual(customModel, rawRegisteredEntities.users);
            this.assert.strictEqual(custom.rawEntities.users, customModel);
            this.assert.strictEqual(custom.loadedEntities.users.rawEntity, customModel);
            this.assert.strictEqual(custom.rawEntities.stats, rawRegisteredEntities.stats);
            this.assert.strictEqual(this.initialize({}).rawEntities.users, rawRegisteredEntities.users);
        });
    }

    async testOtherCustomClassesKeepTheBuiltInOverrides()
    {
        await this.test('without entities custom classes, or with invalid ones, the built-in overrides stay', async () => {
            let builtIn = this.initialize({});
            for(let customClasses of this.customClassesWithoutEffect){
                let initialized = this.initialize({customClasses});
                this.assert.strictEqual(
                    this.describeEntities(initialized.loadedEntities),
                    this.describeEntities(builtIn.loadedEntities)
                );
                this.assert.deepStrictEqual(initialized.rawEntities, builtIn.rawEntities);
            }
        });
    }

    describeEntities(loadedEntities)
    {
        return sc.toJsonString(
            loadedEntities,
            (key, value) => sc.isFunction(value) ? 'function '+value.name : value
        );
    }

}

module.exports.TestCustomEntitiesOverrides = TestCustomEntitiesOverrides;
