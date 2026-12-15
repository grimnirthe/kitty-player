package ai.violetechoes.kittyplayer;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KittyPlaybackPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
        DebugLog.INSTANCE.log(this, "activity onCreate");
        askNotificationOnce();
    }

    private void askNotificationOnce() {
        if (Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            return;
        }
        android.content.SharedPreferences prefs = getSharedPreferences("kitty-player", MODE_PRIVATE);
        if (prefs.getBoolean("notificationsAsked", false)) return;
        prefs.edit().putBoolean("notificationsAsked", true).apply();
        ActivityCompat.requestPermissions(this, new String[] {Manifest.permission.POST_NOTIFICATIONS}, 41);
    }

    @Override
    public void onResume() {
        super.onResume();
        DebugLog.INSTANCE.log(this, "activity onResume");
    }

    @Override
    public void onDestroy() {
        DebugLog.INSTANCE.log(this, "activity onDestroy");
        super.onDestroy();
    }
}
