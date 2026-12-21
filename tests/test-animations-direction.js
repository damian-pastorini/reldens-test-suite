/**
 *
 * Reldens - Test Animations Direction
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { AnimationsDirection } = projectRequire('./lib/game/client/engine/animations-direction');
const { GameConst } = projectRequire('./lib/game/constants');

class TestAnimationsDirection extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.animationsDirection = new AnimationsDirection();
        this.dirValues = GameConst.CHARACTER_ANIMATIONS.DIR;
        this.origin = {x: 100, y: 100};
        this.targets = {
            right: {x: 180, y: 130},
            left: {x: 20, y: 70},
            down: {x: 130, y: 180},
            up: {x: 70, y: 20},
            diagonal: {x: 150, y: 50},
            same: {x: 100, y: 100}
        };
    }

    fetchDirections(currentDirection, ...animationDirValues)
    {
        let directions = {};
        for(let targetKey of Object.keys(this.targets)){
            directions[targetKey] = this.animationsDirection.fetchDirection(
                this.origin,
                this.targets[targetKey],
                currentDirection,
                ...animationDirValues
            );
        }
        return directions;
    }

    async testFourDirectionsUseTheLongestDistance()
    {
        await this.test('an animation of four directions uses the longest distance, the same distances are horizontal', async () => {
            let expected = {
                right: GameConst.RIGHT,
                left: GameConst.LEFT,
                down: GameConst.DOWN,
                up: GameConst.UP,
                diagonal: GameConst.RIGHT,
                same: GameConst.UP
            };
            this.assert.deepStrictEqual(
                [this.fetchDirections(GameConst.UP, this.dirValues.ALL), this.fetchDirections(GameConst.UP)],
                [expected, expected]
            );
        });
    }

    async testVerticalAndHorizontalAnimationsUseOnlyTheirDirections()
    {
        await this.test('an animation with only vertical or horizontal directions never gets one of the other ones', async () => {
            this.assert.deepStrictEqual(
                this.fetchDirections(GameConst.UP, this.dirValues.VERTICAL),
                {
                    right: GameConst.DOWN,
                    left: GameConst.UP,
                    down: GameConst.DOWN,
                    up: GameConst.UP,
                    diagonal: GameConst.UP,
                    same: GameConst.UP
                }
            );
            this.assert.deepStrictEqual(
                this.fetchDirections(GameConst.LEFT, this.dirValues.HORIZONTAL),
                {
                    right: GameConst.RIGHT,
                    left: GameConst.LEFT,
                    down: GameConst.RIGHT,
                    up: GameConst.LEFT,
                    diagonal: GameConst.RIGHT,
                    same: GameConst.LEFT
                }
            );
        });
    }

    async testTheOwnTargetUsesTheCurrentDirectionOnlyWhenTheAnimationHasIt()
    {
        await this.test('a character that is its own target uses its current direction if the animation has it', async () => {
            let ownTarget = (animationDir, direction) => this.animationsDirection.fetchDirection(
                this.origin,
                this.origin,
                direction,
                animationDir
            );
            this.assert.deepStrictEqual(
                [
                    ownTarget(this.dirValues.VERTICAL, GameConst.LEFT),
                    ownTarget(this.dirValues.HORIZONTAL, GameConst.UP),
                    ownTarget(this.dirValues.ALL, GameConst.LEFT),
                    ownTarget(this.dirValues.ALL, null)
                ],
                [GameConst.DOWN, GameConst.RIGHT, GameConst.LEFT, GameConst.RIGHT]
            );
        });
    }

    async testTheKeyGetsTheDirectionOnlyForDirectionalAnimations()
    {
        await this.test('only the key of a directional animation gets the direction, also without a directions list', async () => {
            let directionalAnimations = {fireball_atk: this.dirValues.ALL, heal_cast: this.dirValues.HORIZONTAL};
            let fetchKey = (animations, animationKey) => this.animationsDirection.fetchAnimationKey(
                animations,
                animationKey,
                this.origin,
                this.targets.down,
                GameConst.DOWN
            );
            this.assert.deepStrictEqual(
                [
                    fetchKey(directionalAnimations, 'fireball_atk'),
                    fetchKey(directionalAnimations, 'heal_cast'),
                    fetchKey(directionalAnimations, 'default_hit'),
                    fetchKey(undefined, 'fireball_atk')
                ],
                ['fireball_atk_down', 'heal_cast_right', 'default_hit', 'fireball_atk']
            );
        });
    }

}

module.exports.TestAnimationsDirection = TestAnimationsDirection;
