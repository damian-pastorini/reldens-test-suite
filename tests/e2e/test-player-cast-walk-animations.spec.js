/**
 *
 * Reldens - Test Player Cast Walk Animations
 *
 * Tests the own cast animation of a player that walks while it casts (exclusive group, the caster alone on the town
 * return point with a clear line of tiles, the second player watching next to the town NPC, every frame of the caster
 * recorded on both clients by CharacterAnimationsSteps): a heal and a walk sent together play the cast to its end over
 * the walk and the walk after it, and with "walkInterruptsCharacterAnimations" the walk replaces the cast from the first
 * step; and a cast with "blockMovement" started while the player walks to a tile stops it where it is until the cast
 * ends, then the player continues to that tile, with its cast animation played only while it is stopped.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { TeamSteps } = require('./helpers/team-steps');
const { WalkObserverSetup } = require('./helpers/walk-observer-setup');
const { CombatSkillCasting } = require('./helpers/combat-skill-casting');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { E2eSeedAndRestoreApi } = require('./helpers/e2e-seed-and-restore-api');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { RoomMessagesRecorder } = require('./helpers/room-messages-recorder');
const { RoomMovementApi } = require('./helpers/room-movement-api');
const { Login } = require('./helpers/login');
const { TimeConstants } = require('./helpers/time-constants');
const { ActionsConst } = projectRequire('./lib/actions/constants');
const { GameConst } = projectRequire('./lib/game/constants');
const { sc } = projectRequire('@reldens/utils');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestPlayerCastWalkAnimations
{

    static HEAL = 'heal';
    static CAST_KEY = 'heal_cast';
    static SHORT_CAST_MS = 400;
    static BLOCKING_CAST_MS = 3000;
    static STOPPED_CHECK_MS = 500;
    static WALK_DISTANCES = [8, 7, 6];

    static async enterCaster(context, skillProperties)
    {
        test.setTimeout(
            test.info().timeout + TimeConstants.forLongRun(TimeConstants.GAME_START, context.longRun)
        );
        await CharacterAnimationsSteps.addPlayersAnimations(
            context,
            CharacterAnimationsSteps.buildDirections(TestPlayerCastWalkAnimations.CAST_KEY, {repeat: -1})
        );
        let players = await TeamSteps.enterPlayers(context, 2);
        let walkContext = await WalkObserverSetup.placeWalkerAlone(context, players[0], players[1]);
        let combat = {
            gameConfig: context.gameConfig,
            roomName: Login.TOWN_ROOM_NAME,
            playerName: players[0].playerName,
            timeout: TimeConstants.SERVER_RESPONSE
        };
        let start = await walkContext.fetchPlayer();
        let caster = await GameplayE2eStateApi.fetchPlayer(context.gameConfig, combat.roomName, combat.playerName);
        await CombatSkillCasting.setPlayerStats(combat, {mp: caster.statsBase.mp});
        await CombatSkillCasting.changeSkill(
            combat,
            context.e2eGroup,
            TestPlayerCastWalkAnimations.HEAL,
            skillProperties
        );
        let targetTile = await RoomMovementApi.fetchClearLineTile(
            context.gameConfig,
            combat.roomName,
            combat.playerName,
            TestPlayerCastWalkAnimations.WALK_DISTANCES
        );
        expect(targetTile, 'A clear line of tiles starts on the caster').toBeTruthy();
        let clients = [];
        for(let player of players){
            let character = await CharacterAnimationsSteps.fetchPlayerCharacter(player.page, players[0].sessionId);
            clients.push({
                page: player.page,
                character,
                direction: (await CharacterAnimationsSteps.fetchCurrent(player.page, character)).stateKey
            });
            await CharacterAnimationsSteps.record(player.page, [character]);
            await CharacterAnimationsSteps.recordFrames(player.page, character);
        }
        return {
            walkContext,
            combat,
            clients,
            targetTile,
            walkDirection: CharacterAnimationsSteps.lineDirection([start.currentCol, start.currentRow], targetTile),
            healMessage: {
                act: ActionsConst.ACTION,
                type: TestPlayerCastWalkAnimations.HEAL,
                target: {id: players[0].sessionId, type: GameConst.TYPE_PLAYER}
            },
            walkMessage: {act: GameConst.POINTER, column: targetTile[0], row: targetTile[1]}
        };
    }

    static async expectOnTargetTile(entered)
    {
        await WalkObserverSetup.expectStillOnTile(
            entered.walkContext,
            entered.targetTile,
            'The caster ends on its target tile'
        );
    }

    static async expectCastStates(entered, fetchDirection, message)
    {
        for(let client of entered.clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.character,
                [TestPlayerCastWalkAnimations.CAST_KEY+'_'+fetchDirection(client)],
                message
            );
        }
    }

    static async expectMovingStates(entered, fetchExpectedStates, message)
    {
        for(let client of entered.clients){
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                {stateKey: entered.walkDirection, isPlaying: false},
                'The caster ends still in the direction of its walk'
            );
            let movingFrames = await CharacterAnimationsSteps.fetchMovingFrames(client.page);
            expect([...new Set(movingFrames.map(frame => frame.stateKey))], message).toEqual(fetchExpectedStates(client));
        }
    }

    static async runCastWhileWalkingTest(context, configValues, fetchExpectedStates, message)
    {
        await E2eSeedAndRestoreApi.overrideConfigs(context.gameConfig, context.e2eGroup, configValues);
        let entered = await TestPlayerCastWalkAnimations.enterCaster(
            context,
            {castTime: TestPlayerCastWalkAnimations.SHORT_CAST_MS}
        );
        await RoomMessagesRecorder.sendMessages(context.page, [entered.healMessage, entered.walkMessage]);
        await TestPlayerCastWalkAnimations.expectOnTargetTile(entered);
        await TestPlayerCastWalkAnimations.expectCastStates(
            entered,
            client => client.direction,
            'The cast animation starts once'
        );
        await TestPlayerCastWalkAnimations.expectMovingStates(
            entered,
            client => fetchExpectedStates(client, entered.walkDirection),
            message
        );
    }

    static async runBlockedWalkTest(context)
    {
        let entered = await TestPlayerCastWalkAnimations.enterCaster(context, {
            castTime: TestPlayerCastWalkAnimations.BLOCKING_CAST_MS,
            customData: sc.toJsonString({blockMovement: true})
        });
        await RoomMessagesRecorder.sendMessage(context.page, entered.walkMessage);
        for(let client of entered.clients){
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.character,
                {stateKey: entered.walkDirection, isPlaying: true},
                'Every client shows the player walking before the cast',
                TimeConstants.SERVER_RESPONSE
            );
        }
        await RoomMessagesRecorder.sendMessage(context.page, entered.healMessage);
        await expect.poll(
            async () => (await CombatSkillCasting.fetchSkill(entered.combat, TestPlayerCastWalkAnimations.HEAL)).isCasting,
            {message: 'The cast starts', timeout: TimeConstants.SERVER_RESPONSE, intervals: [50]}
        ).toBe(true);
        let stopped = await entered.walkContext.fetchPlayer();
        await context.page.waitForTimeout(TestPlayerCastWalkAnimations.STOPPED_CHECK_MS);
        let blocked = await entered.walkContext.fetchPlayer();
        expect(
            (await CombatSkillCasting.fetchSkill(entered.combat, TestPlayerCastWalkAnimations.HEAL)).isCasting,
            'The cast is still running'
        ).toBe(true);
        expect([blocked.x, blocked.y], 'The walking player is stopped by the cast').toEqual([stopped.x, stopped.y]);
        expect([blocked.currentCol, blocked.currentRow], 'The cast starts before the end of the walk').not.toEqual(
            entered.targetTile
        );
        await TestPlayerCastWalkAnimations.expectOnTargetTile(entered);
        await TestPlayerCastWalkAnimations.expectCastStates(
            entered,
            () => entered.walkDirection,
            'The cast animation plays in the direction of the walk'
        );
        await context.screenshots.capture(context.secondPage, 'player-after-the-blocking-cast');
    }

    static run()
    {
        test.describe('Player Cast Walk Animations', () => {
            test('cast animation plays to its end over the walk and the walk continues after it', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerCastWalkAnimations.runCastWhileWalkingTest(
                    {page, secondPage, screenshots, gameConfig, e2eGroup, longRun},
                    {},
                    (client, walkDirection) => [
                        TestPlayerCastWalkAnimations.CAST_KEY+'_'+client.direction,
                        walkDirection
                    ],
                    'The moving caster plays its cast first and its walk after it'
                );
            });
            test('walk replaces the cast animation when the option is on', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerCastWalkAnimations.runCastWhileWalkingTest(
                    {page, secondPage, screenshots, gameConfig, e2eGroup, longRun},
                    {[GameConst.CHARACTER_ANIMATIONS.CONFIG_PATHS.WALK_INTERRUPTS]: true},
                    (client, walkDirection) => [walkDirection],
                    'The moving caster only plays its walk'
                );
            });
            test('cast that blocks the movement stops a walking player until it ends', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerCastWalkAnimations.runBlockedWalkTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestPlayerCastWalkAnimations.run();
