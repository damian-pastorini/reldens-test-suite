/**
 *
 * Reldens - Test Rewards Experience Rounding
 *
 * Tests the experience shares of a team are whole numbers, in equal parts and by the members levels: rounded up by
 * default, down or to the nearest one by the "splitExperienceRounding" option, and a share that is already a whole
 * number is never changed.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { RewardsSubscriber } = projectRequire('./lib/rewards/server/subscribers/rewards-subscriber');
const { Reward } = projectRequire('./lib/rewards/server/reward');
const { RewardsConst } = projectRequire('./lib/rewards/constants');

class TestRewardsExperienceRounding extends BaseTest
{

    async fetchShares(rewardsGeneralConfig, experience, membersLevels)
    {
        let shares = [];
        let targets = {};
        for(let i of membersLevels.keys()){
            let classPath = {currentLevel: membersLevels[i], addExperience: async (share) => shares.push(share)};
            targets[i] = {skillsServer: {classPath}};
        }
        let subscriber = new RewardsSubscriber({
            featuresManager: {config: {getWithoutLogs: () => rewardsGeneralConfig}}
        });
        await subscriber.applyExperienceReward(new Reward({id: 3, experience}), targets);
        return shares;
    }

    async testTheEqualSharesAreRoundedUpByDefault()
    {
        await this.test('the equal shares are rounded up by default and with the up option', async () => {
            let team = [1, 1, 1];
            let roundedUp = {splitExperienceRounding: RewardsConst.SPLIT_EXPERIENCE_ROUNDING.UP};
            this.assert.deepStrictEqual(await this.fetchShares({}, 1, team), [1, 1, 1]);
            this.assert.deepStrictEqual(await this.fetchShares({}, 10, team), [4, 4, 4]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedUp, 10, team), [4, 4, 4]);
            this.assert.deepStrictEqual(await this.fetchShares({}, 9, team), [3, 3, 3]);
            this.assert.deepStrictEqual(await this.fetchShares({}, 15, [1]), [15]);
        });
    }

    async testTheEqualSharesAreRoundedDownOrToTheNearestByTheOption()
    {
        await this.test('the equal shares are rounded down or to the nearest by the option', async () => {
            let team = [1, 1, 1];
            let roundedDown = {splitExperienceRounding: RewardsConst.SPLIT_EXPERIENCE_ROUNDING.DOWN};
            let roundedToNearest = {splitExperienceRounding: RewardsConst.SPLIT_EXPERIENCE_ROUNDING.NEAREST};
            this.assert.deepStrictEqual(await this.fetchShares(roundedDown, 1, team), [0, 0, 0]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedDown, 11, team), [3, 3, 3]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedToNearest, 10, team), [3, 3, 3]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedToNearest, 11, team), [4, 4, 4]);
        });
    }

    async testTheLevelsSharesAreRoundedByTheOption()
    {
        await this.test('the levels shares are rounded up, down or to the nearest by the option', async () => {
            let team = [1, 5];
            let splitExperience = RewardsConst.SPLIT_EXPERIENCE.PROPORTIONAL_BY_LEVEL;
            let roundedDown = {splitExperience, splitExperienceRounding: RewardsConst.SPLIT_EXPERIENCE_ROUNDING.DOWN};
            let roundedToNearest = {
                splitExperience,
                splitExperienceRounding: RewardsConst.SPLIT_EXPERIENCE_ROUNDING.NEAREST
            };
            this.assert.deepStrictEqual(await this.fetchShares({splitExperience}, 10, team), [2, 9]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedDown, 10, team), [1, 8]);
            this.assert.deepStrictEqual(await this.fetchShares(roundedToNearest, 10, team), [2, 8]);
        });
    }

    async testAWholeLevelsShareIsNeverRaised()
    {
        await this.test('a levels share that is already a whole number is never raised to the next one', async () => {
            let byLevel = {splitExperience: RewardsConst.SPLIT_EXPERIENCE.PROPORTIONAL_BY_LEVEL};
            for(let share = 1; share <= 100; share++){
                this.assert.deepStrictEqual(
                    await this.fetchShares(byLevel, share * 7, [1, 2, 4]),
                    [share, share * 2, share * 4]
                );
            }
        });
    }

}

module.exports.TestRewardsExperienceRounding = TestRewardsExperienceRounding;
