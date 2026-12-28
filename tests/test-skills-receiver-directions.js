/**
 *
 * Reldens - Test Skills Receiver Directions
 *
 * Tests the direction of the attacks, casts, bullets and hits between the players and the objects: a player sprite is
 * drawn at its position minus the players size offsets (the default configuration has a 20 px top offset) while an
 * object sprite is drawn at its own position moved by its positionFix, so every direction compares the positions of both
 * characters. The player stands at 100,100, an enemy right above it at 106,74 and an enemy beside it at 78,107.
 *
 */

const { BaseTest } = require('./base-test');
const { SkillsReceiverBuilder } = require('./fixtures/skills-receiver-builder');

class TestSkillsReceiverDirections extends BaseTest
{

    static OFFSETS = [{leftOff: 0, topOff: 20}, {leftOff: 12, topOff: 29}];
    static ENEMY_ABOVE = {x: 106, y: 74};
    static ENEMY_BESIDE = {x: 78, y: 107};
    static OWN_ATTACKS = {journeyman_fireball_atk: {}, enemy_forest_1_fireball_atk: {}};

    /**
     * @param {Object} options
     * @param {{leftOff: number, topOff: number}} offsets
     * @param {{x: number, y: number}} enemyPosition
     * @returns {Object}
     */
    createSetup(options, offsets, enemyPosition, enemyPositionFixY = 0)
    {
        let setup = SkillsReceiverBuilder.create(options);
        Object.assign(setup.scene.player, offsets);
        Object.assign(setup.player, {x: 100 - offsets.leftOff, y: 100 - offsets.topOff});
        Object.assign(setup.otherPlayer, {x: 124 - offsets.leftOff, y: 96 - offsets.topOff});
        Object.assign(setup.scene.objectsAnimations[SkillsReceiverBuilder.ENEMY], enemyPosition);
        Object.assign(setup.enemy, {x: enemyPosition.x, y: enemyPosition.y + enemyPositionFixY});
        return setup;
    }

    /**
     * @param {Object} setup
     * @returns {Array<string>}
     */
    readTextures(setup)
    {
        return setup.sprites.map(sprite => sprite.textureKey);
    }

    /**
     * @param {string} skillKey
     * @param {Array<string>} states
     * @param {Object<string, Object>} [characterAnimations]
     * @returns {Object}
     */
    createDirectionalOptions(skillKey, states, characterAnimations = {})
    {
        let skillsAnimations = {};
        let directionalAnimations = {};
        for(let state of states){
            for(let direction of ['up', 'right', 'left']){
                skillsAnimations[skillKey+'_'+state+'_'+direction] = {};
            }
            directionalAnimations[skillKey+'_'+state] = 1;
        }
        return {
            skillsAnimations,
            skillsRows: Object.keys(directionalAnimations),
            directionalAnimations,
            characterAnimations
        };
    }

    async testAPlayerAttackOnAnEnemyAboveGoesUp()
    {
        await this.test('a player attacking an enemy right above it looks up and plays its attack and hit up', async () => {
            let options = this.createDirectionalOptions('fireball', ['atk', 'hit'], TestSkillsReceiverDirections.OWN_ATTACKS);
            let played = TestSkillsReceiverDirections.OFFSETS.map((offsets) => {
                let setup = this.createSetup(options, offsets, TestSkillsReceiverDirections.ENEMY_ABOVE);
                setup.receiver.processMessage({
                    act: 'fireball_atk',
                    owner: SkillsReceiverBuilder.PLAYER,
                    target: SkillsReceiverBuilder.ENEMY
                });
                return [setup.player.characterAnimations.direction, this.readTextures(setup)];
            });
            let expected = ['up', ['fireball_atk_up', 'fireball_hit_up']];
            this.assert.deepStrictEqual(played, [expected, expected]);
        });
    }

    async testAnEnemyAttackOnAPlayerBesideItGoesToItsSide()
    {
        await this.test('an enemy attacking a player beside it looks to the player side and plays its attack and hit there', async () => {
            let options = this.createDirectionalOptions('fireball', ['atk', 'hit'], TestSkillsReceiverDirections.OWN_ATTACKS);
            let played = TestSkillsReceiverDirections.OFFSETS.map((offsets) => {
                let setup = this.createSetup(options, offsets, TestSkillsReceiverDirections.ENEMY_BESIDE);
                setup.receiver.processMessage({
                    act: 'fireball_atk',
                    owner: SkillsReceiverBuilder.ENEMY,
                    target: SkillsReceiverBuilder.PLAYER
                });
                return [setup.enemy.characterAnimations.direction, this.readTextures(setup)];
            });
            let expected = ['right', ['fireball_atk_right', 'fireball_hit_right']];
            this.assert.deepStrictEqual(played, [expected, expected]);
        });
    }

    async testTheCastAndTheCastEndLookAtTheTarget()
    {
        await this.test('the cast and the cast end of a player on an enemy above and of an enemy on a player beside look at the target', async () => {
            let options = this.createDirectionalOptions('fireball', ['cast'], {
                journeyman_fireball_cast: {repeat: -1},
                enemy_forest_1_fireball_cast: {repeat: -1},
                enemy_forest_1_fireball_bullet: {}
            });
            let cases = [
                [SkillsReceiverBuilder.PLAYER, SkillsReceiverBuilder.ENEMY, TestSkillsReceiverDirections.ENEMY_ABOVE, 'player'],
                [SkillsReceiverBuilder.ENEMY, SkillsReceiverBuilder.PLAYER, TestSkillsReceiverDirections.ENEMY_BESIDE, 'enemy']
            ];
            let played = cases.map(([owner, target, enemyPosition, ownerName]) => {
                let setup = this.createSetup(options, TestSkillsReceiverDirections.OFFSETS[0], enemyPosition);
                setup.receiver.processMessage(SkillsReceiverBuilder.createCastStart('fireball', owner, target));
                let castDirection = setup[ownerName].characterAnimations.direction;
                setup[ownerName].characterAnimations.direction = 'down';
                setup.receiver.processMessage(SkillsReceiverBuilder.createCastEnd('fireball', owner, target));
                return [castDirection, this.readTextures(setup), setup[ownerName].characterAnimations.direction];
            });
            this.assert.deepStrictEqual(played, [['up', ['fireball_cast_up'], 'up'], ['right', ['fireball_cast_right'], 'right']]);
        });
    }

    async testAHitWithoutTargetGoesFromThePlayerToTheHitPoint()
    {
        await this.test('a hit without target plays in the direction from the player to the hit point', async () => {
            let options = this.createDirectionalOptions('ice', ['hit']);
            let played = TestSkillsReceiverDirections.OFFSETS.map((offsets) => {
                let setup = this.createSetup(options, offsets, TestSkillsReceiverDirections.ENEMY_BESIDE);
                setup.receiver.processMessage({act: 'ice_hit', x: 106, y: 74, owner: SkillsReceiverBuilder.PLAYER});
                return SkillsReceiverBuilder.readSprites(setup);
            });
            this.assert.deepStrictEqual(played, [[['ice_hit_up', 106, 74]], [['ice_hit_up', 106, 74]]]);
        });
    }

    async testAnEnemyDrawnByItsPositionFixIsLookedAtOnItsPosition()
    {
        await this.test('a player attacking an enemy beside it drawn 29 px higher by its positionFix looks to its side', async () => {
            let options = this.createDirectionalOptions('fireball', ['atk', 'hit'], TestSkillsReceiverDirections.OWN_ATTACKS);
            let setup = this.createSetup(options, TestSkillsReceiverDirections.OFFSETS[0], {x: 72, y: 90}, -29);
            setup.receiver.processMessage({
                act: 'fireball_atk',
                owner: SkillsReceiverBuilder.PLAYER,
                target: SkillsReceiverBuilder.ENEMY
            });
            this.assert.deepStrictEqual(
                [setup.player.characterAnimations.direction, this.readTextures(setup)],
                ['left', ['fireball_atk_left', 'fireball_hit_left']]
            );
        });
    }

    async testAPlayerAttackOnAPlayerBesideItGoesToItsSide()
    {
        await this.test('a player attacking a player beside it looks to its side and plays its attack and hit there', async () => {
            let options = this.createDirectionalOptions('fireball', ['atk', 'hit'], TestSkillsReceiverDirections.OWN_ATTACKS);
            let played = TestSkillsReceiverDirections.OFFSETS.map((offsets) => {
                let setup = this.createSetup(options, offsets, TestSkillsReceiverDirections.ENEMY_ABOVE);
                setup.receiver.processMessage({
                    act: 'fireball_atk',
                    owner: SkillsReceiverBuilder.PLAYER,
                    target: SkillsReceiverBuilder.OTHER_PLAYER
                });
                return [setup.player.characterAnimations.direction, this.readTextures(setup)];
            });
            let expected = ['right', ['fireball_atk_right', 'fireball_hit_right']];
            this.assert.deepStrictEqual(played, [expected, expected]);
        });
    }

}

module.exports.TestSkillsReceiverDirections = TestSkillsReceiverDirections;
