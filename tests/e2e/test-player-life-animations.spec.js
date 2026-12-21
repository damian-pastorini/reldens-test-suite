/**
 *
 * Reldens - Test Player Life Animations
 *
 * Tests the animations the players own sprites play out of the skills, added only to the players frames config
 * (exclusive group, recorded by CharacterAnimationsSteps): the player killed in the forest (DeathReviveSteps) is still
 * shown on both clients while its death animation plays, its own game over client included, it is hidden when that
 * animation ends, and it plays its revive when it is revived in place; a level up plays the animation of the reached
 * level number or the default one; and an used item plays the animation of that item on the player on both clients.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { DeathObserverSteps } = require('./helpers/death-observer-steps');
const { DeathReviveSteps } = require('./helpers/death-revive-steps');
const { ItemGrowthSteps } = require('./helpers/item-growth-steps');
const { ItemsSteps } = require('./helpers/items-steps');
const { PlayerLevelSteps } = require('./helpers/player-level-steps');
const { TradeSteps } = require('./helpers/trade-steps');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { Selectors } = require('./selectors');
const { InventoryConst } = projectRequire('./lib/inventory/constants');
const { PlayerReviveDisplay } = projectRequire('./lib/game/client/player-revive-display');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestPlayerLifeAnimations
{

    static DEATH_KEY = 'default_death';
    static DEATH_FRAMES = {start: 0, end: 2, frameRate: 2};
    static LEVEL = 5;
    static DEFAULT_LEVEL_KEY = 'level_default';

    static async expectStartedShown(client, stateKey, message)
    {
        expect(
            (await CharacterAnimationsSteps.fetchStarted(client.page, client.character)).filter(
                started => stateKey === started.stateKey
            ),
            message
        ).toEqual([{stateKey, visible: true}]);
    }

    static async runDeathAndReviveTest(context)
    {
        let deathKey = TestPlayerLifeAnimations.DEATH_KEY;
        let reviveKey = PlayerReviveDisplay.ANIMATION_KEY;
        await DeathReviveSteps.prepareDeath(context, DeathReviveSteps.TELEPORT_OFF);
        await CharacterAnimationsSteps.addPlayersAnimations(context, {
            [deathKey]: TestPlayerLifeAnimations.DEATH_FRAMES,
            [reviveKey]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.up
        });
        await DeathObserverSteps.loginBothInForest(context);
        let deadSessionId = await DeathObserverSteps.fetchSessionId(context.page);
        let clients = [];
        for(let page of [context.page, context.secondPage]){
            let client = {page, character: await CharacterAnimationsSteps.fetchPlayerCharacter(page, deadSessionId)};
            await CharacterAnimationsSteps.record(page, [client.character]);
            clients.push(client);
        }
        await DeathReviveSteps.killPlayerInForest(context, {}, 'The first player died');
        for(let client of clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.character,
                [deathKey],
                'The killed player plays its death'
            );
            await TestPlayerLifeAnimations.expectStartedShown(client, deathKey, 'It is shown while it dies');
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                {stateKey: deathKey, visible: false, isPlaying: false},
                'It is hidden when its death animation ends'
            );
        }
        await expect(context.page.locator(Selectors.gameOver.box), 'The dead player sees its game over').toBeVisible();
        for(let client of clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.character,
                [deathKey, reviveKey],
                'The revived player plays its revive',
                TimeConstants.PLAYER_REVIVE
            );
            await TestPlayerLifeAnimations.expectStartedShown(client, reviveKey, 'It is shown again when it revives');
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                {stateKey: expect.not.stringContaining(reviveKey), visible: true, isPlaying: false},
                'It goes back to its still image'
            );
        }
        await context.screenshots.capture(context.secondPage, 'player-after-its-own-revive');
    }

    static async runLevelUpTest(context)
    {
        let gameConfig = context.gameConfig;
        let levelKey = 'level_'+TestPlayerLifeAnimations.LEVEL;
        let defaultLevelKey = TestPlayerLifeAnimations.DEFAULT_LEVEL_KEY;
        await CharacterAnimationsSteps.addPlayersAnimations(context, {
            [levelKey]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.up,
            [defaultLevelKey]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.left
        });
        await PlayerLevelSteps.setClassPathLevel(gameConfig, context.e2eGroup, TestPlayerLifeAnimations.LEVEL - 1, 0);
        await Login.loginRootPlayer(context.page, gameConfig, context.longRun);
        let character = await CharacterAnimationsSteps.fetchPlayerCharacter(
            context.page,
            await DeathObserverSteps.fetchSessionId(context.page)
        );
        await CharacterAnimationsSteps.record(context.page, [character]);
        for(let expectedStates of [[levelKey], [levelKey, defaultLevelKey]]){
            await ItemGrowthSteps.addNextLevelExperience(gameConfig, Login.TOWN_ROOM_NAME);
            await CharacterAnimationsSteps.expectStates(
                context.page,
                character,
                expectedStates,
                'Each level up plays the animation of its level or the default one'
            );
        }
        await context.screenshots.capture(context.page, 'player-own-level-up');
    }

    static async runUsedItemTest(context)
    {
        let potionKey = context.gameConfig.e2eConsumableItemId;
        let usedKey = InventoryConst.ANIMATION_KEY_PREFIX+potionKey;
        test.setTimeout(test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun));
        await CharacterAnimationsSteps.addPlayersAnimations(
            context,
            {[usedKey]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.up}
        );
        let players = await TradeSteps.enterPlayers(context, 2);
        await ItemsSteps.lowerStat(context, players[0], 'hp');
        let characters = [];
        for(let player of players){
            let character = await CharacterAnimationsSteps.fetchPlayerCharacter(player.page, players[0].sessionId);
            let otherCharacter = await CharacterAnimationsSteps.fetchPlayerCharacter(player.page, players[1].sessionId);
            await CharacterAnimationsSteps.record(player.page, [character, otherCharacter]);
            characters.push({page: player.page, character, otherCharacter});
        }
        await TradeSteps.sendItemAction(context, players[0], InventoryConst.ACTIONS.USE, potionKey);
        for(let client of characters){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.character,
                [usedKey],
                'The player that uses the item plays its animation'
            );
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.otherCharacter,
                [],
                'The other player plays nothing'
            );
        }
        await context.screenshots.capture(context.secondPage, 'player-own-used-item');
    }

    static run()
    {
        test.describe('Player Life Animations', () => {
            test('killed player plays its death, is hidden when it ends and plays its revive on every client', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerLifeAnimations.runDeathAndReviveTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('level up plays the animation of the reached level or the default one', async ({ page, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerLifeAnimations.runLevelUpTest({page, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('used item plays its animation on the player that uses it on every client', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerLifeAnimations.runUsedItemTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestPlayerLifeAnimations.run();
