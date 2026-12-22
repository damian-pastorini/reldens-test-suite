/**
 *
 * Reldens - Test World Timer Steps
 *
 * Tests how the world timer schedules the physics steps, with the timers captured instead of started and a step time of
 * 100 seconds, so the time the test itself takes never changes a result: with the step time correction every step is
 * due one step time after the previous one, a late step is recovered with a shorter wait, more than one step of delay is
 * dropped with a single step run, and a timer cleared inside a step clears the next step too. The steps run on an
 * interval with the correction off or without fixed steps, and on the given clock instance. A world without fixed steps
 * (the gravity rooms) runs one physics step per step time from the timer start, on a real p2 world with a fake clock
 * that moves a bit more than one step time between the calls. The tick callbacks run
 * after the step callbacks, also while the world is paused, when the step, its callbacks and the steps count do not.
 *
 */

const { projectRequire } = require('./project-require');
const { BaseTest } = require('./base-test');
const { ScheduledTimeouts } = require('./fixtures/scheduled-timeouts');
const { WorldTimer } = projectRequire('./lib/world/world-timer');
const { World } = projectRequire('p2');

class TestWorldTimerSteps extends BaseTest
{

    constructor(config)
    {
        super(config);
        this.timeStep = 100;
        this.stepTime = 100000;
    }

    async startTimer(worldProps, timerProps = {})
    {
        let setup = {calls: [], timers: new ScheduledTimeouts()};
        setup.world = Object.assign({
            timeStep: this.timeStep,
            useFixedWorldStep: true,
            stepTimeCorrection: true,
            step: (timeStep) => setup.calls.push(['step', timeStep])
        }, worldProps);
        setup.worldTimer = new WorldTimer(Object.assign({
            callbacks: [() => setup.calls.push(['callback'])],
            tickCallbacks: [() => setup.calls.push(['tick'])]
        }, timerProps));
        await setup.timers.capture(() => setup.worldTimer.startWorldSteps(setup.world));
        return setup;
    }

    async runDueStep(setup)
    {
        let dueStep = setup.timers.scheduledTimeouts.shift();
        await setup.timers.capture(() => dueStep.timeoutCallback());
    }

    async testEveryStepIsDueOneStepTimeAfterThePreviousOne()
    {
        await this.test('with the step time correction every step is due one step time after the previous one', async () => {
            let setup = await this.startTimer({});
            let firstStepTime = setup.worldTimer.nextStepTime;
            let dueTimes = [];
            for(let stepIndex = 0; stepIndex < 3; stepIndex++){
                await this.runDueStep(setup);
                dueTimes.push(Math.round(setup.worldTimer.nextStepTime - firstStepTime));
            }
            this.assert.deepStrictEqual(dueTimes, [this.stepTime, 2 * this.stepTime, 3 * this.stepTime]);
            this.assert.strictEqual(setup.calls.filter((call) => 'step' === call[0]).length, 3);
            this.assert.deepStrictEqual(
                [setup.timers.scheduledTimeouts.length, setup.timers.scheduledIntervals.length],
                [1, 0]
            );
        });
    }

    async testALateStepIsRecoveredWithAShorterWait()
    {
        await this.test('a step late by less than a step time waits less for the next one, that keeps its due time', async () => {
            let setup = await this.startTimer({});
            setup.worldTimer.nextStepTime -= 1.4 * this.stepTime;
            let lateStepTime = setup.worldTimer.nextStepTime;
            await this.runDueStep(setup);
            this.assert.strictEqual(Math.round(setup.worldTimer.nextStepTime - lateStepTime), this.stepTime);
            let nextDelay = setup.timers.scheduledTimeouts[0].delayMs;
            this.assert.ok(0 < nextDelay, 'The next step waits: '+nextDelay);
            this.assert.ok(0.6 * this.stepTime >= nextDelay, 'The wait recovers the delay: '+nextDelay);
        });
    }

    async testMoreThanOneStepOfDelayIsDropped()
    {
        await this.test('more than one step of delay runs a single step and the next one waits a whole step time', async () => {
            let setup = await this.startTimer({});
            setup.worldTimer.nextStepTime -= 4.5 * this.stepTime;
            await this.runDueStep(setup);
            this.assert.deepStrictEqual(setup.calls, [['step', this.timeStep], ['callback'], ['tick']]);
            this.assert.strictEqual(Math.round(setup.timers.scheduledTimeouts[0].delayMs), this.stepTime);
        });
    }

    async testATimerClearedInsideAStepClearsTheNextStep()
    {
        await this.test('a timer cleared by a step callback clears the next step already scheduled', async () => {
            let setup = await this.startTimer({});
            let firstStepTimer = setup.worldTimer.worldTimer;
            setup.worldTimer.callbacks = [() => clearInterval(setup.worldTimer.worldTimer)];
            await this.runDueStep(setup);
            this.assert.notStrictEqual(setup.worldTimer.worldTimer, firstStepTimer);
            this.assert.strictEqual(setup.timers.clearedIntervals.length, 1);
            this.assert.strictEqual(setup.timers.clearedIntervals[0], setup.worldTimer.worldTimer);
        });
    }

    async testTheStepsRunOnAnIntervalWithoutTheCorrection()
    {
        await this.test('the steps run on an interval with the correction off or without fixed steps', async () => {
            for(let worldProps of [{stepTimeCorrection: false}, {useFixedWorldStep: false, maxSubSteps: 2}]){
                let setup = await this.startTimer(worldProps);
                this.assert.deepStrictEqual(
                    [
                        setup.timers.scheduledTimeouts.length,
                        setup.timers.scheduledIntervals.map((interval) => interval.delayMs),
                        setup.worldTimer.worldTimer.intervalId
                    ],
                    [0, [this.stepTime], 1]
                );
                setup.timers.scheduledIntervals[0].intervalCallback();
                this.assert.deepStrictEqual(setup.calls, [['step', this.timeStep], ['callback'], ['tick']]);
            }
        });
    }

    async testTheClockInstanceRunsTheSteps()
    {
        await this.test('a given clock instance runs the steps, with no timer of its own', async () => {
            let clockIntervals = [];
            let setup = await this.startTimer({}, {
                clockInstance: {
                    setInterval: (intervalCallback, delayMs) => clockIntervals.push({intervalCallback, delayMs})
                }
            });
            this.assert.deepStrictEqual(
                [setup.timers.scheduledTimeouts.length, setup.timers.scheduledIntervals.length],
                [0, 0]
            );
            this.assert.deepStrictEqual(clockIntervals.map((interval) => interval.delayMs), [this.stepTime]);
            clockIntervals[0].intervalCallback();
            this.assert.deepStrictEqual(setup.calls, [['step', this.timeStep], ['callback'], ['tick']]);
        });
    }

    async testTheTickCallbacksRunWhileTheWorldIsPaused()
    {
        await this.test('a paused world runs the tick callbacks only and keeps its steps count and time', async () => {
            let setup = await this.startTimer({});
            let startedTime = setup.worldTimer.currentTime;
            setup.worldTimer.paused = true;
            await this.runDueStep(setup);
            this.assert.deepStrictEqual(setup.calls, [['tick']]);
            this.assert.deepStrictEqual([setup.worldTimer.stepsCount, setup.worldTimer.currentTime], [0, startedTime]);
            setup.worldTimer.paused = false;
            await this.runDueStep(setup);
            this.assert.deepStrictEqual(setup.calls, [['tick'], ['step', this.timeStep], ['callback'], ['tick']]);
            this.assert.deepStrictEqual(
                [setup.worldTimer.stepsCount, setup.worldTimer.currentTime],
                [1, startedTime + this.stepTime]
            );
        });
    }

    async testASubStepsWorldRunsOneStepPerStepTime()
    {
        await this.test('a world without fixed steps (gravity rooms) runs one physics step per step time from the timer start', async () => {
            let world = Object.assign(
                new World({gravity: [0, 0]}),
                {timeStep: 0.012, useFixedWorldStep: false, maxSubSteps: 2}
            );
            let physicsSteps = 0;
            world.on('postStep', () => physicsSteps++);
            let systemNow = Date.now;
            let clockMs = systemNow();
            Date.now = () => clockMs;
            try {
                let worldTimer = new WorldTimer({});
                for(let callIndex = 0; callIndex < 10; callIndex++){
                    clockMs += 13;
                    worldTimer.stepWorld(world);
                }
            } finally {
                Date.now = systemNow;
            }
            this.assert.strictEqual(physicsSteps, 10);
        });
    }

    async testAMissingWorldSchedulesNothing()
    {
        await this.test('a missing world schedules no steps', async () => {
            let worldTimer = new WorldTimer({});
            let timers = new ScheduledTimeouts();
            await timers.capture(() => worldTimer.startWorldSteps(false));
            this.assert.deepStrictEqual(
                [timers.scheduledTimeouts.length, timers.scheduledIntervals.length, worldTimer.tickCallbacks],
                [0, 0, []]
            );
        });
    }

}

module.exports.TestWorldTimerSteps = TestWorldTimerSteps;
