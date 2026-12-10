package app.privatevault.test;

import org.json.JSONException;
import org.json.JSONObject;

/** Checks what the native file plugins may write, mirroring envelopeSchema in lib/crypto.ts. */
final class BackupFormat {
    private BackupFormat() {}

    static final String CSV_HEADER = "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp";
    private static final String B64 = "[A-Za-z0-9+/]";

    /** The plaintext export for moving to another app: the user confirmed it with their master password or PIN. */
    static boolean isCsvExport(String name, String data) {
        return name.matches("vault-export-[0-9T-]+\\.csv") && data.length() <= 20_000_000 && data.startsWith(CSV_HEADER + "\r\n");
    }

    /** Version 3: a random vault key wrapped by the password or PIN, and optionally by the recovery phrase. */
    static boolean isWrappedEnvelope(JSONObject envelope) throws JSONException {
        if (envelope.length() != 9 || envelope.getInt("version") != 3) return false;
        JSONObject unlock = envelope.getJSONObject("unlock");
        String method = unlock.getString("method");
        boolean password = "password".equals(method) && unlock.getInt("memory") == 65536 && unlock.getInt("iterations") == 3;
        boolean pin = "pin".equals(method) && unlock.getInt("memory") == 131072 && unlock.getInt("iterations") == 4;
        boolean unlockOk = unlock.length() == 8 && (password || pin)
            && "Argon2id".equals(unlock.getString("kdf")) && unlock.getInt("parallelism") == 4
            && unlock.getString("salt").matches(B64 + "{22}==") && isSlot(unlock);
        boolean recoveryOk = envelope.isNull("recovery") || isRecoverySlot(envelope.getJSONObject("recovery"));
        return unlockOk && recoveryOk
            && envelope.getString("keyId").matches(B64 + "{22}==")
            && envelope.getString("updatedAt").matches("\\d{4}-\\d{2}-\\d{2}T[0-9:.]+Z");
    }

    private static boolean isSlot(JSONObject slot) throws JSONException {
        return slot.getString("iv").matches(B64 + "{16}") && slot.getString("wrapped").matches(B64 + "{64}");
    }

    private static boolean isRecoverySlot(JSONObject slot) throws JSONException {
        return slot.length() == 3 && "HKDF-SHA256".equals(slot.getString("kdf")) && isSlot(slot);
    }

    static boolean isEncryptedBackup(String data) {
        if (data.length() > 20_000_000) return false;
        try {
            JSONObject envelope = new JSONObject(data);
            if (envelope.optInt("version") == 3) {
                return isWrappedEnvelope(envelope)
                    && "vault".equals(envelope.getString("format"))
                    && "AES-256-GCM".equals(envelope.getString("cipher"))
                    && envelope.getString("iv").matches(B64 + "{16}")
                    && envelope.getString("ciphertext").matches(B64 + "{22,}={0,2}");
            }
            boolean argon2 = envelope.length() == 10
                && envelope.getInt("version") == 2
                && "Argon2id".equals(envelope.getString("kdf"))
                && envelope.getInt("memory") == 65536
                && envelope.getInt("iterations") == 3
                && envelope.getInt("parallelism") == 4;
            boolean legacy = envelope.length() == 8
                && envelope.getInt("version") == 1
                && "PBKDF2-SHA256".equals(envelope.getString("kdf"))
                && envelope.getInt("iterations") == 600000;
            return (argon2 || legacy)
                && "vault".equals(envelope.getString("format"))
                && "AES-256-GCM".equals(envelope.getString("cipher"))
                && envelope.getString("salt").matches("[A-Za-z0-9+/]{22}==")
                && envelope.getString("iv").matches("[A-Za-z0-9+/]{16}")
                && envelope.getString("ciphertext").matches("[A-Za-z0-9+/]{22,}={0,2}");
        } catch (JSONException error) {
            return false;
        }
    }
}
