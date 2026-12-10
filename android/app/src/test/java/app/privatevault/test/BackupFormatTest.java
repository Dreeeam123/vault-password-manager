package app.privatevault.test;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Envelopes made by lib/crypto.ts for an empty demo vault. */
public class BackupFormatTest {
    private static final String PASSWORD = "{\"format\":\"vault\",\"version\":3,\"cipher\":\"AES-256-GCM\",\"keyId\":\"L3RI36/4X4F67ajN13DTBA==\",\"updatedAt\":\"2026-12-08T16:26:43.898Z\",\"unlock\":{\"method\":\"password\",\"kdf\":\"Argon2id\",\"memory\":65536,\"iterations\":3,\"parallelism\":4,\"salt\":\"P6RoYCJpMH8nakNmlLS6Ww==\",\"iv\":\"MG0Od8GzYneWckta\",\"wrapped\":\"e9ypeALh4Vr5UuxzsDwBiSNV/IMl0VDJ9T+kcd9FHln9WxWg/MNOyROXpChBLsoF\"},\"recovery\":{\"kdf\":\"HKDF-SHA256\",\"iv\":\"sAqBhmh/qLU9LCSV\",\"wrapped\":\"+Wwicl7npMXnhPoQodW21wF2+rprrwsqab3/HgtGcPJHp3xqDwKpHrahYpeeckn8\"},\"iv\":\"wySn1ttrGmp69493\",\"ciphertext\":\"FupKYlUDTN7dvFDPbi6jw6YfWY4aLSFA8Z6kUvrm5NL9wCFboMiCXphbwS4oifEUKhS9NxO1FkgVY8NmjsYDBC8owqlQYo77BG9ngLIUk/IyY7j1dAqPzo967WJQaUnqe4g3vl8USwA/krV+8s0qXV/CVnRlcoF+eJTH/bHTsG5AOeiV/PrYx4CpbbS1r9DAuDOF6LEvXJQfRyk/AYKsUaMqP84hFvZM+2geW320rN/9neqFG/MY+ejX9Jwu8C3TPZQJc1wcFwIODMzYMt+pwQJTX815AO8degubHkuyR+I1f6CKhoVFQ2mRhQ0zYdEapCsZTz5eErDtNxYnuZXjkDKlOiyCc473JQoc1bqox6mRYSyNbk02i73WAqFXjw==\"}";
    private static final String PIN = "{\"format\":\"vault\",\"version\":3,\"cipher\":\"AES-256-GCM\",\"keyId\":\"DafaYkTcGMGlzZn0xoxFUQ==\",\"updatedAt\":\"2026-12-08T16:26:44.152Z\",\"unlock\":{\"method\":\"pin\",\"kdf\":\"Argon2id\",\"memory\":131072,\"iterations\":4,\"parallelism\":4,\"salt\":\"dxaweDC4CCjlBbuv8ha0Pg==\",\"iv\":\"QYXArcze7Pq/e2FX\",\"wrapped\":\"DW/+BsnYglnSHxT3iMQ4KoNILN0dS/lZugVW3MeZM3fWJyxK8YHjcJzgEd0g+7kq\"},\"recovery\":null,\"iv\":\"0c73aJoFKyMgNCns\",\"ciphertext\":\"QZWcAQK6p+Qvy+8uP0jtpPor4TfjSgGc0KWi8OlXpdunFvyLpL1MBWLrVXv+wc5RDKMMgDJRv9y/bFnnRVPryAauq+U+6SQegZjj3cV8VWAIZ2LjSF62w29xFDTj9nHjHNrf+55YFZDyoHLnIGgVCHTOc3OWxSgpm6JnyxBD+t+6rJRbcogyqrhww8ydvFHgj8k4PdqeBztBIrIbVctvcvWrszsd4kkQzGWBWy09ts0WGitgQXlSoLAhqIy0PSJZPuaSepZDcfTP9ZHpB9ppHxZVF0StZlpprG8vIOxEH7uHE0MIS6FIc2vNolXXISrmnduf5418yPcAqZDHEE4lQ5IkY5MdI3et+V2B8qAkE43+aju5LkaD8FLFd69FRg==\"}";

    @Test
    public void acceptsVersion3WithPasswordOrPin() {
        assertTrue(BackupFormat.isEncryptedBackup(PASSWORD));
        assertTrue(BackupFormat.isEncryptedBackup(PIN));
    }

    @Test
    public void rejectsChangedWorkFactorsAndExtraFields() {
        assertFalse(BackupFormat.isEncryptedBackup(PIN.replace("\"memory\":131072", "\"memory\":1024")));
        assertFalse(BackupFormat.isEncryptedBackup(PASSWORD.replace("\"version\":3", "\"version\":3,\"plain\":\"x\"")));
        assertFalse(BackupFormat.isEncryptedBackup(PASSWORD.replace("\"cipher\":\"AES-256-GCM\"", "\"cipher\":\"none\"")));
        assertFalse(BackupFormat.isEncryptedBackup("{\"format\":\"vault-unprotected\",\"version\":2}"));
    }

    @Test
    public void acceptsOnlyCsvExportsWithTheExpectedNameAndHeader() {
        String csv = "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\r\n";
        assertTrue(BackupFormat.isCsvExport("vault-export-2026-12-08T10-00-00.csv", csv));
        assertFalse(BackupFormat.isCsvExport("notes.csv", csv));
        assertFalse(BackupFormat.isCsvExport("vault-export-2026-12-08T10-00-00.csv", "name,password\r\n"));
    }
}
