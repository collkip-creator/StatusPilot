import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Download,
  HardDrive,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  calculateStorageUsageBytes,
  exportMetadataBackup,
} from '../db/database';
import { UserProfile, WhatsAppAppPreference } from '../types/statuspilot';
import { formatBytes } from '../utils/media';
import {
  getConfiguredApiBaseUrl,
  setConfiguredApiBaseUrl,
  testBackendConnection,
} from '../utils/apiClient';
import {
  DirectLaunchNotificationStatus,
  getDirectLaunchNotificationStatus,
  requestNotificationPermission,
} from '../utils/notifications';
import {
  detectWhatsAppCapabilities,
  WhatsAppEnvironmentStatus,
} from '../utils/whatsappShare';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  userProfile: UserProfile;
  sampleCount: number;
  onUpdateUserProfile: (updater: (prev: UserProfile) => UserProfile) => Promise<void>;
  onDeleteSampleData: () => Promise<void>;
  onResetAllData: () => Promise<void>;
  onRestoreBackupJson: (jsonString: string) => Promise<void>;
  onRunOnboardingAgain: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userProfile,
  sampleCount,
  onUpdateUserProfile,
  onDeleteSampleData,
  onResetAllData,
  onRestoreBackupJson,
  onRunOnboardingAgain,
}) => {
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [storageInfo, setStorageInfo] = useState<{
    totalBytes: number;
    blobBytes: number;
    thumbnailBytes: number;
    itemCount: number;
  } | null>(null);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const [waStatus, setWaStatus] = useState<WhatsAppEnvironmentStatus | null>(null);
  const [notifStatus, setNotifStatus] = useState<DirectLaunchNotificationStatus | null>(null);
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState(() => getConfiguredApiBaseUrl());
  const [apiTestResult, setApiTestResult] = useState<{ ok: boolean; message: string } | null>(
    null,
  );
  const [testingApi, setTestingApi] = useState(false);

  useEffect(() => {
    calculateStorageUsageBytes().then(setStorageInfo).catch(() => {});
    detectWhatsAppCapabilities().then(setWaStatus).catch(() => {});
    getDirectLaunchNotificationStatus().then(setNotifStatus).catch(() => {});
  }, [sampleCount]);

  const handleExportBackup = async () => {
    const json = await exportMetadataBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `statuspilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    await onRestoreBackupJson(text);
    if (restoreInputRef.current) restoreInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Business Profile & WhatsApp Preference */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <h2 className="font-display text-base font-semibold text-slate-900">
          Business Profile &amp; WhatsApp Integration
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business Name
            </label>
            <input
              type="text"
              value={userProfile.businessName}
              onChange={(e) =>
                onUpdateUserProfile((u) => ({ ...u, businessName: e.target.value }))
              }
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Business Category
            </label>
            <input
              type="text"
              value={userProfile.businessCategory}
              onChange={(e) =>
                onUpdateUserProfile((u) => ({ ...u, businessCategory: e.target.value }))
              }
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Preferred WhatsApp Application
          </label>
          <div className="flex flex-wrap gap-3">
            {[
              { id: 'business', label: 'WhatsApp Business' },
              { id: 'messenger', label: 'WhatsApp Messenger' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateUserProfile((u) => ({
                    ...u,
                    whatsappPreference: opt.id as WhatsAppAppPreference,
                  }))
                }
                className={`px-4 py-2 rounded-lg text-xs font-medium border ${
                  userProfile.whatsappPreference === opt.id
                    ? 'bg-[#0B192C] text-white border-[#0B192C]'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            StatusPilot uses legitimate OS share sheets, native Android ACTION_SEND intents, and guided fallback flows. It never stores WhatsApp passwords or accesses unofficial APIs.
          </p>

          {waStatus && (
            <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900">
                Live Environment Detection
              </div>
              {waStatus.runtime === 'android_apk' ? (
                <div className="font-mono text-[11px] space-y-0.5">
                  <div>Runtime: Android APK (Native Share Active)</div>
                  <div>
                    WhatsApp Business:{' '}
                    {waStatus.businessInstalled ? 'Installed' : 'Not detected'}
                  </div>
                  <div>
                    WhatsApp Messenger:{' '}
                    {waStatus.messengerInstalled ? 'Installed' : 'Not detected'}
                  </div>
                </div>
              ) : (
                <div className="font-mono text-[11px] space-y-0.5">
                  <div>
                    Runtime:{' '}
                    {waStatus.runtime === 'mobile_web' ? 'Mobile Browser' : 'Desktop Browser'}
                  </div>
                  <div>
                    Web File Share:{' '}
                    {waStatus.webShareFilesSupported
                      ? 'Supported (Direct OS Share Sheet)'
                      : 'Guided Fallback (Auto-Download + Caption Copy + WhatsApp Link)'}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={onRunOnboardingAgain}
            className="text-xs font-medium text-teal-700 hover:underline"
          >
            Re-open First-Time Setup Wizard
          </button>
        </div>
      </section>

      {/* Install Mobile App / Offline PWA */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="space-y-2">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Mobile Installation &amp; Android Testing
          </h2>
          <p className="text-xs text-slate-600">
            Install StatusPilot as an offline-capable Progressive Web App directly on Android or iOS, or trigger the included GitHub Actions workflow to compile a debug Android APK.
          </p>
          <div className="pt-1">
            <PWAInstallButton variant="settings" />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <label className="block text-xs font-semibold text-slate-800">
            Hosted StatusPilot Server URL (Optional for Android APK AI features)
          </label>
          <p className="text-[11px] text-slate-500">
            The standalone Android APK runs locally without an embedded server. To use AI Image Analysis or AI Campaign Suggestions inside the APK, publish your StatusPilot web app and paste its HTTPS URL below.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={apiBaseUrlInput}
              onChange={(e) => setApiBaseUrlInput(e.target.value)}
              placeholder="https://your-published-statuspilot.run.app"
              className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-xs font-mono"
            />
            <button
              type="button"
              disabled={testingApi}
              onClick={async () => {
                setConfiguredApiBaseUrl(apiBaseUrlInput);
                setTestingApi(true);
                try {
                  const res = await testBackendConnection(apiBaseUrlInput);
                  setApiTestResult(res);
                } finally {
                  setTestingApi(false);
                }
              }}
              className="px-4 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs font-medium whitespace-nowrap disabled:opacity-50"
            >
              {testingApi ? 'Testing...' : 'Save & Test Connection'}
            </button>
          </div>
          {apiTestResult && (
            <div
              className={`text-xs rounded-lg p-2.5 border ${
                apiTestResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {apiTestResult.message}
            </div>
          )}
        </div>
      </section>

      {/* Notification Preferences */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-teal-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Notifications
            </h2>
          </div>

          <button
            type="button"
            onClick={async () => {
              const p = await requestNotificationPermission();
              setNotifPerm(p);
              getDirectLaunchNotificationStatus().then(setNotifStatus).catch(() => {});
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {notifStatus?.isNativeAndroid
              ? `Android Alerts: ${notifStatus.permissionGranted ? 'Granted' : 'Tap to Grant'}`
              : `Browser Permission: ${notifPerm}`}
          </button>
        </div>

        <p className="text-[11px] text-slate-500">
          Direct-launch Android notifications stage each scheduled media item locally and present a lock-screen / shade <strong className="text-slate-700">Post Next Status</strong> button that opens WhatsApp directly with your caption copied — even while StatusPilot is backgrounded.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {[
            { key: 'enabled', label: 'Enable StatusPilot alerts' },
            { key: 'nextItemReady', label: 'Next product ready for publishing' },
            { key: 'scheduleStarting', label: 'Publishing schedule starting' },
            { key: 'remainingDailyReminder', label: 'Remaining daily status reminders' },
            { key: 'emptyFolderAlert', label: 'Priority folder empty / fallback alerts' },
            { key: 'dailyTargetReached', label: 'Daily target reached confirmation' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50"
            >
              <input
                type="checkbox"
                checked={
                  userProfile.notificationPrefs[
                    item.key as keyof typeof userProfile.notificationPrefs
                  ]
                }
                onChange={(e) =>
                  onUpdateUserProfile((u) => ({
                    ...u,
                    notificationPrefs: {
                      ...u.notificationPrefs,
                      [item.key]: e.target.checked,
                    },
                  }))
                }
                className="h-4 w-4 accent-teal-600"
              />
              <span className="text-slate-800">{item.label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Local Storage, Backup & Privacy */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-teal-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Local Storage &amp; Data Control
          </h2>
        </div>

        {storageInfo && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Total Local Media</div>
              <div className="font-mono text-sm font-semibold text-slate-900 mt-0.5">
                {formatBytes(storageInfo.totalBytes)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Compressed Thumbnails</div>
              <div className="font-mono text-sm font-semibold text-slate-900 mt-0.5">
                {formatBytes(storageInfo.thumbnailBytes)}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Stored Media Files</div>
              <div className="font-mono text-sm font-semibold text-slate-900 mt-0.5">
                {storageInfo.itemCount} files
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportBackup}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-1.5 min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Schedule &amp; Catalog JSON</span>
          </button>

          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json"
            onChange={(e) => handleImportBackup(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-1.5 min-h-[40px]"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => setPrivacyModalOpen(true)}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-1.5 min-h-[40px]"
          >
            <Shield className="w-3.5 h-3.5 text-teal-700" />
            <span>Privacy Policy</span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          {sampleCount > 0 && (
            <button
              type="button"
              onClick={onDeleteSampleData}
              className="px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-medium flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Sample Items ({sampleCount})</span>
            </button>
          )}

          {!confirmErase ? (
            <button
              type="button"
              onClick={() => setConfirmErase(true)}
              className="px-4 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-medium flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete All Business Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-700 font-medium">
                Confirm permanent erasure?
              </span>
              <button
                type="button"
                onClick={async () => {
                  await onResetAllData();
                  setConfirmErase(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium"
              >
                Yes, Erase Everything
              </button>
              <button
                type="button"
                onClick={() => setConfirmErase(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Privacy Policy Modal */}
      {privacyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                StatusPilot Privacy &amp; Security Policy
              </h3>
              <button
                onClick={() => setPrivacyModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 text-xs text-slate-600 space-y-3 leading-relaxed">
              <p>
                <strong className="text-slate-900">Offline-First Storage:</strong> Your product media files, folders, schedules, and publication records are stored locally in your device&apos;s IndexedDB storage.
              </p>
              <p>
                <strong className="text-slate-900">No WhatsApp Credentials:</strong> StatusPilot never asks for, collects, or stores WhatsApp passwords or private account tokens. Publishing launches standard OS sharing workflows and relies on your explicit confirmation.
              </p>
              <p>
                <strong className="text-slate-900">Optional AI Processing:</strong> Visual classification and caption suggestions are strictly opt-in per item. Thumbnails are only transmitted to the server AI endpoint when you explicitly trigger analysis.
              </p>
              <p>
                <strong className="text-slate-900">Full Data Ownership:</strong> You can export your catalog backup or permanently erase all business data at any time from Settings.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
