/**
 *
 * Reldens - Test Steady Time
 *
 * Tests the even time of the screen frames with crafted received times, mostly a period of 16, a maximum error of an
 * eighth of it and 4 samples: the frames on time keep their received time, the time and the period are the least
 * squares fit of the received times until the samples limit and only a share of the error is applied after it, with the
 * error limited to the maximum share. The skipped frames are counted as real time. Another screen rate is learned again
 * after as many unexpected frames in a row as the learned samples, in both directions (60 to 144 and 144 to 60 Hz), a
 * rate that is a whole number of periods keeps the received times, and a wrong first period is replaced on the next
 * frame. A restart forgets everything, the time never goes back, and the steps between uneven frames are even.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { SteadyTime } = projectRequire('./lib/game/client/engine/steady-time');
const { sc } = projectRequire('@reldens/utils');

class TestSteadyTime extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.startTime = 1000;
        this.period = 16;
        this.framesOnTime = [1016, 1032, 1048, 1064];
    }

    createSteadyTime(samplesLimit = 4, maximumErrorShare = 0.125)
    {
        let steadyTime = new SteadyTime({maximumErrorShare, samplesLimit});
        steadyTime.restart(this.startTime);
        return steadyTime;
    }

    fetchFrames(steadyTime, receivedTimes)
    {
        return receivedTimes.map((receivedTime) => {
            let time = sc.roundToPrecision(steadyTime.fetchTime(receivedTime));
            return {time, period: sc.roundToPrecision(steadyTime.period)};
        });
    }

    fetchTimes(steadyTime, receivedTimes)
    {
        return this.fetchFrames(steadyTime, receivedTimes).map((frame) => frame.time);
    }

    createRateTimes(startTime, hertz, framesCount)
    {
        return Array.from({length: framesCount}, (value, frameIndex) => startTime + (frameIndex + 1) * 1000 / hertz);
    }

    async testTheFramesOnTimeKeepTheReceivedTime()
    {
        await this.test('the frames on time keep their received time and the first one sets the period', async () => {
            this.assert.deepStrictEqual(
                this.fetchFrames(this.createSteadyTime(), [...this.framesOnTime, 1080, 1096]),
                [...this.framesOnTime, 1080, 1096].map((time) => ({time, period: this.period}))
            );
        });
    }

    async testTheTimeAndThePeriodAreTheFitOfTheReceivedTimes()
    {
        await this.test('the time and the period are the least squares fit of the received times', async () => {
            this.assert.deepStrictEqual(
                this.fetchFrames(this.createSteadyTime(), [1016, 1033, 1048, 1065]),
                [
                    {time: 1016, period: 16},
                    {time: 1033, period: 17},
                    {time: 1048.3333, period: 16},
                    {time: 1064.8, period: 16.2}
                ]
            );
        });
    }

    async testOnlyAShareOfTheLimitedErrorIsApplied()
    {
        await this.test('only a share of the error is applied, limited to the maximum one', async () => {
            let lastFrames = [
                {received: 1081, expected: {time: 1080.7, period: 16.3}},
                {received: 1079, expected: {time: 1079.3, period: 15.7}},
                {received: 1082, expected: {time: 1081.4, period: 16.6}},
                {received: 1086, expected: {time: 1081.4, period: 16.6}},
                {received: 1074, expected: {time: 1078.6, period: 15.4}},
                {received: 1071, expected: {time: 1065.4, period: 16.6}}
            ];
            for(let lastFrame of lastFrames){
                this.assert.deepStrictEqual(
                    this.fetchFrames(this.createSteadyTime(), [...this.framesOnTime, lastFrame.received]).pop(),
                    lastFrame.expected,
                    'Frame received at '+lastFrame.received
                );
            }
        });
    }

    async testTheSkippedFramesAreCountedAsRealTime()
    {
        await this.test('the skipped frames are counted as real time', async () => {
            this.assert.deepStrictEqual(
                this.fetchFrames(this.createSteadyTime(), [...this.framesOnTime, 1112, 1128]).slice(4),
                [{time: 1112, period: 16}, {time: 1128, period: 16}]
            );
            this.assert.deepStrictEqual(
                this.fetchFrames(this.createSteadyTime(), [...this.framesOnTime, 1113]).pop(),
                {time: 1112.7, period: 16.1}
            );
        });
    }

    async testAnotherPeriodIsLearnedAfterTheSamplesInARow()
    {
        await this.test('another period is learned after as many frames in a row as the samples', async () => {
            let fasterFrames = this.fetchFrames(
                this.createSteadyTime(),
                [...this.framesOnTime, 1071, 1078, 1085, 1092, 1099, 1106]
            ).slice(4);
            this.assert.deepStrictEqual(fasterFrames.slice(0, 3).filter((frame) => 7 === frame.period), []);
            this.assert.deepStrictEqual(
                fasterFrames.slice(3),
                [{time: 1092, period: 7}, {time: 1099, period: 7}, {time: 1106, period: 7}]
            );
            let slowerFrames = this.fetchFrames(
                this.createSteadyTime(),
                [1007, 1014, 1021, 1028, 1044, 1060, 1076, 1092, 1108]
            ).slice(4);
            this.assert.deepStrictEqual(slowerFrames.slice(0, 3).filter((frame) => 16 === frame.period), []);
            this.assert.deepStrictEqual(
                slowerFrames.slice(3),
                [{time: 1092, period: 16}, {time: 1108, period: 16}]
            );
        });
    }

    async testAnExpectedFrameKeepsTheLearnedPeriod()
    {
        await this.test('an expected frame between the unexpected ones keeps the learned period', async () => {
            let frames = this.fetchFrames(
                this.createSteadyTime(),
                [...this.framesOnTime, 1071, 1078, 1085, 1101, 1108, 1115, 1122, 1129]
            );
            this.assert.deepStrictEqual(
                frames.map((frame) => 7 === frame.period),
                [...Array(11).fill(false), true]
            );
        });
    }

    async testTheScreenRateChangesAreLearnedAfterTheSamplesLimit()
    {
        await this.test('a change between 60 and 144 Hz is learned after the samples limit, both ways', async () => {
            let samplesLimit = 30;
            for(let rates of [{first: 60, second: 144}, {first: 144, second: 60}]){
                let firstTimes = this.createRateTimes(this.startTime, rates.first, samplesLimit + 10);
                let secondTimes = this.createRateTimes([...firstTimes].pop(), rates.second, samplesLimit);
                let steadyTime = this.createSteadyTime(samplesLimit, 0.12);
                this.fetchFrames(steadyTime, firstTimes);
                let secondPeriod = sc.roundToPrecision(1000 / rates.second);
                this.assert.deepStrictEqual(
                    this.fetchFrames(steadyTime, secondTimes).map((frame) => secondPeriod === frame.period),
                    [...Array(samplesLimit - 1).fill(false), true],
                    'Period learned from '+rates.first+' to '+rates.second+' Hz'
                );
            }
        });
    }

    async testARateOfWholePeriodsKeepsTheReceivedTimes()
    {
        await this.test('a rate of a whole number of periods keeps the period and the received times', async () => {
            this.assert.deepStrictEqual(
                this.fetchFrames(this.createSteadyTime(), [1008, 1016, 1024, 1032, 1048, 1064, 1080, 1096, 1112]),
                [1008, 1016, 1024, 1032, 1048, 1064, 1080, 1096, 1112].map((time) => ({time, period: 8}))
            );
        });
    }

    async testAWrongFirstPeriodIsReplacedOnTheNextFrame()
    {
        await this.test('a wrong first period is replaced by the one of the next frame', async () => {
            for(let firstDelta of [30, 3, 0, -10]){
                let firstTime = this.startTime + firstDelta;
                this.assert.deepStrictEqual(
                    this.fetchFrames(this.createSteadyTime(), [firstTime, firstTime + 16, firstTime + 32]),
                    [
                        {time: Math.max(this.startTime, firstTime), period: firstDelta},
                        {time: firstTime + 16, period: 16},
                        {time: firstTime + 32, period: 16}
                    ],
                    'First frame '+firstDelta+' after the restart'
                );
            }
        });
    }

    async testARestartForgetsTheLearnedPeriod()
    {
        await this.test('a restart forgets the learned period and time, also with an earlier time', async () => {
            for(let restartTime of [5000, 500]){
                let steadyTime = this.createSteadyTime();
                this.fetchFrames(steadyTime, [...this.framesOnTime, 1071]);
                steadyTime.restart(restartTime);
                let restartedTime = new SteadyTime({maximumErrorShare: 0.125, samplesLimit: 4});
                restartedTime.restart(restartTime);
                this.assert.deepStrictEqual(steadyTime, restartedTime);
                this.assert.deepStrictEqual(
                    this.fetchFrames(steadyTime, [restartTime + 7, restartTime + 14]),
                    [{time: restartTime + 7, period: 7}, {time: restartTime + 14, period: 7}]
                );
            }
        });
    }

    async testTheTimeNeverGoesBack()
    {
        await this.test('the time never goes back, also when another period is learned before it', async () => {
            this.assert.deepStrictEqual(
                this.fetchTimes(this.createSteadyTime(), [1016, 1032, 1041, 1042, 1043, 1044]),
                [1016, 1032, 1046.3333, 1046.3333, 1046.3333, 1046.3333]
            );
            this.assert.strictEqual(this.fetchTimes(this.createSteadyTime(), [1016, 1032, 900]).pop(), 1032);
        });
    }

    async testTheStepsBetweenUnevenFramesAreEven()
    {
        await this.test('the steps between uneven frames are even once the samples are averaged', async () => {
            let frameErrors = [0, 0.5, -0.5, 0.75, -0.25, 0.25];
            let samplesLimit = 30;
            let receivedTimes = Array.from({length: 2 * samplesLimit}, (value, frameIndex) => {
                return this.startTime + (frameIndex + 1) * this.period + frameErrors[frameIndex % frameErrors.length];
            });
            let averagedTimes = this.fetchTimes(this.createSteadyTime(samplesLimit), receivedTimes).slice(samplesLimit);
            this.assert.deepStrictEqual(
                averagedTimes.slice(1).map((time, timeIndex) => Math.round(time - averagedTimes[timeIndex])),
                Array(samplesLimit - 1).fill(this.period)
            );
        });
    }

}

module.exports.TestSteadyTime = TestSteadyTime;
