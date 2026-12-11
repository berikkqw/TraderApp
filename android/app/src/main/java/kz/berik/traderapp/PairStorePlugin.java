package kz.berik.traderapp;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name="PairStore")
public class PairStorePlugin extends Plugin {
 private static final String ALIAS="TraderApp.MobilePair.v1";
 private SecretKey key() throws Exception {
  KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
  if(!store.containsAlias(ALIAS)){
   KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
   generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generator.generateKey();
  }
  return (SecretKey)store.getKey(ALIAS,null);
 }
 @PluginMethod public void set(PluginCall call){try{
  String value=call.getString("value");if(value==null||value.length()>1600||!value.startsWith("TM1.")){call.reject("Invalid pairing");return;}
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key());
  String encoded=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
  if(!getContext().getSharedPreferences(ALIAS,Context.MODE_PRIVATE).edit().putString("value",encoded).commit())throw new Exception();call.resolve();
 }catch(Exception e){call.reject("Encrypted storage unavailable");}}
 @PluginMethod public void get(PluginCall call){try{
  String encoded=getContext().getSharedPreferences(ALIAS,Context.MODE_PRIVATE).getString("value",null);String value="";
  if(encoded!=null){String[] parts=encoded.split(":");Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));value=new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);}
  JSObject result=new JSObject();result.put("value",value);call.resolve(result);
 }catch(Exception e){call.reject("Encrypted storage unavailable");}}
 @PluginMethod public void clear(PluginCall call){if(getContext().getSharedPreferences(ALIAS,Context.MODE_PRIVATE).edit().clear().commit())call.resolve();else call.reject("Storage unavailable");}
}
