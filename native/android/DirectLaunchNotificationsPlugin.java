package com.statuspilot.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "DirectLaunchNotifications",
    permissions = {
      @Permission(
          strings = {Manifest.permission.POST_NOTIFICATIONS},
          alias = "notifications")
    })
public class DirectLaunchNotificationsPlugin extends Plugin {

  public static final String CHANNEL_ID = "statuspilot_direct_launch";
  public static final String PREFS_NAME = "statuspilot_notifications";
  public static final String KEY_PENDING_LAUNCHES = "pending_launched_ids";
  public static final String KEY_SCHEDULED_REQUEST_CODES = "scheduled_request_codes";

  @Override
  public void load() {
    ensureNotificationChannel(getContext());
  }

  public static void ensureNotificationChannel(Context context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      NotificationChannel channel =
          new NotificationChannel(
              CHANNEL_ID,
              "StatusPilot Direct-Launch Alerts",
              NotificationManager.IMPORTANCE_HIGH);
      channel.setDescription(
          "Lock-screen and notification-shade reminders that launch the next scheduled WhatsApp Status directly.");
      channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
      channel.enableVibration(true);
      NotificationManager manager = context.getSystemService(NotificationManager.class);
      if (manager != null) {
        manager.createNotificationChannel(channel);
      }
    }
  }

  private boolean hasNotificationPermission() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      return true;
    }
    return ContextCompat.checkSelfPermission(
            getContext(), Manifest.permission.POST_NOTIFICATIONS)
        == PackageManager.PERMISSION_GRANTED;
  }

  private File stageScheduledMediaFile(String queueItemId, String base64Data, String fileName)
      throws Exception {
    String clean = base64Data;
    int commaIdx = clean.indexOf(',');
    if (commaIdx != -1) {
      clean = clean.substring(commaIdx + 1);
    }
    byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
    File dir = new File(getContext().getFilesDir(), "statuspilot_scheduled");
    if (!dir.exists()) {
      dir.mkdirs();
    }
    String safeQueueId = queueItemId.replaceAll("[^a-zA-Z0-9._-]", "_");
    String safeName =
        (fileName == null || fileName.isEmpty())
            ? "status.jpg"
            : fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
    File outFile = new File(dir, safeQueueId + "_" + safeName);
    try (FileOutputStream fos = new FileOutputStream(outFile)) {
      fos.write(bytes);
    }
    return outFile;
  }

  private void pruneUnusedScheduledFiles(Set<String> keepPaths) {
    File dir = new File(getContext().getFilesDir(), "statuspilot_scheduled");
    if (!dir.exists()) return;
    File[] files = dir.listFiles();
    if (files == null) return;
    for (File f : files) {
      if (f.isFile() && !keepPaths.contains(f.getAbsolutePath())) {
        f.delete();
      }
    }
  }

  private void cancelAllExistingAlarms() {
    Context ctx = getContext();
    SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    String raw = prefs.getString(KEY_SCHEDULED_REQUEST_CODES, "[]");
    AlarmManager alarmManager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    int flags =
        PendingIntent.FLAG_NO_CREATE
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

    try {
      JSONArray arr = new JSONArray(raw);
      for (int i = 0; i < arr.length(); i++) {
        int code = arr.getInt(i);
        Intent intent = new Intent(ctx, ScheduledLaunchReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, code, intent, flags);
        if (pi != null && alarmManager != null) {
          alarmManager.cancel(pi);
          pi.cancel();
        }
      }
    } catch (Exception ignored) {
      // Ignore malformed prefs
    }
    prefs.edit().putString(KEY_SCHEDULED_REQUEST_CODES, "[]").apply();
  }

  @PluginMethod
  public void checkStatus(PluginCall call) {
    JSObject ret = new JSObject();
    ret.put("permissionGranted", hasNotificationPermission());
    boolean exactAlarms = true;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
      exactAlarms = am != null && am.canScheduleExactAlarms();
    }
    ret.put("exactAlarmsAllowed", exactAlarms);
    call.resolve(ret);
  }

  @PluginMethod
  public void requestNotifPermission(PluginCall call) {
    if (hasNotificationPermission()) {
      JSObject ret = new JSObject();
      ret.put("granted", true);
      call.resolve(ret);
      return;
    }
    requestPermissionForAlias("notifications", call, "notificationsPermsCallback");
  }

  @PermissionCallback
  private void notificationsPermsCallback(PluginCall call) {
    boolean granted =
        getPermissionState("notifications") == PermissionState.GRANTED
            || hasNotificationPermission();
    JSObject ret = new JSObject();
    ret.put("granted", granted);
    call.resolve(ret);
  }

  @PluginMethod
  public void scheduleDirectNotifications(PluginCall call) {
    ensureNotificationChannel(getContext());
    JSArray items = call.getArray("items");
    String preference = call.getString("preference", "business");

    cancelAllExistingAlarms();

    if (items == null || items.length() == 0) {
      pruneUnusedScheduledFiles(new HashSet<>());
      JSObject ret = new JSObject();
      ret.put("scheduledCount", 0);
      call.resolve(ret);
      return;
    }

    Context ctx = getContext();
    AlarmManager alarmManager = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    SharedPreferences prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    Set<String> keepPaths = new HashSet<>();
    JSONArray requestCodes = new JSONArray();
    int scheduledCount = 0;

    int piFlags =
        PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

    try {
      long now = System.currentTimeMillis();
      for (int i = 0; i < items.length(); i++) {
        JSONObject obj = items.getJSONObject(i);
        String queueItemId = obj.optString("queueItemId", "");
        String base64Data = obj.optString("base64Data", "");
        String fileName = obj.optString("fileName", "status.jpg");
        String mimeType = obj.optString("mimeType", "image/jpeg");
        String mediaName = obj.optString("mediaName", "Product Status");
        String caption = obj.optString("caption", "");
        long scheduledAt = obj.optLong("scheduledAt", now + 60000L);

        if (queueItemId.isEmpty() || base64Data.isEmpty()) continue;

        File stagedFile = stageScheduledMediaFile(queueItemId, base64Data, fileName);
        keepPaths.add(stagedFile.getAbsolutePath());

        int reqCode = Math.abs(queueItemId.hashCode());
        if (reqCode == 0) reqCode = 1000 + i;

        Intent receiverIntent = new Intent(ctx, ScheduledLaunchReceiver.class);
        receiverIntent.putExtra("queueItemId", queueItemId);
        receiverIntent.putExtra("filePath", stagedFile.getAbsolutePath());
        receiverIntent.putExtra("mimeType", mimeType);
        receiverIntent.putExtra("mediaName", mediaName);
        receiverIntent.putExtra("caption", caption);
        receiverIntent.putExtra("preference", preference);
        receiverIntent.putExtra("notifId", reqCode);

        long triggerAt = Math.max(now + 2000L, scheduledAt);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, reqCode, receiverIntent, piFlags);

        if (alarmManager != null) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
              && alarmManager.canScheduleExactAlarms()) {
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
          } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
          } else {
            alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAt, pi);
          }
          requestCodes.put(reqCode);
          scheduledCount++;
        }
      }

      pruneUnusedScheduledFiles(keepPaths);
      prefs.edit().putString(KEY_SCHEDULED_REQUEST_CODES, requestCodes.toString()).apply();

      JSObject ret = new JSObject();
      ret.put("scheduledCount", scheduledCount);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to schedule direct-launch notifications: " + e.getMessage(), e);
    }
  }

  @PluginMethod
  public void showImmediateDirectNotification(PluginCall call) {
    ensureNotificationChannel(getContext());
    if (!hasNotificationPermission()) {
      call.reject("Android notification permission has not been granted.");
      return;
    }

    String queueItemId = call.getString("queueItemId", "test-item");
    String base64Data = call.getString("base64Data", "");
    String fileName = call.getString("fileName", "status.jpg");
    String mimeType = call.getString("mimeType", "image/jpeg");
    String mediaName = call.getString("mediaName", "Product Status");
    String caption = call.getString("caption", "");
    String preference = call.getString("preference", "business");

    if (base64Data == null || base64Data.isEmpty()) {
      call.reject("Missing media data for direct-launch notification.");
      return;
    }

    try {
      File stagedFile = stageScheduledMediaFile(queueItemId, base64Data, fileName);
      int notifId = Math.abs(queueItemId.hashCode());
      if (notifId == 0) notifId = 9001;

      ScheduledLaunchReceiver.postDirectLaunchNotification(
          getContext(),
          queueItemId,
          stagedFile.getAbsolutePath(),
          mimeType,
          mediaName,
          caption,
          preference,
          notifId);

      JSObject ret = new JSObject();
      ret.put("posted", true);
      ret.put("notifId", notifId);
      call.resolve(ret);
    } catch (Exception e) {
      call.reject("Failed to post direct-launch notification: " + e.getMessage(), e);
    }
  }

  @PluginMethod
  public void cancelAllDirectNotifications(PluginCall call) {
    cancelAllExistingAlarms();
    pruneUnusedScheduledFiles(new HashSet<>());
    JSObject ret = new JSObject();
    ret.put("cancelled", true);
    call.resolve(ret);
  }

  @PluginMethod
  public void consumePendingLaunches(PluginCall call) {
    SharedPreferences prefs =
        getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    String raw = prefs.getString(KEY_PENDING_LAUNCHES, "[]");
    prefs.edit().putString(KEY_PENDING_LAUNCHES, "[]").apply();

    JSArray ids = new JSArray();
    try {
      JSONArray arr = new JSONArray(raw);
      for (int i = 0; i < arr.length(); i++) {
        ids.put(arr.getString(i));
      }
    } catch (Exception ignored) {
      // Ignore malformed stored launches
    }

    JSObject ret = new JSObject();
    ret.put("queueItemIds", ids);
    call.resolve(ret);
  }
}
