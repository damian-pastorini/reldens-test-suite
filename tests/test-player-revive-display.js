/**
 *
 * Reldens - Test Player Revive Display
 *
 * Tests the revive message on a client: the revived player is shown again with its name, the revive sprite plays on its
 * position when it exists, only the client of the revived player closes its game over box, and the own sprite of the
 * player leaves its death and plays its own revive when it has one. An unknown player, a missing animation or a player
 * without name never fail. A dead or disabled target at zero life is not killed again.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { CharacterSpriteBuilder } = require('./fixtures/character-sprite-builder');
const { PlayerReviveDisplay } = projectRequire('./lib/game/client/player-revive-display');
const { Battle } = projectRequire('./lib/actions/server/battle');
const { GameConst } = projectRequire('./lib/game/constants');

class TestPlayerReviveDisplay extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.ownPlayerId = 'own-session';
        this.otherPlayerId = 'other-session';
        this.leftOff = 3;
        this.topOff = 20;
    }

    createPlayerSprite(x, y, playerAnimations)
    {
        return CharacterSpriteBuilder.createCharacter(
            playerAnimations,
            {spriteProps: {x, y, visible: false, nameSprite: {visible: false}}}
        );
    }

    createSetup(hasAnimation = true, playerAnimations = {})
    {
        let setup = {closedBoxes: [], createdSprites: [], completeCallbacks: []};
        setup.players = {
            [this.ownPlayerId]: this.createPlayerSprite(10, 20, playerAnimations),
            [this.otherPlayerId]: this.createPlayerSprite(30, 40, playerAnimations)
        };
        setup.currentPlayer = {
            playerId: this.ownPlayerId,
            players: setup.players,
            leftOff: this.leftOff,
            topOff: this.topOff
        };
        setup.gameManager = {
            getCurrentPlayer: () => setup.currentPlayer,
            gameDom: {
                getElement: (selector) => ({classList: {add: (className) => setup.closedBoxes.push({selector, className})}})
            }
        };
        setup.scene = {
            stopOnDeathOrDisabledSent: true,
            getAnimationByKey: () => hasAnimation,
            physics: {add: {sprite: (x, y, key) => this.createAnimationSprite(setup, x, y, key)}}
        };
        return setup;
    }

    createAnimationSprite(setup, x, y, key)
    {
        let animationSprite = {x, y, key, playedKeys: [], destroyed: false};
        animationSprite.setDepth = (depth) => animationSprite.depth = depth;
        animationSprite.destroy = () => animationSprite.destroyed = true;
        animationSprite.anims = {
            play: (playedKey) => {
                animationSprite.playedKeys.push(playedKey);
                return {on: (eventKey, callback) => setup.completeCallbacks.push({eventKey, callback})};
            }
        };
        setup.createdSprites.push(animationSprite);
        return animationSprite;
    }

    show(setup, message)
    {
        return PlayerReviveDisplay.show(
            Object.assign({act: GameConst.REVIVED}, message),
            setup.gameManager,
            setup.scene
        );
    }

    assertBoxKeptOpen(setup)
    {
        this.assert.deepStrictEqual(setup.closedBoxes, []);
        this.assert.strictEqual(setup.scene.stopOnDeathOrDisabledSent, true);
    }

    assertOwnBoxClosed(setup)
    {
        this.assert.deepStrictEqual(
            setup.closedBoxes,
            [{selector: PlayerReviveDisplay.GAME_OVER_SELECTOR, className: 'hidden'}]
        );
        this.assert.strictEqual(setup.scene.stopOnDeathOrDisabledSent, true);
    }

    assertAnimationPlayed(setup, x, y)
    {
        this.assert.strictEqual(setup.createdSprites.length, 1);
        let animationSprite = [...setup.createdSprites].shift();
        this.assert.strictEqual(animationSprite.x, x);
        this.assert.strictEqual(animationSprite.y, y);
        this.assert.strictEqual(animationSprite.key, PlayerReviveDisplay.ANIMATION_KEY);
        this.assert.strictEqual(animationSprite.depth, PlayerReviveDisplay.ANIMATION_DEPTH);
        this.assert.deepStrictEqual(animationSprite.playedKeys, [PlayerReviveDisplay.ANIMATION_KEY]);
    }

    async testOwnReviveClosesTheGameOverBox()
    {
        await this.test('the revived player closes its game over box, keeps the scene death stop flag (ISSUE #654), is shown and plays the animation', async () => {
            let setup = this.createSetup();
            this.assert.strictEqual(this.show(setup, {t: this.ownPlayerId, x: 100, y: 200}), true);
            this.assertOwnBoxClosed(setup);
            this.assert.strictEqual(setup.players[this.ownPlayerId].visible, true);
            this.assert.strictEqual(setup.players[this.ownPlayerId].nameSprite.visible, true);
            this.assert.strictEqual(setup.players[this.otherPlayerId].visible, false);
            this.assertAnimationPlayed(setup, 100 - this.leftOff, 200 - this.topOff);
            let animationSprite = [...setup.createdSprites].shift();
            let completeListener = [...setup.completeCallbacks].shift();
            this.assert.strictEqual(animationSprite.destroyed, false);
            this.assert.strictEqual(completeListener.eventKey, 'animationcomplete');
            completeListener.callback();
            this.assert.strictEqual(animationSprite.destroyed, true);
        });
    }

    async testOtherPlayerReviveKeepsTheGameOverBoxOpen()
    {
        await this.test('another player revive keeps this client box open and shows that player', async () => {
            let setup = this.createSetup();
            this.assert.strictEqual(this.show(setup, {t: this.otherPlayerId, x: 300, y: 400}), true);
            this.assertBoxKeptOpen(setup);
            this.assert.strictEqual(setup.players[this.otherPlayerId].visible, true);
            this.assert.strictEqual(setup.players[this.otherPlayerId].nameSprite.visible, true);
            this.assert.strictEqual(setup.players[this.ownPlayerId].visible, false);
            this.assertAnimationPlayed(setup, 300 - this.leftOff, 400 - this.topOff);
        });
    }

    async testMessageWithoutPositionUsesTheSprite()
    {
        await this.test('a revive message without position plays the animation on the player sprite', async () => {
            let setup = this.createSetup();
            this.assert.strictEqual(this.show(setup, {t: this.ownPlayerId}), true);
            this.assertAnimationPlayed(setup, 10, 20);
        });
    }

    async testUnknownPlayerShowsNothing()
    {
        await this.test('a revive of a player without sprite shows nothing and keeps the box open', async () => {
            let setup = this.createSetup();
            this.assert.strictEqual(this.show(setup, {t: 'unknown-session'}), false);
            this.assertBoxKeptOpen(setup);
            this.assert.deepStrictEqual(setup.createdSprites, []);
        });
    }

    async testOwnReviveWithoutSpriteStillClosesTheBox()
    {
        await this.test('the own revive closes the box even when its sprite is not available', async () => {
            let setup = this.createSetup();
            delete setup.players[this.ownPlayerId];
            this.assert.strictEqual(this.show(setup, {t: this.ownPlayerId}), false);
            this.assertOwnBoxClosed(setup);
            this.assert.deepStrictEqual(setup.createdSprites, []);
        });
    }

    async testMissingAnimationStillShowsThePlayer()
    {
        await this.test('a missing revive animation still shows the player and closes its box', async () => {
            let setup = this.createSetup(false);
            this.assert.strictEqual(this.show(setup, {t: this.ownPlayerId, x: 1, y: 2}), false);
            this.assertOwnBoxClosed(setup);
            this.assert.strictEqual(setup.players[this.ownPlayerId].visible, true);
            this.assert.deepStrictEqual(setup.createdSprites, []);
        });
    }

    async testThePlayerPlaysItsOwnReviveAfterItsDeath()
    {
        await this.test('a dead player plays its own revive, with or without the revive sprite, and stands at its end', async () => {
            for(let hasAnimation of [true, false]){
                let setup = this.createSetup(hasAnimation, {journeyman_default_revive: {}});
                let revivedSprite = setup.players[this.otherPlayerId];
                revivedSprite.characterAnimations.playDeath(['default_death'], () => true);
                this.show(setup, {t: this.otherPlayerId, x: 5, y: 6});
                revivedSprite.anims.complete();
                this.assert.deepStrictEqual(
                    [revivedSprite.playedAnimations, setup.players[this.ownPlayerId].playedAnimations],
                    [['still_down', 'journeyman_default_revive', 'still_down'], []]
                );
                this.assert.strictEqual(setup.createdSprites.length, hasAnimation ? 1 : 0);
            }
        });
    }

    async testThePlayerWithoutOwnReviveStandsAgain()
    {
        await this.test('a dead player without its own revive goes back to its still image and walks again', async () => {
            let setup = this.createSetup(true, {journeyman_default_death: {}});
            let revivedSprite = setup.players[this.ownPlayerId];
            revivedSprite.characterAnimations.playDeath(['default_death'], () => true);
            this.show(setup, {t: this.ownPlayerId});
            revivedSprite.characterAnimations.walk('journeyman_up', 'up');
            this.assert.deepStrictEqual(
                revivedSprite.playedAnimations,
                ['journeyman_default_death', 'still_down', 'journeyman_up']
            );
        });
    }

    async testSpriteWithoutNameIsShown()
    {
        await this.test('a player sprite without a name sprite is shown', async () => {
            let setup = this.createSetup();
            delete setup.players[this.otherPlayerId].nameSprite;
            this.assert.strictEqual(this.show(setup, {t: this.otherPlayerId, x: 5, y: 6}), true);
            this.assert.strictEqual(setup.players[this.otherPlayerId].visible, true);
        });
    }

    async testMissingCurrentPlayerDoesNothing()
    {
        await this.test('a revive received before the current player exists does nothing', async () => {
            let setup = this.createSetup();
            setup.currentPlayer = false;
            this.assert.strictEqual(this.show(setup, {t: this.ownPlayerId}), false);
            this.assertBoxKeptOpen(setup);
            this.assert.deepStrictEqual(setup.createdSprites, []);
        });
    }

    async testDisabledOrDeadTargetIsNotKilled()
    {
        await this.test('a disabled (in an ad) or dead target at zero life is not killed nor sent the game over', async () => {
            let battle = new Battle({events: {}});
            for(let inState of [GameConst.STATUS.DISABLED, GameConst.STATUS.DEATH]){
                let deactivatedStates = [];
                let sentMessages = [];
                let targetSchema = {
                    player_id: 1,
                    state: {inState},
                    stats: {hp: 0},
                    isDeath: () => GameConst.STATUS.DEATH === inState,
                    isDisabled: () => GameConst.STATUS.DISABLED === inState
                };
                let room = {deactivatePlayer: (playerSchema, newState) => deactivatedStates.push(newState)};
                let targetClient = {send: (type, message) => sentMessages.push(message)};
                this.assert.strictEqual(
                    await battle.clientDeathUpdate(targetSchema, room, targetClient, 'hp', 'attacker'),
                    false
                );
                this.assert.deepStrictEqual(deactivatedStates, []);
                this.assert.deepStrictEqual(sentMessages, []);
                this.assert.strictEqual(targetSchema.state.inState, inState);
            }
        });
    }

}

module.exports.TestPlayerReviveDisplay = TestPlayerReviveDisplay;
