package app.privatevault.test;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.os.VibrationEffect;
import org.junit.Test;

public class VaultHapticsPluginTest {
    private static final String[] MOMENTS = { "tick", "threshold", "confirm", "reject", "double", "heavy" };

    @Test
    public void strongIsLongerAndStrongerThanSubtle() {
        for (String type : MOMENTS) {
            assertTrue(type, VaultHapticsPlugin.duration(type, true) > VaultHapticsPlugin.duration(type, false));
        }
        assertEquals(255, VaultHapticsPlugin.amplitude(true));
        assertTrue(VaultHapticsPlugin.amplitude(false) < VaultHapticsPlugin.amplitude(true));
    }

    @Test
    public void everyMomentIsLongEnoughToFeel() {
        for (String type : MOMENTS) assertTrue(type, VaultHapticsPlugin.duration(type, false) >= 20);
    }

    @Test
    public void confirmationsAreLongerThanTicks() {
        assertTrue(VaultHapticsPlugin.duration("confirm", false) > VaultHapticsPlugin.duration("tick", false));
        assertTrue(VaultHapticsPlugin.duration("heavy", false) > VaultHapticsPlugin.duration("confirm", false));
    }

    @Test
    public void strongUsesFirmerSystemClicks() {
        assertEquals(VibrationEffect.EFFECT_TICK, VaultHapticsPlugin.predefined("tick", false));
        assertEquals(VibrationEffect.EFFECT_CLICK, VaultHapticsPlugin.predefined("tick", true));
        assertEquals(VibrationEffect.EFFECT_HEAVY_CLICK, VaultHapticsPlugin.predefined("confirm", true));
        assertEquals(VibrationEffect.EFFECT_DOUBLE_CLICK, VaultHapticsPlugin.predefined("double", false));
        assertTrue(VaultHapticsPlugin.isDouble("reject"));
    }
}
