/**
 *
 * Reldens - Test Player Skill Animations
 *
 * Tests the animations the players own sprites play for every state of their skills, added only to the players frames
 * config (exclusive group, the second player placed next to the first one in the open forest and targeted by it, both
 * clients recorded by CharacterAnimationsSteps): a fireball plays its cast and its bullet on the caster in the direction of the target and
 * the default hit on the target, over the skill sprites that are still created, and the caster goes back to its still
 * image; every skill plays its own execution and the default one covers the skills without it; a heal on the own player
 * plays its cast and its effect; and the wrong animations (a missing image, a value that is not an animation, frames out
 * of the sheet) are ignored while the right ones still play, with no client error.
 *
 */

const { projectRequire } = require('../project-require');
const { BaseE2eTest } = require('./base-e2e-test');
const { CombatSkillCasting } = require('./helpers/combat-skill-casting');
const { CharacterAnimationsSteps } = require('./helpers/character-animations-steps');
const { DeathObserverSteps } = require('./helpers/death-observer-steps');
const { GameplayE2eStateApi } = require('./helpers/gameplay-e2e-state-api');
const { SceneSpritesRecorder } = require('./helpers/scene-sprites-recorder');
const { TimeConstants } = require('./helpers/time-constants');
const { ActionsConst } = projectRequire('./lib/actions/constants');
let test = BaseE2eTest.test;
let expect = BaseE2eTest.expect;

class TestPlayerSkillAnimations
{

    static ATTACK_SHORT = 'attackShort';
    static ATTACK_BULLET = 'attackBullet';
    static FIREBALL = 'fireball';
    static HEAL = 'heal';
    static NO_CRITICAL = {criticalChance: 0};
    static DIRECT_ATTACK = {criticalChance: 0, range: 0};
    static MISSING_SHEET = 'e2e-missing-sheet';
    static OUT_OF_SHEET_FRAMES = {start: 900, end: 902};

    static async enterPlayers(context, animations)
    {
        test.setTimeout(
            test.info().timeout
            + TimeConstants.forLongRun(TimeConstants.GAME_START + TimeConstants.NAVIGATION, context.longRun)
        );
        await CharacterAnimationsSteps.addPlayersAnimations(context, animations);
        let combat = await CombatSkillCasting.prepareObservedEnemyTarget(context);
        await CombatSkillCasting.targetSecondPlayer(context.page, context.secondPage, combat);
        let caster = await GameplayE2eStateApi.fetchPlayer(context.gameConfig, combat.roomName, combat.playerName);
        await CombatSkillCasting.setPlayerStats(combat, {mp: caster.statsBase.mp});
        let casterSessionId = await DeathObserverSteps.fetchSessionId(context.page);
        combat.clients = [];
        for(let page of [context.page, context.secondPage]){
            let client = {
                page,
                caster: await CharacterAnimationsSteps.fetchPlayerCharacter(page, casterSessionId),
                target: await CharacterAnimationsSteps.fetchPlayerCharacter(page, combat.targetPlayer.sessionId)
            };
            client.direction = (await CharacterAnimationsSteps.fetchDirection(page, client.caster, client.target)).longest;
            client.targetDirection = (await CharacterAnimationsSteps.fetchCurrent(page, client.target)).stateKey;
            client.casterDirection = (await CharacterAnimationsSteps.fetchCurrent(page, client.caster)).stateKey;
            await SceneSpritesRecorder.start(page);
            await CharacterAnimationsSteps.record(page, [client.caster, client.target]);
            combat.clients.push(client);
        }
        return combat;
    }

    static async expectCasterStill(client, direction)
    {
        await CharacterAnimationsSteps.expectCurrent(
            client.page,
            client.caster,
            {stateKey: direction, isPlaying: false, visible: true},
            'The caster goes back to its still image'
        );
    }

    static async runSkillStatesTest(context)
    {
        let steps = CharacterAnimationsSteps;
        let fireball = TestPlayerSkillAnimations.FIREBALL;
        let defaultHit = ActionsConst.DEFAULT_HIT_ANIMATION_KEY;
        let combat = await TestPlayerSkillAnimations.enterPlayers(context, Object.assign(
            steps.buildDirections(fireball+'_cast', {repeat: -1}),
            steps.buildDirections(fireball+'_bullet'),
            steps.buildDirections(defaultHit)
        ));
        await CombatSkillCasting.changeSkill(combat, context.e2eGroup, fireball, TestPlayerSkillAnimations.NO_CRITICAL);
        await CombatSkillCasting.castSkill(context.page, combat, fireball, 1);
        for(let client of combat.clients){
            await steps.expectStates(
                client.page,
                client.caster,
                [fireball+'_cast_'+client.direction, fireball+'_bullet_'+client.direction],
                'The caster plays its cast and its bullet animations toward the target'
            );
            await steps.expectStates(
                client.page,
                client.target,
                [defaultHit+'_'+client.targetDirection],
                'The target plays its hit animation'
            );
            await TestPlayerSkillAnimations.expectCasterStill(client, client.direction);
            await SceneSpritesRecorder.waitForTextures(client.page, [fireball+'_cast', defaultHit], combat.timeout);
        }
        await context.screenshots.capture(context.secondPage, 'player-own-skill-animations');
    }

    static async runSkillExecutionsTest(context)
    {
        let attackShort = TestPlayerSkillAnimations.ATTACK_SHORT;
        let attackBullet = TestPlayerSkillAnimations.ATTACK_BULLET;
        let frames = CharacterAnimationsSteps.DIRECTIONS_FRAMES.left;
        let combat = await TestPlayerSkillAnimations.enterPlayers(context, {
            [attackShort+ActionsConst.ACTIONS.SUFFIX.ATTACK]: frames,
            ['default'+ActionsConst.ACTIONS.SUFFIX.BULLET]: frames
        });
        for(let skillKey of [attackShort, attackBullet]){
            await CombatSkillCasting.changeSkill(
                combat,
                context.e2eGroup,
                skillKey,
                TestPlayerSkillAnimations.DIRECT_ATTACK
            );
        }
        await CombatSkillCasting.castSkill(context.page, combat, attackShort, 1);
        await CombatSkillCasting.castSkill(context.page, combat, attackBullet, 2);
        for(let client of combat.clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.caster,
                [attackShort+ActionsConst.ACTIONS.SUFFIX.ATTACK, 'default'+ActionsConst.ACTIONS.SUFFIX.BULLET],
                'The first skill plays its own execution and the second one the default bullet'
            );
            await TestPlayerSkillAnimations.expectCasterStill(client, client.direction);
        }
    }

    static async runSelfEffectTest(context)
    {
        let heal = TestPlayerSkillAnimations.HEAL;
        let combat = await TestPlayerSkillAnimations.enterPlayers(context, Object.assign(
            CharacterAnimationsSteps.buildDirections(heal+'_cast', {repeat: -1}),
            CharacterAnimationsSteps.buildDirections(heal+ActionsConst.ACTIONS.SUFFIX.EFFECT)
        ));
        await CombatSkillCasting.targetSelf(context.page);
        await CombatSkillCasting.expectSkillRun(context.page, combat, heal, true, 'The heal runs');
        for(let client of combat.clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.caster,
                [
                    heal+'_cast_'+client.casterDirection,
                    heal+ActionsConst.ACTIONS.SUFFIX.EFFECT+'_'+client.casterDirection
                ],
                'The healed player plays the cast and the effect in its own direction'
            );
            await TestPlayerSkillAnimations.expectCasterStill(client, client.casterDirection);
        }
    }

    static async runWrongAnimationsTest(context)
    {
        let fireball = TestPlayerSkillAnimations.FIREBALL;
        let defaultHit = ActionsConst.DEFAULT_HIT_ANIMATION_KEY;
        let pageErrors = [];
        for(let page of [context.page, context.secondPage]){
            page.on('pageerror', error => pageErrors.push(error.message));
        }
        let combat = await TestPlayerSkillAnimations.enterPlayers(context, {
            [fireball+'_cast']: {'asset_key': TestPlayerSkillAnimations.MISSING_SHEET, start: 0, end: 2},
            [fireball+'_bullet']: TestPlayerSkillAnimations.MISSING_SHEET,
            ['default'+ActionsConst.ACTIONS.SUFFIX.ATTACK]: TestPlayerSkillAnimations.OUT_OF_SHEET_FRAMES,
            [defaultHit]: CharacterAnimationsSteps.DIRECTIONS_FRAMES.down
        });
        await CombatSkillCasting.changeSkill(combat, context.e2eGroup, fireball, TestPlayerSkillAnimations.NO_CRITICAL);
        await CombatSkillCasting.castSkill(context.page, combat, fireball, 1);
        for(let client of combat.clients){
            await CharacterAnimationsSteps.expectCurrent(
                client.page,
                client.target,
                {stateKey: client.targetDirection, isPlaying: false},
                'The first hit ends before the second one, a hit never interrupts a playing animation'
            );
        }
        await CombatSkillCasting.changeSkill(
            combat,
            context.e2eGroup,
            TestPlayerSkillAnimations.ATTACK_SHORT,
            TestPlayerSkillAnimations.DIRECT_ATTACK
        );
        await CombatSkillCasting.castSkill(context.page, combat, TestPlayerSkillAnimations.ATTACK_SHORT, 2);
        for(let client of combat.clients){
            await CharacterAnimationsSteps.expectStates(
                client.page,
                client.target,
                [defaultHit, defaultHit],
                'The right animation plays on both hits'
            );
            await CharacterAnimationsSteps.expectStates(client.page, client.caster, [], 'The wrong ones never play');
            await TestPlayerSkillAnimations.expectCasterStill(client, client.direction);
        }
        expect(pageErrors, 'No client fails with the wrong animations').toEqual([]);
    }

    static run()
    {
        test.describe('Player Skill Animations', () => {
            test('caster and target sprites play their own cast, bullet and hit animations on every client', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerSkillAnimations.runSkillStatesTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('every skill plays its own execution and the default one covers the others', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerSkillAnimations.runSkillExecutionsTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('heal on the own player plays its cast and its effect', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerSkillAnimations.runSelfEffectTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
            test('wrong animations are ignored and the right ones still play', async ({ page, secondPage, screenshots, gameConfig, e2eGroup, longRun }) => {
                await TestPlayerSkillAnimations.runWrongAnimationsTest({page, secondPage, screenshots, gameConfig, e2eGroup, longRun});
            });
        });
    }

}

TestPlayerSkillAnimations.run();
