package app.privatevault.test;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Build;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Crisp touch haptics through the Vibrator service, tagged as touch vibration.
 *
 * Every moment plays a predefined click (EFFECT_TICK / CLICK / HEAVY_CLICK / DOUBLE_CLICK) when the
 * device supports it, otherwise a short one-shot; "strong" is firmer, longer and at full amplitude.
 * The vibration is tagged USAGE_TOUCH (Android 13+) or as assistance sonification before that, so it
 * follows the phone's own "Touch feedback" / haptics setting, as the owner decided: when that is off,
 * the app stays silent and the onboarding and Settings say where to turn it on (diagnose().touchFeedback).
 *
 * diagnose() and test() exist for Settings → Haptics → Test. Nothing here reads vault data.
 */
@CapacitorPlugin(name = "VaultHaptics")
public class VaultHapticsPlugin extends Plugin {

    @PluginMethod
    public void perform(PluginCall call) {
        String type = call.getString("type", "tick");
        boolean strong = "strong".equals(call.getString("strength", "subtle"));
        call.resolve(result(play(type, strong)));
    }

    @PluginMethod
    public void diagnose(PluginCall call) {
        JSObject info = new JSObject();
        Vibrator vibrator = vibrator();
        info.put("sdk", Build.VERSION.SDK_INT);
        info.put("device", Build.MANUFACTURER + " " + Build.MODEL);
        info.put("hasVibrator", vibrator != null && vibrator.hasVibrator());
        info.put("amplitudeControl", vibrator != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && vibrator.hasAmplitudeControl());
        if (vibrator != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            info.put("predefinedSupported", supported(vibrator, VibrationEffect.EFFECT_CLICK));
        } else {
            info.put("predefinedSupported", "unknown");
        }
        try {
            info.put("touchFeedback", Settings.System.getInt(getContext().getContentResolver(), Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) == 1);
        } catch (RuntimeException ignored) {
            info.put("touchFeedback", "unknown");
        }
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int mode = audio != null ? audio.getRingerMode() : -1;
        info.put("ringer", mode == AudioManager.RINGER_MODE_SILENT ? "silent" : mode == AudioManager.RINGER_MODE_VIBRATE ? "vibrate" : mode == AudioManager.RINGER_MODE_NORMAL ? "normal" : "unknown");
        call.resolve(info);
    }

    /** One method at a time, so a person can tell which ones their phone actually plays. */
    @PluginMethod
    public void test(PluginCall call) {
        String method = call.getString("method", "oneshot");
        Vibrator vibrator = vibrator();
        try {
            switch (method) {
                case "view": {
                    View view = getBridge() != null ? getBridge().getWebView() : null;
                    if (view == null) { call.resolve(result("none: no view")); return; }
                    getActivity().runOnUiThread(() -> {
                        int constant = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.LONG_PRESS;
                        boolean done = view.performHapticFeedback(constant, HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING);
                        call.resolve(result(done ? "view" : "none: view declined"));
                    });
                    return;
                }
                case "predefined":
                    if (vibrator == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.resolve(result("none: needs Android 10")); return; }
                    vibrator.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK));
                    call.resolve(result("predefined"));
                    return;
                case "touch":
                case "notification": {
                    // Same 60 ms buzz tagged as touch or notification vibration (Android 13+), to see
                    // whether one of the system's vibration-strength sliders silences it.
                    if (vibrator == null || Build.VERSION.SDK_INT < 33) { call.resolve(result("none: needs Android 13")); return; }
                    int usage = "touch".equals(method) ? VibrationAttributes.USAGE_TOUCH : VibrationAttributes.USAGE_NOTIFICATION;
                    vibrator.vibrate(VibrationEffect.createOneShot(60, VibrationEffect.DEFAULT_AMPLITUDE), VibrationAttributes.createForUsage(usage));
                    call.resolve(result(method));
                    return;
                }
                case "long":
                    call.resolve(result(oneShot(vibrator, 120, 255)));
                    return;
                default:
                    call.resolve(result(oneShot(vibrator, 40, 255)));
            }
        } catch (RuntimeException error) {
            call.resolve(result("error: " + error.getClass().getSimpleName()));
        }
    }

    private static JSObject result(String played) {
        JSObject out = new JSObject();
        out.put("played", played);
        return out;
    }

    /** Length in ms of the one-shot for a moment when no predefined effect is available. */
    static int duration(String type, boolean strong) {
        int base;
        switch (type) {
            case "confirm": base = 35; break;
            case "reject": base = 45; break;
            case "double": base = 28; break;
            case "heavy": base = 50; break;
            case "threshold": base = 25; break;
            default: base = 20;
        }
        return strong ? base * 8 / 5 : base;
    }

    private String play(String type, boolean strong) {
        Vibrator vibrator = vibrator();
        if (vibrator == null || !vibrator.hasVibrator()) return "none: no vibrator";
        try {
            int on = duration(type, strong);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                if (isDouble(type)) legacyPattern(vibrator, new long[] { 0, on, GAP, on });
                else legacyOneShot(vibrator, on);
                return "legacy";
            }
            int predefined = predefined(type, strong);
            if (supported(vibrator, predefined)) {
                vibrateAsTouch(vibrator, VibrationEffect.createPredefined(predefined));
                return "touch: system click";
            }
            boolean levels = vibrator.hasAmplitudeControl();
            int amplitude = amplitude(strong);
            VibrationEffect effect;
            if (isDouble(type)) {
                long[] timings = { 0, on, GAP, on };
                effect = levels ? VibrationEffect.createWaveform(timings, new int[] { 0, amplitude, 0, amplitude }, -1) : VibrationEffect.createWaveform(timings, -1);
            } else {
                effect = VibrationEffect.createOneShot(on, levels ? amplitude : VibrationEffect.DEFAULT_AMPLITUDE);
            }
            vibrateAsTouch(vibrator, effect);
            return "touch: buzz";
        } catch (RuntimeException error) {
            return "error: " + error.getClass().getSimpleName();
        }
    }

    static final int GAP = 80;

    static boolean isDouble(String type) { return "double".equals(type) || "reject".equals(type); }

    static int amplitude(boolean strong) { return strong ? 255 : 170; }

    /** The predefined system click for a moment; strong is one step firmer. */
    static int predefined(String type, boolean strong) {
        switch (type) {
            case "confirm": return strong ? VibrationEffect.EFFECT_HEAVY_CLICK : VibrationEffect.EFFECT_CLICK;
            case "reject":
            case "double": return VibrationEffect.EFFECT_DOUBLE_CLICK;
            case "heavy": return VibrationEffect.EFFECT_HEAVY_CLICK;
            case "threshold": return strong ? VibrationEffect.EFFECT_HEAVY_CLICK : VibrationEffect.EFFECT_CLICK;
            default: return strong ? VibrationEffect.EFFECT_CLICK : VibrationEffect.EFFECT_TICK;
        }
    }

    @SuppressWarnings("deprecation")
    private static void vibrateAsTouch(Vibrator vibrator, VibrationEffect effect) {
        if (Build.VERSION.SDK_INT >= 33) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH));
        } else {
            vibrator.vibrate(effect, new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
        }
    }

    private static boolean supported(Vibrator vibrator, int effect) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false;
        return vibrator.areAllEffectsSupported(effect) == Vibrator.VIBRATION_EFFECT_SUPPORT_YES;
    }

    private static String oneShot(Vibrator vibrator, int ms, int amplitude) {
        if (vibrator == null || !vibrator.hasVibrator()) return "none: no vibrator";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createOneShot(ms, vibrator.hasAmplitudeControl() ? amplitude : VibrationEffect.DEFAULT_AMPLITUDE));
        } else {
            legacyOneShot(vibrator, ms);
        }
        return "oneshot";
    }

    @SuppressWarnings("deprecation")
    private static void legacyOneShot(Vibrator vibrator, long ms) { vibrator.vibrate(ms); }

    @SuppressWarnings("deprecation")
    private static void legacyPattern(Vibrator vibrator, long[] pattern) { vibrator.vibrate(pattern, -1); }

    @SuppressWarnings("deprecation")
    private Vibrator vibrator() {
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            VibratorManager manager = (VibratorManager) context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return manager != null ? manager.getDefaultVibrator() : null;
        }
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }
}
