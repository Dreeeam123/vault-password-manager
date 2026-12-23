package app.privatevault.test;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class SecureClipboardPluginTest {
    @Test
    public void clearDelayIsCappedAndZeroMeansNoTimer() {
        assertEquals(0, SecureClipboardPlugin.clearDelayMillis(0));
        assertEquals(30000, SecureClipboardPlugin.clearDelayMillis(30));
        assertEquals(600000, SecureClipboardPlugin.clearDelayMillis(9999));
    }
}
