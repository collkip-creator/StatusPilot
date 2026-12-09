package com.statuspilot.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.FileProvider;
import java.io.File;
import org.json.JSONArray;

public class DirectShareActivity extends Activity {

  private static final String PKG_MESSENGER = "com.whatsapp";
  private static final String PKG_BUSINESS = "com.whatsapp.w4b";

  private boolean isPackageInstalled(String packageName) {
    try {
      getPackageManager().getPackageInfo(packageName, 0);
      return true;
    } catch (PackageManager.NameNotFoundException e) {
      return false;
    }
  }

  private void recordPendingLaunch(String queueItemId) {
    if (queueItemId == null || queueItemId.isEmpty()) return;
    SharedPreferences prefs =
        getSharedPreferences(DirectLaunchNotificationsPlugin.PREFS_NAME, Context.MODE_PRIVATE);
    String raw = prefs.getString(DirectLaunchNotificationsPlugin.KEY_PENDING_LAUNCHES, "[]");
    try {
      JSONArray arr = new JSONArray(raw);
      boolean exists = false;
      for (int i = 0; i < arr.length(); i++) {
        if (queueItemId.equals(arr.getString(i))) {
          exists = true;
          break;
        }
      }
      if (!exists) {
        arr.put(queueItemId);
      }
      prefs.edit().putString(DirectLaunchNotificationsPlugin.KEY_PENDING_LAUNCHES, arr.toString()).apply();
    } catch (Exception ignored) {
      // Ignore malformed JSON
    }
  }

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    Intent incoming = getIntent();
    String queueItemId = incoming.getStringExtra("queueItemId");
    String filePath = incoming.getStringExtra("filePath");
    String mimeType = incoming.getStringExtra("mimeType");
    String caption = incoming.getStringExtra("caption");
    String preference = incoming.getStringExtra("preference");
    int notifId = incoming.getIntExtra("notifId", -1);

    if (notifId != -1) {
      NotificationManagerCompat.from(this).cancel(notifId);
    }

    if (filePath == null || filePath.isEmpty()) {
      Intent fallbackMain = new Intent(this, MainActivity.class);
      fallbackMain.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
      startActivity(fallbackMain);
      finish();
      return;
    }

    File file = new File(filePath);
    if (!file.exists()) {
      Intent fallbackMain = new Intent(this, MainActivity.class);
      fallbackMain.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
      startActivity(fallbackMain);
      finish();
      return;
    }

    if (caption != null && !caption.isEmpty()) {
      ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
      if (clipboard != null) {
        clipboard.setPrimaryClip(ClipData.newPlainText("StatusPilot Caption", caption));
      }
    }

    try {
      String authority = getPackageName() + ".fileprovider";
      Uri contentUri = FileProvider.getUriForFile(this, authority, file);

      Intent shareIntent = new Intent(Intent.ACTION_SEND);
      shareIntent.setType(mimeType != null ? mimeType : "image/jpeg");
      shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
      if (caption != null && !caption.isEmpty()) {
        shareIntent.putExtra(Intent.EXTRA_TEXT, caption);
      }
      shareIntent.addFlags(
          Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

      String preferredPkg = "business".equals(preference) ? PKG_BUSINESS : PKG_MESSENGER;
      String fallbackPkg = "business".equals(preference) ? PKG_MESSENGER : PKG_BUSINESS;
      String chosenPkg = null;

      if (isPackageInstalled(preferredPkg)) {
        chosenPkg = preferredPkg;
      } else if (isPackageInstalled(fallbackPkg)) {
        chosenPkg = fallbackPkg;
      }

      recordPendingLaunch(queueItemId);

      if (chosenPkg != null) {
        shareIntent.setPackage(chosenPkg);
        startActivity(shareIntent);
      } else {
        startActivity(Intent.createChooser(shareIntent, "Share to WhatsApp Status"));
      }
    } catch (Exception e) {
      Intent fallbackMain = new Intent(this, MainActivity.class);
      fallbackMain.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
      startActivity(fallbackMain);
    }

    finish();
  }
}
