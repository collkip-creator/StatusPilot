import React from 'react';
import {
  BarChart3,
  CalendarClock,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  Settings,
  Upload,
} from 'lucide-react';
import { NavSection } from '../types/statuspilot';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  businessName: string;
  pendingCount: number;
  isOffline: boolean;
  onQuickUpload: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'library', label: 'Media Library', shortLabel: 'Library', icon: FolderKanban },
  { id: 'queue', label: 'Publishing Queue', shortLabel: 'Queue', icon: ListChecks },
  { id: 'schedule', label: 'Schedule & Rules', shortLabel: 'Schedule', icon: CalendarClock },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeSection,
  onSelectSection,
  businessName,
  pendingCount,
  isOffline,
  onQuickUpload,
  children,
}) => {
  const activeMeta = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0B192C] text-slate-100 border-r border-slate-800/80 z-30">
        <div className="h-16 px-6 flex items-center border-b border-white/10">
          <button
            onClick={() => onSelectSection('dashboard')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded"
          >
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              StatusPilot
            </span>
          </button>
        </div>

        <div className="px-6 py-4 border-b border-white/10">
          <div className="text-xs text-slate-400">Workspace</div>
          <div className="text-sm font-semibold text-white truncate mt-0.5">
            {businessName || 'Retail Workspace'}
          </div>
          {isOffline && (
            <div className="text-xs text-amber-300 mt-1">
              Offline mode · Local storage active
            </div>
          )}
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[42px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                  isActive
                    ? 'bg-teal-600/20 text-teal-300'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'queue' && pendingCount > 0 && (
                  <span className="font-mono text-xs tabular-nums text-teal-300">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2">
          <PWAInstallButton variant="sidebar" />
          <button
            onClick={onQuickUpload}
            className="w-full py-2.5 px-4 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Media</span>
          </button>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Clean 1-Row Top Bar (<= 56px mobile, 64px desktop) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-bold text-[#0B192C] whitespace-nowrap shrink-0">
              StatusPilot
            </span>
            <span className="lg:hidden text-slate-300" aria-hidden="true">
              /
            </span>
            <h1 className="font-display text-sm lg:text-base font-semibold text-slate-900 truncate">
              {activeMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isOffline && (
              <span className="hidden sm:inline text-xs font-medium text-amber-700 whitespace-nowrap">
                Offline Ready
              </span>
            )}
            <button
              onClick={onQuickUpload}
              className="px-3.5 py-2 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-xs lg:text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Upload className="w-4 h-4" />
              <span>Upload Media</span>
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (6 primary sections, <= 64px) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        aria-label="Mobile Navigation"
      >
        <div className="grid grid-cols-6 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectSection(item.id)}
                className={`relative flex flex-col items-center justify-center min-h-[44px] px-1 transition-colors focus-visible:outline-none ${
                  isActive ? 'text-teal-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium mt-1 truncate max-w-full">
                  {item.shortLabel}
                </span>
                {item.id === 'queue' && pendingCount > 0 && (
                  <span className="absolute top-1.5 right-2 font-mono text-[10px] font-semibold text-teal-700 tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
