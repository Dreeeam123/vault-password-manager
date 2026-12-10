package app.privatevault.test;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "BackupFile")
public class BackupFilePlugin extends Plugin {
    /** True while a system document picker launched from here is on top of the app. */
    static volatile boolean pickerOpen = false;

    static boolean isPickerOpen() {
        return pickerOpen;
    }

    @PluginMethod
    public void open(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        // .vault files are commonly reported as octet-stream or without a MIME type.
        // Validate their content in the app rather than filtering them out here.
        intent.setType("*/*");
        try {
            pickerOpen = true;
            startActivityForResult(call, intent, "openedBackup");
        } catch (Exception error) {
            pickerOpen = false;
            call.reject("Could not open the file picker. Your vault has not changed.");
        }
    }

    @ActivityCallback
    private void openedBackup(PluginCall call, ActivityResult result) {
        pickerOpen = false;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            JSObject response = new JSObject();
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null) {
            call.reject("No backup file was selected.");
            return;
        }
        getBridge().execute(() -> {
            try (java.io.InputStream stream = getContext().getContentResolver().openInputStream(uri)) {
                if (stream == null) throw new IllegalStateException("File unavailable");
                String name = "Selected backup.vault";
                try (android.database.Cursor cursor = getContext().getContentResolver().query(uri,
                        new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) name = cursor.getString(0);
                }
                java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    if (output.size() + count > 20_000_000) {
                        call.reject("Backup must be smaller than 20 MB.");
                        return;
                    }
                    output.write(buffer, 0, count);
                }
                JSObject response = new JSObject();
                response.put("cancelled", false);
                response.put("name", name);
                response.put("size", output.size());
                response.put("text", new String(output.toByteArray(), StandardCharsets.UTF_8));
                call.resolve(response);
            } catch (Exception error) {
                call.reject("Backup could not be read. Try copying it to Downloads first. Your vault has not changed.");
            }
        });
    }

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        String name = call.getString("fileName");
        boolean csv = name != null && data != null && BackupFormat.isCsvExport(name, data);
        if (data == null || name == null || !(csv || (name.matches("vault-[0-9T-]+\\.vault") && BackupFormat.isEncryptedBackup(data)))) {
            call.reject("Only encrypted Vault backups and CSV exports can be saved.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(csv ? "text/csv" : "application/octet-stream");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        try {
            pickerOpen = true;
            startActivityForResult(call, intent, "savedLocation");
        } catch (Exception error) {
            pickerOpen = false;
            call.reject("Could not open the file picker. Your vault has not changed.");
        }
    }

    @ActivityCallback
    private void savedLocation(PluginCall call, ActivityResult result) {
        pickerOpen = false;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            JSObject response = new JSObject();
            response.put("saved", false);
            call.resolve(response);
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null) {
            call.reject("No backup location was selected.");
            return;
        }
        // Provider writes may be slow; keep them off the Android UI thread.
        getBridge().execute(() -> {
            try {
                String data = call.getString("data");
                if (data == null) throw new IllegalStateException("Missing backup");
                try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (stream == null) throw new IllegalStateException("Location unavailable");
                    stream.write(data.getBytes(StandardCharsets.UTF_8));
                    stream.flush();
                }
                JSObject response = new JSObject();
                response.put("saved", true);
                call.resolve(response);
            } catch (Exception error) {
                call.reject("Backup could not be saved. Try another folder; your vault has not changed.");
            }
        });
    }
}
