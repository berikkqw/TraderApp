package kz.berik.traderapp;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
 @Override public void onCreate(Bundle savedInstanceState){registerPlugin(PairStorePlugin.class);super.onCreate(savedInstanceState);}
}
