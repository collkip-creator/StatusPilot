import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, FolderPlus, Smartphone, Sparkles } from 'lucide-react';
import { WhatsAppAppPreference } from '../types/statuspilot';

interface OnboardingWizardProps {
  onComplete: (params: {
    businessName: string;
    businessCategory: string;
    whatsappPreference: WhatsAppAppPreference;
    dailyLimit: number;
    startTime: string;
    endTime: string;
    folderNames: string[];
    loadSamples: boolean;
  }) => Promise<void>;
  onSkip: () => void;
}

const BUSINESS_CATEGORIES = [
  'Fashion & Apparel',
  'Footwear & Accessories',
  'Electronics & Gadgets',
  'Cosmetics & Beauty',
  'Home & Furniture',
  'Wholesale & General Retail',
];

const SUGGESTED_FOLDERS = [
  'Priority Products',
  'New Arrivals',
  'Bestsellers',
  'Discounts and Offers',
  'Trousers',
  'Dresses',
  'Shoes',
  'Electronics',
  'Clearance',
  'General Products',
];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState(1);
  const [businessName, setBusinessName] = useState('');
  const [businessCategory, setBusinessCategory] = useState('Fashion & Apparel');
  const [whatsappPreference, setWhatsappPreference] =
    useState<WhatsAppAppPreference>('business');
  const [dailyLimit, setDailyLimit] = useState(10);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('18:00');
  const [selectedFolders, setSelectedFolders] = useState<string[]>([
    'Priority Products',
    'New Arrivals',
    'Bestsellers',
    'Discounts and Offers',
    'General Products',
  ]);
  const [customFolderInput, setCustomFolderInput] = useState('');
  const [loadSamples, setLoadSamples] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const toggleFolder = (name: string) => {
    setSelectedFolders((prev) =>
      prev.includes(name) ? prev.filter((f) => f !== name) : [...prev, name],
    );
  };

  const addCustomFolder = () => {
    const clean = customFolderInput.trim();
    if (!clean) return;
    if (!selectedFolders.includes(clean)) {
      setSelectedFolders((prev) => [...prev, clean]);
    }
    setCustomFolderInput('');
  };

  const handleFinish = async () => {
    setSubmitting(true);
    try {
      await onComplete({
        businessName: businessName.trim() || 'My Retail Store',
        businessCategory,
        whatsappPreference,
        dailyLimit,
        startTime,
        endTime,
        folderNames: selectedFolders,
        loadSamples,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Top Navy Banner */}
        <div className="bg-[#0B192C] text-white px-6 py-6 sm:px-8">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-display text-xl font-bold tracking-tight">
                StatusPilot Setup
              </div>
              <p className="text-sm text-slate-300 mt-1">
                Configure your daily WhatsApp Status publishing assistant in under a minute.
              </p>
            </div>
            <button
              onClick={onSkip}
              className="text-xs font-medium text-slate-300 hover:text-white underline underline-offset-4 whitespace-nowrap shrink-0 py-2 px-2"
            >
              Skip setup
            </button>
          </div>

          <div className="mt-5 flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  idx <= step ? 'bg-teal-400' : 'bg-white/15'
                }`}
              />
            ))}
          </div>
          <div className="mt-2 text-xs text-slate-300 font-mono tabular-nums">
            Step {step} of 5
          </div>
        </div>

        {/* Step Content */}
        <div className="p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Welcome &amp; Business Profile
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  All product media, folders, and schedules are stored offline on this device.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Business Name
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Urban Thread Boutique"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Business Category
                  </label>
                  <select
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {BUSINESS_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Preferred WhatsApp Application
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Select which WhatsApp app you primarily publish statuses from. StatusPilot always requires your final confirmation before marking an item published.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setWhatsappPreference('business')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    whatsappPreference === 'business'
                      ? 'border-teal-600 bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Smartphone className="w-5 h-5 text-teal-700" />
                    {whatsappPreference === 'business' && (
                      <Check className="w-4 h-4 text-teal-700" />
                    )}
                  </div>
                  <div className="font-semibold text-sm text-slate-900 mt-3">
                    WhatsApp Business
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Recommended for commercial catalogs and product inquiries.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setWhatsappPreference('messenger')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    whatsappPreference === 'messenger'
                      ? 'border-teal-600 bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Smartphone className="w-5 h-5 text-slate-700" />
                    {whatsappPreference === 'messenger' && (
                      <Check className="w-4 h-4 text-teal-700" />
                    )}
                  </div>
                  <div className="font-semibold text-sm text-slate-900 mt-3">
                    WhatsApp Messenger
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Standard personal WhatsApp account status publishing.
                  </p>
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Daily Publishing Limit &amp; Hours
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  StatusPilot enforces your daily ceiling and spaces posts across your operating window.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  Daily Status Limit
                </label>
                <div className="flex flex-wrap gap-2">
                  {[5, 10, 15, 20].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setDailyLimit(num)}
                      className={`px-4 py-2 rounded-lg text-sm font-mono font-medium border transition-colors ${
                        dailyLimit === num
                          ? 'bg-[#0B192C] text-white border-[#0B192C]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {num} / day
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={dailyLimit}
                    onChange={(e) =>
                      setDailyLimit(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                    }
                    className="w-24 px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums"
                    aria-label="Custom daily limit"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Initial Product Folders
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Select starter folders or add your own product categories. You can customize priorities and daily allocations later.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {SUGGESTED_FOLDERS.map((folder) => {
                  const selected = selectedFolders.includes(folder);
                  return (
                    <button
                      key={folder}
                      type="button"
                      onClick={() => toggleFolder(folder)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                        selected
                          ? 'bg-teal-50 border-teal-600 text-teal-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {folder}
                    </button>
                  );
                })}
                {selectedFolders
                  .filter((f) => !SUGGESTED_FOLDERS.includes(f))
                  .map((custom) => (
                    <button
                      key={custom}
                      type="button"
                      onClick={() => toggleFolder(custom)}
                      className="px-3 py-2 rounded-lg text-xs font-medium border bg-teal-50 border-teal-600 text-teal-900"
                    >
                      ✓ {custom}
                    </button>
                  ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customFolderInput}
                  onChange={(e) => setCustomFolderInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addCustomFolder()}
                  placeholder="Add custom folder (e.g. Handbags)"
                  className="flex-1 px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <button
                  type="button"
                  onClick={addCustomFolder}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Initialize Library &amp; First Queue
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Start with an empty workspace to upload your own photos/videos, or include a deletable 4-item retail catalog to test priority rotation right away.
                </p>
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={loadSamples}
                  onChange={(e) => setLoadSamples(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-teal-600"
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-teal-700" />
                    <span>Load sample retail catalog (4 products)</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    Includes studio product photos across Trousers, Shoes, Dresses, and Priority Products. You can delete them anytime from Settings or Media Library.
                  </p>
                </div>
              </label>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 space-y-1">
                <div>
                  Business: <strong className="text-slate-900">{businessName || 'My Retail Store'}</strong> · {businessCategory}
                </div>
                <div>
                  Daily limit: <strong className="text-slate-900 font-mono">{dailyLimit} statuses</strong> · Window {startTime}–{endTime}
                </div>
                <div>
                  Starter folders: <strong className="text-slate-900 font-mono">{selectedFolders.length}</strong>
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              disabled={step === 1}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-40 flex items-center gap-1.5 min-h-[42px]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            {step < 5 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-5 py-2.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center gap-2 min-h-[42px]"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium flex items-center gap-2 min-h-[42px] disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>{submitting ? 'Building Queue...' : 'Launch Dashboard'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
