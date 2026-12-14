package ai.violetechoes.kittyplayer;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KittyPlaybackPlugin.class);
        super.onCreate(savedInstanceState);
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
