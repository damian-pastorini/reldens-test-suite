/**
 *
 * Reldens - Test Steady Patches Time
 *
 * Tests the even time of the server patches with a patch time of 40 and crafted received times: the patches on time
 * keep their received time, only a share of the error of an early or late one is applied (divided between the last
 * samples, up to the samples limit), the error of a late one is limited to the late share and it counts as two patches
 * only from the early share before the second one on, so a stalled frame does not move the next ones. The patches
 * received in the same frame or not sent count as many as their time, less than half of the patch time counts as none,
 * and more patches than the averaged samples start the time again from the received one. Without a patch time the
 * received time is returned, the time never goes back, and the steps between patches that arrive early and late are
 * even.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { SteadyPatchesTime } = projectRequire('./lib/game/client/engine/steady-patches-time');

class TestSteadyPatchesTime extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.patchTime = 40;
        this.samplesLimit = 4;
    }

    fetchTimes(receivedTimes, patchTime = this.patchTime, samplesLimit = this.samplesLimit)
    {
        let steadyPatchesTime = new SteadyPatchesTime({patchTime, earlyShare: 0.2, lateShare: 0.2, samplesLimit});
        return receivedTimes.map((receivedTime) => steadyPatchesTime.fetchTime(receivedTime));
    }

    assertLastTimes(previousTimes, lastTimes)
    {
        for(let lastTime of lastTimes){
            this.assert.strictEqual(
                this.fetchTimes([...previousTimes, lastTime.received]).pop(),
                lastTime.expected,
                'Time of the patch received at '+lastTime.received+' after '+previousTimes.join(', ')
            );
        }
    }

    async testThePatchesOnTimeKeepTheReceivedTime()
    {
        await this.test('the patches received on time keep their received time', async () => {
            let receivedTimes = [1000, 1040, 1080, 1120, 1160, 1200];
            this.assert.deepStrictEqual(this.fetchTimes(receivedTimes), receivedTimes);
        });
    }

    async testOnlyAShareOfTheErrorIsApplied()
    {
        await this.test('the error of an early or late patch is divided between the averaged samples', async () => {
            this.assertLastTimes([1000], [{received: 1036, expected: 1038}, {received: 1044, expected: 1042}]);
            this.assertLastTimes(
                [1000, 1040, 1080],
                [{received: 1116, expected: 1119}, {received: 1124, expected: 1121}]
            );
            this.assertLastTimes(
                [1000, 1040, 1080, 1120, 1160, 1200],
                [{received: 1236, expected: 1239}, {received: 1244, expected: 1241}]
            );
        });
    }

    async testTheErrorOfALatePatchIsLimited()
    {
        await this.test('the error of a late patch is limited until it counts as two patches', async () => {
            this.assertLastTimes(
                [1000, 1040, 1080],
                [
                    {received: 1128, expected: 1122},
                    {received: 1129, expected: 1122},
                    {received: 1151, expected: 1122},
                    {received: 1152, expected: 1158},
                    {received: 1160, expected: 1160},
                    {received: 1164, expected: 1161}
                ]
            );
        });
    }

    async testAStalledFrameDoesNotMoveTheNextPatches()
    {
        await this.test('the patches after a stalled frame continue from the limited error', async () => {
            this.assert.deepStrictEqual(
                this.fetchTimes([1000, 1040, 1080, 1150, 1160, 1200]),
                [1000, 1040, 1080, 1122, 1161.5, 1201.125]
            );
        });
    }

    async testThePatchesOfTheSameFrameCountByTheirTime()
    {
        await this.test('the patches received together or not sent count by their time', async () => {
            this.assertLastTimes(
                [1000, 1040, 1080],
                [
                    {received: 1080, expected: 1080},
                    {received: 1099, expected: 1082},
                    {received: 1100, expected: 1115},
                    {received: 1200, expected: 1200},
                    {received: 1204, expected: 1201}
                ]
            );
        });
    }

    async testALongGapStartsAgainFromTheReceivedTime()
    {
        await this.test('more patches than the averaged samples start again from the received time', async () => {
            this.assert.deepStrictEqual(this.fetchTimes([1000, 1081, 1125]), [1000, 1081, 1123]);
            this.assertLastTimes([1000, 1040, 1080], [{received: 1244, expected: 1244}]);
            this.assertLastTimes(
                [1000, 1040, 1080, 1120, 1160],
                [{received: 1324, expected: 1321}, {received: 1364, expected: 1364}]
            );
        });
    }

    async testWithoutPatchTimeTheReceivedTimeIsReturned()
    {
        await this.test('without a patch time every received time is returned as it is', async () => {
            let receivedTimes = [1000, 1003, 1003, 1090, 1091];
            this.assert.deepStrictEqual(this.fetchTimes(receivedTimes, 0), receivedTimes);
        });
    }

    async testTheTimeNeverGoesBack()
    {
        await this.test('the time never goes back with received times before it', async () => {
            this.assert.deepStrictEqual(
                this.fetchTimes([1000, 1036, 1037, 900, 1076]),
                [1000, 1038, 1038, 1038, 1077.5]
            );
        });
    }

    async testTheStepsBetweenUnevenPatchesAreEven()
    {
        await this.test('the steps between patches received early and late are even', async () => {
            let arrivalErrors = [0, 6, -5, 3, -6, 2];
            let samplesLimit = 30;
            let receivedTimes = Array.from({length: 2 * samplesLimit}, (value, patchIndex) => {
                return 1000 + patchIndex * this.patchTime + arrivalErrors[patchIndex % arrivalErrors.length];
            });
            let averagedTimes = this.fetchTimes(receivedTimes, this.patchTime, samplesLimit).slice(samplesLimit);
            this.assert.deepStrictEqual(
                averagedTimes.slice(1).map((time, timeIndex) => Math.round(time - averagedTimes[timeIndex])),
                Array(samplesLimit - 1).fill(this.patchTime)
            );
        });
    }

}

module.exports.TestSteadyPatchesTime = TestSteadyPatchesTime;
