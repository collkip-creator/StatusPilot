package com.statuspilot.app;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import org.json.JSONObject;

@CapacitorPlugin(name = "WhatsAppShare")
public class WhatsAppSharePlugin extends Plugin {

  private static final String PKG_MESSENGER = "com.whatsapp";
  private static final String PKG_BUSINESS = "com.whatsapp.w4b";

  private boolean isPackageInstalled(String packageName) {
    try {
      getContext().getPackageManager().getPackageInfo(packageName, 0);
      return true;
    } catch (PackageManager.NameNotFoundException e) {
      return false;
    }
  }

  private void copyToClipboard(String text) {
    if (text == null || text.isEmpty()) return;
    ClipboardManager clipboard =
        (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
    if (clipboard != null) {
      clipboard.setPrimaryClip(ClipData.newPlainText("StatusPilot Caption", text));
    }
  }

  private File writeTempMediaFile(String base64Data, String fileName) throws Exception {
    String clean = base64Data;
    int commaIdx = clean.indexOf(',');
    if (commaIdx != -1) {
      clean = clean.substring(commaIdx + 1);
    }
    byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
    File shareDir = new File(getContext().getCacheDir(), "statuspilot_share");
    if (!shareDir.exists()) {
      shareDir.mkdirs();
    } else {
      long cutoff = System.currentTimeMillis() - 86400000L;
      File[] existing = shareDir.listFiles();
      if (existing != null) {
        for (File f : existing) {
          if (f.isFile() && f.lastModified() < cutoff) {
            f.delete();
          }
        }
      }
    }
    String safeName =
        (fileName == null || fileName.isEmpty())
            ? "status_media.jpg"
            : fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
    File outFile = new File(shareDir, System.currentTimeMillis() + "_" + safeName);
    try (FileOutputStream fos = new FileOutputStream(outFile)) {
      fos.write(bytes);
    }
    return outFile;
  }

  @PluginMethod
  public void checkInstalledApps(PluginCall call) {
    JSObject ret = new JSObject();
    ret.put("messengerInstalled", isPackageInstalled(PKG_MESSENGER));
    ret.put("businessInstalled", isPackageInstalled(PKG_BUSINESS));
    call.resolve(ret);
  }

  @PluginMethod
  public void shareMedia(PluginCall call) {
    String base64Data = call.getString("base64Data");
    String fileName = call.getString("fileName", "status_media.jpg");
    String mimeType = call.getString("mimeType", "image/jpeg");
    String caption = call.getString("caption", "");
    String preference = call.getString("preference", "business");

    if (base64Data == null || base64Data.isEmpty()) {
      call.reject("Missing media data for sharing.");
      return;
    }

    try {
      copyToClipboard(caption);
      File file = writeTempMediaFile(base64Data, fileName);
      String authority = getContext().getPackageName() + ".fileprovider";
      Uri contentUri = FileProvider.getUriForFile(getContext(), authority, file);

      Intent intent = new Intent(Intent.ACTION_SEND);
      intent.setType(mimeType);
      intent.putExtra(Intent.EXTRA_STREAM, contentUri);
      if (caption != null && !caption.isEmpty()) {
        intent.putExtra(Intent.EXTRA_TEXT, caption);
      }
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

      String preferredPkg = "business".equals(preference) ? PKG_BUSINESS : PKG_MESSENGER;
      String fallbackPkg = "business".equals(preference) ? PKG_MESSENGER : PKG_BUSINESS;

      String chosenPkg = null;
      if (isPackageInstalled(preferredPkg)) {
        chosenPkg = preferredPkg;
      } else if (isPackageInstalled(fallbackPkg)) {
        chosenPkg = fallbackPkg;
      }

      if (chosenPkg != null) {
        intent.setPackage(chosenPkg);
        getActivity().startActivity(intent);
      } else {
        getActivity().startActivity(Intent.createChooser(intent, "Share to WhatsApp Status"));
      }

      JSObject ret = new JSObject();
      ret.put("launched", true);
      ret.put("packageUsed", chosenPkg != null ? chosenPkg : "chooser");
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to launch WhatsApp share intent: " + e.getMessage(), e);
    }
  }

  @PluginMethod
  public void shareMultipleMedia(PluginCall call) {
    JSArray files = call.getArray("files");
    String caption = call.getString("caption", "");
    String preference = call.getString("preference", "business");

    if (files == null || files.length() == 0) {
      call.reject("No media files provided.");
      return;
    }

    try {
      copyToClipboard(caption);
      ArrayList<Uri> uris = new ArrayList<>();
      String authority = getContext().getPackageName() + ".fileprovider";
      boolean hasVideo = false;
      boolean hasImage = false;

      for (int i = 0; i < files.length(); i++) {
        JSONObject item = files.getJSONObject(i);
        String base64Data = item.optString("base64Data", "");
        String fileName = item.optString("fileName", "media_" + i + ".jpg");
        String mimeType = item.optString("mimeType", "image/jpeg");
        if (mimeType.startsWith("video/")) hasVideo = true;
        else hasImage = true;
        File f = writeTempMediaFile(base64Data, fileName);
        uris.add(FileProvider.getUriForFile(getContext(), authority, f));
      }

      Intent intent = new Intent(Intent.ACTION_SEND_MULTIPLE);
      intent.setType((hasVideo && hasImage) ? "*/*" : hasVideo ? "video/*" : "image/*");
      intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
      if (caption != null && !caption.isEmpty()) {
        intent.putExtra(Intent.EXTRA_TEXT, caption);
      }
      intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

      String preferredPkg = "business".equals(preference) ? PKG_BUSINESS : PKG_MESSENGER;
      String fallbackPkg = "business".equals(preference) ? PKG_MESSENGER : PKG_BUSINESS;
      String chosenPkg =
          isPackageInstalled(preferredPkg)
              ? preferredPkg
              : (isPackageInstalled(fallbackPkg) ? fallbackPkg : null);

      if (chosenPkg != null) {
        intent.setPackage(chosenPkg);
        getActivity().startActivity(intent);
      } else {
        getActivity().startActivity(Intent.createChooser(intent, "Share to WhatsApp Status"));
      }

      JSObject ret = new JSObject();
      ret.put("launched", true);
      ret.put("packageUsed", chosenPkg != null ? chosenPkg : "chooser");
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to launch multi-media share intent: " + e.getMessage(), e);
    }
  }
}
