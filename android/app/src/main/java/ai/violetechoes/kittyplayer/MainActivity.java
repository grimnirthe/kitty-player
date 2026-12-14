package ai.violetechoes.kittyplayer;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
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
