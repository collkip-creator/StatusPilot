package com.statuspilot.app;

import android.Manifest;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

public class ScheduledLaunchReceiver extends BroadcastReceiver {

  @Override
  public void onReceive(Context context, Intent intent) {
    if (intent == null) return;

    String queueItemId = intent.getStringExtra("queueItemId");
    String filePath = intent.getStringExtra("filePath");
    String mimeType = intent.getStringExtra("mimeType");
    String mediaName = intent.getStringExtra("mediaName");
    String caption = intent.getStringExtra("caption");
    String preference = intent.getStringExtra("preference");
    int notifId = intent.getIntExtra("notifId", 9001);

    if (queueItemId == null || filePath == null) return;

    postDirectLaunchNotification(
        context,
        queueItemId,
        filePath,
        mimeType != null ? mimeType : "image/jpeg",
        mediaName != null ? mediaName : "Product Status",
        caption != null ? caption : "",
        preference != null ? preference : "business",
        notifId);
  }

  public static void postDirectLaunchNotification(
      Context context,
      String queueItemId,
      String filePath,
      String mimeType,
      String mediaName,
      String caption,
      String preference,
      int notifId) {

    DirectLaunchNotificationsPlugin.ensureNotificationChannel(context);

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
        && ActivityCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
      return;
    }

    int piFlags =
        PendingIntent.FLAG_UPDATE_CURRENT
            | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M ? PendingIntent.FLAG_IMMUTABLE : 0);

    // Direct Activity PendingIntent avoids Android 12+ notification trampoline restrictions
    Intent directLaunchIntent = new Intent(context, DirectShareActivity.class);
    directLaunchIntent.setFlags(
        Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    directLaunchIntent.putExtra("queueItemId", queueItemId);
    directLaunchIntent.putExtra("filePath", filePath);
    directLaunchIntent.putExtra("mimeType", mimeType);
    directLaunchIntent.putExtra("mediaName", mediaName);
    directLaunchIntent.putExtra("caption", caption);
    directLaunchIntent.putExtra("preference", preference);
    directLaunchIntent.putExtra("notifId", notifId);

    PendingIntent directSharePendingIntent =
        PendingIntent.getActivity(context, notifId, directLaunchIntent, piFlags);

    Intent openAppIntent = new Intent(context, MainActivity.class);
    openAppIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    PendingIntent openAppPendingIntent =
        PendingIntent.getActivity(context, notifId + 50000, openAppIntent, piFlags);

    String targetAppLabel =
        "business".equals(preference) ? "WhatsApp Business" : "WhatsApp";

    NotificationCompat.Builder builder =
        new NotificationCompat.Builder(context, DirectLaunchNotificationsPlugin.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_send)
            .setContentTitle("Ready to Post: " + mediaName)
            .setContentText(
                "Tap to open directly in " + targetAppLabel + " with caption loaded.")
            .setStyle(
                new NotificationCompat.BigTextStyle()
                    .bigText(
                        "Tap \"Post Next Status\" to jump straight into "
                            + targetAppLabel
                            + " with media & caption ready."))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(directSharePendingIntent)
            .addAction(
                android.R.drawable.ic_menu_send,
                "Post Next Status",
                directSharePendingIntent)
            .addAction(
                android.R.drawable.ic_menu_agenda,
                "Open Queue",
                openAppPendingIntent);

    try {
      NotificationManagerCompat.from(context).notify(notifId, builder.build());
    } catch (SecurityException ignored) {
      // Permission revoked after scheduling
    }
  }
}
