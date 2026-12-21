/**
 *
 * Reldens - Test Avatar Extra Animations
 *
 * Tests the players animations configured besides the walk ones: the images they load, the animations they create with
 * their values and defaults, and the wrong or missing data, which only discards its own animation.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { LoggerOutputCapture } = require('./fixtures/logger-output-capture');
const { AvatarExtraAnimations } = projectRequire('./lib/users/client/avatar-extra-animations');
const { Logger } = projectRequire('@reldens/utils');

class TestAvatarExtraAnimations extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.avatarExtraAnimations = new AvatarExtraAnimations();
        this.playerSpriteSize = {frameWidth: 52, frameHeight: 72};
        this.walkFrames = {
            left: {start: 3, end: 5},
            right: {start: 6, end: 8},
            up: {start: 9, end: 11},
            down: {start: 0, end: 2}
        };
    }

    createScenePreloader(existingTextures, createdKeys = [])
    {
        let scenePreloader = {playerSpriteSize: this.playerSpriteSize, loadedSheets: [], requestedAnimations: []};
        scenePreloader.textures = {exists: (textureKey) => existingTextures.includes(textureKey)};
        scenePreloader.load = {spritesheet: (key, path, size) => scenePreloader.loadedSheets.push({key, path, size})};
        scenePreloader.createAnimationWith = (animationData) => {
            scenePreloader.requestedAnimations.push(animationData);
            return !createdKeys.includes(animationData.k) && Object.assign({}, animationData);
        };
        return scenePreloader;
    }

    async testTheSheetsOfTheAnimationsAreLoadedOnce()
    {
        await this.test('the images of the animations of every avatar are loaded once, with their frame size or the players one', async () => {
            let scenePreloader = this.createScenePreloader(['already_loaded']);
            let sheetsKeys = this.avatarExtraAnimations.preloadSheets(scenePreloader, {
                fadeDuration: 1000,
                collideWorldBounds: true,
                defaultFrames: Object.assign({}, this.walkFrames, {
                    fireball_cast: {asset_key: 'player_cast', start: 0, end: 3},
                    heal_cast: {asset_key: 'player_cast', start: 4, end: 7},
                    idle: {start: 0, end: 2}
                }),
                warriorFrames: {
                    attackShort_atk: {asset_key: 'warrior_attacks', frameWidth: 96, frameHeight: 80},
                    default_death: {asset_key: 'already_loaded'},
                    broken_hit: 'warrior_attacks',
                    empty_hit: null
                },
                sorcererFrames: 'wrong',
                Frames: null
            });
            this.assert.deepStrictEqual(
                [sheetsKeys, scenePreloader.loadedSheets.map(sheet => [
                    sheet.key,
                    sheet.path,
                    sheet.size.frameWidth,
                    sheet.size.frameHeight
                ])],
                [
                    ['player_cast', 'warrior_attacks'],
                    [
                        ['player_cast', '/assets/custom/sprites/player_cast.png', 52, 72],
                        ['warrior_attacks', '/assets/custom/sprites/warrior_attacks.png', 96, 80]
                    ]
                ]
            );
        });
    }

    async testAConfigurationWithoutFramesLoadsNothing()
    {
        await this.test('an animations config without frames or with only the walk loads no image', async () => {
            let scenePreloader = this.createScenePreloader([]);
            this.assert.deepStrictEqual(
                [
                    this.avatarExtraAnimations.preloadSheets(scenePreloader, {}),
                    this.avatarExtraAnimations.preloadSheets(scenePreloader, {defaultFrames: this.walkFrames}),
                    scenePreloader.loadedSheets
                ],
                [[], [], []]
            );
        });
    }

    async testTheAnimationsAreCreatedWithTheirValuesAndDefaults()
    {
        await this.test('every animation is created for its avatar with its values: all the frames, one time, the idle repeats', async () => {
            let scenePreloader = this.createScenePreloader(['journeyman', 'player_cast']);
            let createdKeys = this.avatarExtraAnimations.create(scenePreloader, 'journeyman', Object.assign({}, this.walkFrames, {
                idle_left: {start: 3, end: 3},
                idle: {repeat: 2},
                fireball_cast_left: {asset_key: 'player_cast', start: 4, end: 7, frameRate: 12, repeat: -1, destroyTime: 900},
                default_atk: {}
            }));
            this.assert.deepStrictEqual(createdKeys, [
                'journeyman_idle_left',
                'journeyman_idle',
                'journeyman_fireball_cast_left',
                'journeyman_default_atk'
            ]);
            this.assert.deepStrictEqual(
                scenePreloader.requestedAnimations.map(data => [data.k, data.img, data.start, data.end, data.repeat, data.frameRate, data.hide]),
                [
                    ['journeyman_idle_left', 'journeyman', 3, 3, -1, undefined, false],
                    ['journeyman_idle', 'journeyman', 0, -1, 2, undefined, false],
                    ['journeyman_fireball_cast_left', 'player_cast', 4, 7, -1, 12, false],
                    ['journeyman_default_atk', 'journeyman', 0, -1, 0, undefined, false]
                ]
            );
        });
    }

    async testTheDestroyTimeIsSetOnTheCreatedAnimation()
    {
        await this.test('the destroyTime is set on the created animation, 0 without it, and one created before is not changed', async () => {
            let createdAnimations = {};
            let scenePreloader = this.createScenePreloader(['journeyman'], ['journeyman_default_hit']);
            let createAnimationWith = scenePreloader.createAnimationWith;
            scenePreloader.createAnimationWith = (data) => createdAnimations[data.k] = createAnimationWith(data);
            let createdKeys = this.avatarExtraAnimations.create(
                scenePreloader,
                'journeyman',
                {fireball_atk: {destroyTime: 900}, default_atk: {}, default_hit: {destroyTime: 300}}
            );
            this.assert.deepStrictEqual(
                [
                    createdKeys,
                    createdAnimations.journeyman_fireball_atk.destroyTime,
                    createdAnimations.journeyman_default_atk.destroyTime,
                    createdAnimations.journeyman_default_hit
                ],
                [['journeyman_fireball_atk', 'journeyman_default_atk'], 900, 0, false]
            );
        });
    }

    async testWrongDataOnlyDiscardsItsAnimation()
    {
        await this.test('an animation with wrong data or without its image is logged and discarded, the others are created', async () => {
            let scenePreloader = this.createScenePreloader(['journeyman']);
            let createdKeys = [];
            let loggedText = await LoggerOutputCapture.capture(Logger.logLevels.error, async () => {
                createdKeys = this.avatarExtraAnimations.create(scenePreloader, 'journeyman', {
                    fireball_atk: 'wrong',
                    fireball_eff: 3,
                    fireball_cast: [0, 3],
                    heal_cast: null,
                    default_cast: {asset_key: 'missing_image', start: 0, end: 3},
                    default_atk: {start: 0, end: 3}
                });
            });
            this.assert.deepStrictEqual(createdKeys, ['journeyman_default_atk']);
            for(let expectedText of ['journeyman_fireball_atk', 'journeyman_fireball_cast', 'journeyman_heal_cast', 'missing_image']){
                this.assert.ok(loggedText.includes(expectedText), 'The error names "'+expectedText+'": '+loggedText);
            }
        });
    }

    async testMissingFramesCreateNothing()
    {
        await this.test('an avatar without frames config, or with a wrong one, creates no extra animation', async () => {
            let scenePreloader = this.createScenePreloader(['journeyman']);
            this.assert.deepStrictEqual(
                [undefined, null, false, 'wrong', [], {}, this.walkFrames].map(
                    avatarFrames => this.avatarExtraAnimations.create(scenePreloader, 'journeyman', avatarFrames)
                ),
                [[], [], [], [], [], [], []]
            );
        });
    }

}

module.exports.TestAvatarExtraAnimations = TestAvatarExtraAnimations;
