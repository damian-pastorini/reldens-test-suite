/**
 *
 * Reldens - Interpolated Frame Expectation
 *
 * Calculates the position and the entry state every frame recorded by InterpolationFramesRecorder must end with, using
 * the real Phaser Linear function. With the configured interpolation time (the players and the objects) every frame
 * moves the sprite by the frame time share of the time left to reach the received position, stopped entries included,
 * and keeps the entry; once that time passes, or farther than the interpolation maximum distance, the sprite is placed
 * on the position and the entry ends. An object already on its position ends its entry without moving, unless it has to
 * play its stop or walk animation there. Without that time (and always for the bullets) a moving entry moves the sprite
 * by the configured interpolation speed from its last position and keeps the entry (with the speed 1 it arrives and
 * ends), a stopped entry places the sprite on the state position and ends the entry, and an entry whose target is
 * already the sprite position ends (an object or a bullet without moving it, a player still runs its last interpolation
 * step or placement, so its stopped state stops the animation, ISSUE #465). The target of a player is its state minus
 * the size offsets (ISSUE #462), and a sprite without entry is never moved by the update. The players positions are
 * rounded to 2 decimals, the objects ones to 2 decimals with the interpolation time and to integers without it, like
 * the bullets.
 *
 */

const { projectRequire } = require('../../project-require');
const Linear = projectRequire('./node_modules/phaser/src/math/Linear');
const { sc } = projectRequire('@reldens/utils');

class InterpolatedFrameExpectation
{

    static PLAYER_KIND = 'player';
    static OBJECT_KIND = 'object';
    static BULLET_KIND = 'bullet';
    static PLAYER_PRECISION = 2;
    static OBJECT_PRECISION = 0;
    static TIMED_PRECISION = 2;

    static expectFrame(frame, recording)
    {
        if(!frame.entry){
            return {step: 'none', after: frame.before, isEntryKept: false};
        }
        let isPlayer = InterpolatedFrameExpectation.PLAYER_KIND === frame.kind;
        let target = {
            x: frame.entry.x - (isPlayer ? recording.leftOff : 0),
            y: frame.entry.y - (isPlayer ? recording.topOff : 0)
        };
        let isOnTarget = Math.round(frame.before.x) === Math.round(target.x)
            && Math.round(frame.before.y) === Math.round(target.y);
        return recording.interpolationTime && InterpolatedFrameExpectation.BULLET_KIND !== frame.kind
            ? InterpolatedFrameExpectation.expectTimedFrame(frame, target, isOnTarget, recording)
            : InterpolatedFrameExpectation.expectSpeedFrame(frame, target, isOnTarget, recording.interpolationSpeed);
    }

    static expectTimedFrame(frame, target, isOnTarget, recording)
    {
        if(
            InterpolatedFrameExpectation.OBJECT_KIND === frame.kind
            && isOnTarget
            && (!frame.previousTarget || frame.previousTarget.mov === frame.entry.mov)
        ){
            return {step: 'current', after: frame.before, isEntryKept: false};
        }
        let isSameTarget = frame.previousTarget.x === target.x && frame.previousTarget.y === target.y;
        let endTime = isSameTarget
            ? frame.previousTarget.endTime
            : frame.lastPositionsTime + recording.interpolationTime;
        let pendingTime = endTime - frame.frameTime + frame.frameDelta;
        let precision = InterpolatedFrameExpectation.TIMED_PRECISION;
        let placedPosition = InterpolatedFrameExpectation.placedPosition(target, precision);
        if(
            pendingTime <= frame.frameDelta
            || recording.interpolationMaxDistance < Math.hypot(target.x - frame.before.x, target.y - frame.before.y)
        ){
            return {step: 'placed', after: placedPosition, isEntryKept: false};
        }
        return {
            step: 'moving',
            after: InterpolatedFrameExpectation.interpolatedPosition(
                frame.before,
                target,
                frame.frameDelta / pendingTime,
                precision
            ),
            isEntryKept: true,
            isPartial: placedPosition.x !== frame.after.x || placedPosition.y !== frame.after.y
        };
    }

    static expectSpeedFrame(frame, target, isOnTarget, interpolationSpeed)
    {
        let isPlayer = InterpolatedFrameExpectation.PLAYER_KIND === frame.kind;
        let precision = isPlayer
            ? InterpolatedFrameExpectation.PLAYER_PRECISION
            : InterpolatedFrameExpectation.OBJECT_PRECISION;
        let placedPosition = InterpolatedFrameExpectation.placedPosition(target, precision);
        let interpolated = InterpolatedFrameExpectation.interpolatedPosition(
            frame.before,
            target,
            interpolationSpeed,
            precision
        );
        if(isOnTarget){
            return {
                step: 'current',
                after: isPlayer ? (frame.entry.mov ? interpolated : placedPosition) : frame.before,
                isEntryKept: false
            };
        }
        if(!frame.entry.mov){
            return {step: 'placed', after: placedPosition, isEntryKept: false};
        }
        return {
            step: 'moving',
            after: interpolated,
            isEntryKept: 1 !== interpolationSpeed,
            isPartial: placedPosition.x !== frame.after.x || placedPosition.y !== frame.after.y
        };
    }

    static interpolatedPosition(currentPosition, targetPosition, share, precision)
    {
        return {
            x: sc.roundToPrecision(Linear(currentPosition.x, targetPosition.x, share), precision),
            y: sc.roundToPrecision(Linear(currentPosition.y, targetPosition.y, share), precision)
        };
    }

    static placedPosition(targetPosition, precision)
    {
        return {
            x: sc.roundToPrecision(targetPosition.x, precision),
            y: sc.roundToPrecision(targetPosition.y, precision)
        };
    }

}

module.exports.InterpolatedFrameExpectation = InterpolatedFrameExpectation;
