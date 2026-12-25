package com.ag.siges;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SpeedMotionDetectorTest {

    private static final float NONE = Float.NaN;
    private final SpeedMotionDetector detector = new SpeedMotionDetector();

    @Test
    public void usesReportedSpeed() {
        assertFalse(detector.update(0, 1.4f, NONE, 0, 0));
        assertTrue(detector.update(30_000, 12f, 360f, 30_000, 20f));
    }

    @Test
    public void derivesSpeedFromDistanceWhenNotReported() {
        assertFalse(detector.update(0, NONE, NONE, 0, 0));
        assertTrue(detector.update(30_000, NONE, 300f, 30_000, 40f));
    }

    @Test
    public void positionJumpWithinAccuracyIsNotMovement() {
        assertFalse(detector.update(30_000, NONE, 400f, 30_000, 500f));
    }

    @Test
    public void ignoresGapsTooShortOrTooLong() {
        assertFalse(detector.update(1_000, NONE, 100f, 1_000, 0));
        assertFalse(detector.update(900_000, NONE, 9_000f, 600_000, 0));
    }

    @Test
    public void trafficLightKeepsMovingAndLongStopEndsIt() {
        assertTrue(detector.update(0, 10f, NONE, 0, 0));
        assertTrue(detector.update(90_000, 0f, 0f, 30_000, 0));
        assertFalse(detector.update(120_000, 0f, 0f, 30_000, 0));
    }

    @Test
    public void resetForgetsMovement() {
        assertTrue(detector.update(0, 10f, NONE, 0, 0));
        detector.reset();
        assertFalse(detector.update(1_000, 0f, NONE, 0, 0));
    }
}
