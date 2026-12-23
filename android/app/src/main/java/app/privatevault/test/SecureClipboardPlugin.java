package app.privatevault.test;

import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Copies secrets with the "sensitive" flag, so Android 13+ hides the value in the
 * clipboard preview and keyboards do not suggest it. Writing an empty string clears
 * the clipboard instead of leaving an empty clip behind.
 *
 * "clearAfter" (seconds) clears the clip from the system side, so the timer keeps running
 * while Vault is in the background and the web view is paused.
 */
@CapacitorPlugin(name = "SecureClipboard")
public class SecureClipboardPlugin extends Plugin {
    private static final String EXTRA_IS_SENSITIVE_COMPAT = "android.content.extra.IS_SENSITIVE";
    private static Handler main;
    private static Handler main() { if (main == null) main = new Handler(Looper.getMainLooper()); return main; }
    private static Runnable pendingClear;

    static long clearDelayMillis(int seconds) { return seconds > 0 ? Math.min(seconds, 600) * 1000L : 0; }

    private static void clear(ClipboardManager clipboard) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) clipboard.clearPrimaryClip();
        else clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
    }

    @PluginMethod
    public void write(PluginCall call) {
        String text = call.getString("text", "");
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (clipboard == null) { call.reject("Clipboard unavailable"); return; }
        long delay = clearDelayMillis(call.getInt("clearAfter", 0));
        try {
            if (pendingClear != null) { main().removeCallbacks(pendingClear); pendingClear = null; }
            if (text == null || text.isEmpty()) {
                clear(clipboard);
                call.resolve();
                return;
            }
            ClipData clip = ClipData.newPlainText("Vault", text);
            PersistableBundle extras = new PersistableBundle();
            String key = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? ClipDescription.EXTRA_IS_SENSITIVE
                : EXTRA_IS_SENSITIVE_COMPAT;
            extras.putBoolean(key, true);
            clip.getDescription().setExtras(extras);
            clipboard.setPrimaryClip(clip);
            if (delay > 0) {
                Context app = getContext().getApplicationContext();
                pendingClear = () -> {
                    pendingClear = null;
                    ClipboardManager manager = (ClipboardManager) app.getSystemService(Context.CLIPBOARD_SERVICE);
                    try { if (manager != null) clear(manager); } catch (Exception ignored) { /* best effort, retried by the app on resume */ }
                };
                main().postDelayed(pendingClear, delay);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Clipboard access was blocked", e);
        }
    }
}
