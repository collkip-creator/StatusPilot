import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Film,
  Folder as FolderIcon,
  FolderPlus,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getMediaBlob } from '../db/database';
import {
  AIAnalysisSuggestion,
  AvailabilityStatus,
  Folder,
  MediaFolderAssociation,
  MediaItem,
  ProductPriority,
} from '../types/statuspilot';
import { formatBytes } from '../utils/media';

interface MediaLibraryViewProps {
  folders: Folder[];
  mediaItems: MediaItem[];
  associations: MediaFolderAssociation[];
  thumbnails: Record<string, string>;
  onOpenUpload: (defaultFolderId?: string | null) => void;
  onCreateFolder: (params: {
    name: string;
    parentFolderId?: string | null;
    dailyAllocation?: number;
  }) => Promise<Folder | null>;
  onUpdateFolder: (folder: Folder) => Promise<void>;
  onReorderFolders: (orderedIds: string[]) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onUpdateMediaItem: (item: MediaItem, folderIds?: string[]) => Promise<void>;
  onRemoveMediaFromFolder: (mediaItemId: string, folderId: string) => Promise<void>;
  onDeleteMediaPermanently: (mediaItemId: string) => Promise<void>;
  onAnalyzeWithAI: (item: MediaItem) => Promise<AIAnalysisSuggestion>;
  showCreateFolderInitial?: boolean;
  onDismissCreateFolderInitial?: () => void;
}

const AVAILABILITY_LABELS: Record<AvailabilityStatus, string> = {
  available: 'Available',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
  discontinued: 'Discontinued',
};

export const MediaLibraryView: React.FC<MediaLibraryViewProps> = ({
  folders,
  mediaItems,
  associations,
  thumbnails,
  onOpenUpload,
  onCreateFolder,
  onUpdateFolder,
  onReorderFolders,
  onDeleteFolder,
  onUpdateMediaItem,
  onRemoveMediaFromFolder,
  onDeleteMediaPermanently,
  onAnalyzeWithAI,
  showCreateFolderInitial,
  onDismissCreateFolderInitial,
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'video'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | AvailabilityStatus>('all');
  const [pageSize, setPageSize] = useState(24);

  // Folder Modal State
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderParentId, setFolderParentId] = useState<string>('');
  const [folderAllocInput, setFolderAllocInput] = useState(2);

  // Item Inspector Drawer State
  const [inspectedItem, setInspectedItem] = useState<MediaItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editTags, setEditTags] = useState('');
  const [editPriority, setEditPriority] = useState<ProductPriority>('normal');
  const [editTempBoost, setEditTempBoost] = useState(false);
  const [editStock, setEditStock] = useState<AvailabilityStatus>('available');
  const [editCooldown, setEditCooldown] = useState(5);
  const [editFolderIds, setEditFolderIds] = useState<string[]>([]);
  const [fullMediaUrl, setFullMediaUrl] = useState<string | null>(null);

  // AI Suggestion State (requires explicit user approval)
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<AIAnalysisSuggestion | null>(null);

  useEffect(() => {
    if (showCreateFolderInitial) {
      openNewFolderModal();
      onDismissCreateFolderInitial?.();
    }
  }, [showCreateFolderInitial, onDismissCreateFolderInitial]);

  useEffect(() => {
    if (!inspectedItem) {
      setFullMediaUrl(null);
      setAiSuggestion(null);
      setAiError(null);
      return;
    }

    setEditName(inspectedItem.name);
    setEditPrice(inspectedItem.price);
    setEditDescription(inspectedItem.description);
    setEditCaption(inspectedItem.caption);
    setEditTags(inspectedItem.tags.join(', '));
    setEditPriority(inspectedItem.priority);
    setEditTempBoost(
      Boolean(
        inspectedItem.temporaryPriorityUntil &&
          inspectedItem.temporaryPriorityUntil > Date.now(),
      ),
    );
    setEditStock(inspectedItem.availabilityStatus);
    setEditCooldown(inspectedItem.cooldownDays);
    setEditFolderIds(
      associations
        .filter((a) => a.mediaItemId === inspectedItem.id)
        .map((a) => a.folderId),
    );

    let url: string | null = null;
    getMediaBlob(inspectedItem.id).then((rec) => {
      if (rec?.blob) {
        url = URL.createObjectURL(rec.blob);
        setFullMediaUrl(url);
      }
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [inspectedItem, associations]);

  const openNewFolderModal = (parentId: string | null = null) => {
    setEditingFolder(null);
    setFolderNameInput('');
    setFolderParentId(parentId ?? '');
    setFolderAllocInput(2);
    setFolderModalOpen(true);
  };

  const openEditFolderModal = (folder: Folder) => {
    setEditingFolder(folder);
    setFolderNameInput(folder.name);
    setFolderParentId(folder.parentFolderId ?? '');
    setFolderAllocInput(folder.dailyAllocation);
    setFolderModalOpen(true);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderNameInput.trim()) return;
    if (editingFolder) {
      await onUpdateFolder({
        ...editingFolder,
        name: folderNameInput.trim(),
        parentFolderId:
          folderParentId && folderParentId !== editingFolder.id ? folderParentId : null,
        dailyAllocation: Math.max(0, folderAllocInput),
      });
    } else {
      await onCreateFolder({
        name: folderNameInput.trim(),
        parentFolderId: folderParentId || null,
        dailyAllocation: Math.max(0, folderAllocInput),
      });
    }
    setFolderModalOpen(false);
  };

  const moveFolderPriority = async (folderId: string, direction: -1 | 1) => {
    const idx = folders.findIndex((f) => f.id === folderId);
    if (idx === -1) return;
    const swapIdx = idx + direction;
    if (swapIdx < 0 || swapIdx >= folders.length) return;
    const ids = folders.map((f) => f.id);
    const [removed] = ids.splice(idx, 1);
    ids.splice(swapIdx, 0, removed);
    await onReorderFolders(ids);
  };

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of associations) {
      counts[a.folderId] = (counts[a.folderId] ?? 0) + 1;
    }
    return counts;
  }, [associations]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const folderMemberSet =
      selectedFolderId === 'all'
        ? null
        : new Set(
            associations
              .filter((a) => a.folderId === selectedFolderId)
              .map((a) => a.mediaItemId),
          );

    return mediaItems.filter((item) => {
      if (folderMemberSet && !folderMemberSet.has(item.id)) return false;
      if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
      if (stockFilter !== 'all' && item.availabilityStatus !== stockFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.description} ${item.caption} ${item.tags.join(' ')} ${item.fileName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mediaItems, associations, selectedFolderId, typeFilter, stockFilter, searchQuery]);

  const visibleItems = filteredItems.slice(0, pageSize);

  const handleSaveInspectedItem = async () => {
    if (!inspectedItem) return;
    const updated: MediaItem = {
      ...inspectedItem,
      name: editName.trim() || inspectedItem.fileName,
      price: editPrice.trim(),
      description: editDescription.trim(),
      caption: editCaption.trim(),
      tags: editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      priority: editPriority,
      temporaryPriorityUntil: editTempBoost ? Date.now() + 24 * 60 * 60 * 1000 : null,
      availabilityStatus: editStock,
      cooldownDays: Math.max(0, editCooldown),
    };
    await onUpdateMediaItem(updated, editFolderIds);
    setInspectedItem(null);
  };

  const handleRequestAI = async () => {
    if (!inspectedItem) return;
    setAiLoading(true);
    setAiError(null);
    setAiSuggestion(null);
    try {
      const suggestion = await onAnalyzeWithAI(inspectedItem);
      setAiSuggestion(suggestion);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApproveAISuggestion = async () => {
    if (!aiSuggestion) return;
    setEditName(aiSuggestion.productName);
    setEditDescription(aiSuggestion.description);
    setEditCaption(aiSuggestion.suggestedCaption);
    setEditTags(aiSuggestion.tags.join(', '));

    const match = folders.find(
      (f) => f.name.toLowerCase() === aiSuggestion.suggestedFolder.toLowerCase(),
    );
    if (match && !editFolderIds.includes(match.id)) {
      setEditFolderIds((prev) => [...prev, match.id]);
    } else if (!match && aiSuggestion.suggestedFolder.trim()) {
      const created = await onCreateFolder({
        name: aiSuggestion.suggestedFolder.trim(),
        dailyAllocation: 2,
      });
      if (created) {
        setEditFolderIds((prev) => [...prev, created.id]);
      }
    }
    setAiSuggestion(null);
  };

  const selectedFolderObj =
    selectedFolderId === 'all'
      ? null
      : folders.find((f) => f.id === selectedFolderId) ?? null;

  // Build hierarchical folder order for clean indentation
  const orderedFolders = useMemo(() => {
    const roots = folders.filter((f) => !f.parentFolderId);
    const childrenMap = new Map<string, Folder[]>();
    for (const f of folders) {
      if (f.parentFolderId) {
        const list = childrenMap.get(f.parentFolderId) ?? [];
        list.push(f);
        childrenMap.set(f.parentFolderId, list);
      }
    }
    const result: Array<{ folder: Folder; depth: number }> = [];
    const walk = (f: Folder, depth: number) => {
      result.push({ folder: f, depth });
      for (const child of childrenMap.get(f.id) ?? []) {
        walk(child, depth + 1);
      }
    };
    for (const r of roots) walk(r, 0);
    // Catch any orphans
    const visited = new Set(result.map((r) => r.folder.id));
    for (const f of folders) {
      if (!visited.has(f.id)) result.push({ folder: f, depth: 0 });
    }
    return result;
  }, [folders]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Folder Tree & Priority Controls */}
      <aside className="lg:col-span-4 xl:col-span-3 bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Product Folders
          </h2>
          <button
            onClick={() => openNewFolderModal()}
            className="px-2.5 py-1.5 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800 flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
          <button
            onClick={() => setSelectedFolderId('all')}
            className={`w-full px-4 py-3 text-left flex items-center justify-between text-sm transition-colors ${
              selectedFolderId === 'all'
                ? 'bg-teal-50/70 text-teal-950 font-semibold'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span>All Library Media</span>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {mediaItems.length}
            </span>
          </button>

          {orderedFolders.map(({ folder, depth }) => {
            const isSelected = selectedFolderId === folder.id;
            const count = folderCounts[folder.id] ?? 0;
            return (
              <div
                key={folder.id}
                className={`px-3 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                  isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                }`}
                style={{ paddingLeft: `${12 + depth * 16}px` }}
              >
                <button
                  onClick={() => setSelectedFolderId(folder.id)}
                  className="flex-1 min-w-0 text-left flex items-center gap-2.5 py-1"
                >
                  <FolderIcon
                    className={`w-4 h-4 shrink-0 ${
                      folder.isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-sm truncate ${
                        isSelected ? 'font-semibold text-teal-950' : 'text-slate-800'
                      } ${!folder.isActive ? 'line-through text-slate-400' : ''}`}
                    >
                      {folder.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      P{folder.priority} · {folder.dailyAllocation}/day · {count} items
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    onClick={() => moveFolderPriority(folder.id, -1)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded"
                    title="Move priority up"
                    aria-label={`Move ${folder.name} up`}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => moveFolderPriority(folder.id, 1)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded"
                    title="Move priority down"
                    aria-label={`Move ${folder.name} down`}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => openEditFolderModal(folder)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded"
                    title="Edit folder"
                    aria-label={`Edit ${folder.name}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Column: Search, Filters & Media Grid */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-4">
        {/* Toolbar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                {selectedFolderObj ? selectedFolderObj.name : 'All Advertising Media'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedFolderObj
                  ? `Priority ${selectedFolderObj.priority} · Daily allocation ${selectedFolderObj.dailyAllocation} · ${selectedFolderObj.isActive ? 'Active' : 'Disabled'}`
                  : `${filteredItems.length} item(s) matching filters`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedFolderObj && (
                <>
                  <button
                    onClick={() =>
                      onUpdateFolder({
                        ...selectedFolderObj,
                        isActive: !selectedFolderObj.isActive,
                      })
                    }
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {selectedFolderObj.isActive ? 'Disable Folder' : 'Enable Folder'}
                  </button>
                  <button
                    onClick={() => openNewFolderModal(selectedFolderObj.id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    <span>Subfolder</span>
                  </button>
                </>
              )}
              <button
                onClick={() =>
                  onOpenUpload(selectedFolderId === 'all' ? null : selectedFolderId)
                }
                className="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium flex items-center gap-1.5 min-h-[38px]"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Add Media Here</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-3 pt-2 border-t border-slate-100">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, captions, or tags..."
                className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'all' | 'image' | 'video')}
                className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
              >
                <option value="all">All Formats</option>
                <option value="image">Pictures Only</option>
                <option value="video">Videos Only</option>
              </select>

              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as 'all' | AvailabilityStatus)}
                className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-medium bg-white"
              >
                <option value="all">All Stock States</option>
                <option value="available">Available</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
                <option value="discontinued">Discontinued</option>
              </select>
            </div>
          </div>
        </div>

        {/* Media Grid */}
        {visibleItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              {mediaItems.length === 0
                ? 'Your advertising library is empty. Upload your first products to get started.'
                : 'No products match the selected folder or search filter.'}
            </p>
            <button
              onClick={() =>
                onOpenUpload(selectedFolderId === 'all' ? null : selectedFolderId)
              }
              className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800"
            >
              Upload Media
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleItems.map((item) => {
                const thumb = thumbnails[item.id];
                const memberFolderNames = associations
                  .filter((a) => a.mediaItemId === item.id)
                  .map((a) => folders.find((f) => f.id === a.folderId)?.name)
                  .filter(Boolean);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setInspectedItem(item)}
                    className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden transition-colors flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100 relative overflow-hidden">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          {item.mediaType === 'video' ? (
                            <Film className="w-8 h-8" />
                          ) : (
                            <ImageIcon className="w-8 h-8" />
                          )}
                        </div>
                      )}
                      {item.mediaType === 'video' && (
                        <div className="absolute bottom-2 right-2 bg-slate-900/80 text-white text-[11px] font-mono px-2 py-0.5 rounded">
                          VIDEO
                        </div>
                      )}
                    </div>

                    <div className="p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 truncate">
                            {item.name}
                          </h3>
                          {item.price && (
                            <span className="font-mono text-xs font-semibold text-teal-700 shrink-0">
                              {item.price}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 truncate mt-0.5">
                          {memberFolderNames.length > 0
                            ? memberFolderNames.join(', ')
                            : 'Unassigned'}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                        <span
                          className={
                            item.availabilityStatus === 'out_of_stock' ||
                            item.availabilityStatus === 'discontinued'
                              ? 'text-red-700 font-medium'
                              : item.availabilityStatus === 'low_stock'
                                ? 'text-amber-700 font-medium'
                                : 'text-emerald-700 font-medium'
                          }
                        >
                          {AVAILABILITY_LABELS[item.availabilityStatus]}
                        </span>
                        <span className="font-mono tabular-nums">
                          {item.publicationCount} posted · {item.priority}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {filteredItems.length > pageSize && (
              <div className="text-center pt-2">
                <button
                  onClick={() => setPageSize((p) => p + 24)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Show More ({filteredItems.length - pageSize} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Folder Create / Edit Modal */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveFolder}
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {editingFolder ? 'Edit Folder' : 'Create Folder'}
              </h3>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Folder Name
                </label>
                <input
                  type="text"
                  required
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  placeholder="e.g. Trousers, Cosmetics, Electronics"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Parent Folder (optional for subfolder)
                </label>
                <select
                  value={folderParentId}
                  onChange={(e) => setFolderParentId(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="">Top-Level Folder</option>
                  {folders
                    .filter((f) => f.id !== editingFolder?.id)
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Daily Queue Allocation
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={folderAllocInput}
                  onChange={(e) => setFolderAllocInput(Number(e.target.value) || 0)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              {editingFolder ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteFolder(editingFolder.id);
                    if (selectedFolderId === editingFolder.id) setSelectedFolderId('all');
                    setFolderModalOpen(false);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Folder</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFolderModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800"
                >
                  Save Folder
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Product / Media Inspector Drawer */}
      {inspectedItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-xl bg-white h-full flex flex-col border-l border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold text-slate-900 truncate">
                  {inspectedItem.name}
                </h3>
                <div className="text-xs text-slate-500 font-mono mt-0.5">
                  {formatBytes(inspectedItem.fileSize)} · {inspectedItem.publicationCount} posted
                </div>
              </div>
              <button
                onClick={() => setInspectedItem(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Close inspector"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Preview */}
              <div className="aspect-[16/10] w-full rounded-xl bg-slate-100 border border-slate-200 overflow-hidden">
                {fullMediaUrl ? (
                  inspectedItem.mediaType === 'video' ? (
                    <video src={fullMediaUrl} controls className="w-full h-full object-contain bg-black" />
                  ) : (
                    <img
                      src={fullMediaUrl}
                      alt={inspectedItem.name}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  )
                ) : thumbnails[inspectedItem.id] ? (
                  <img
                    src={thumbnails[inspectedItem.id]}
                    alt={inspectedItem.name}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : null}
              </div>

              {/* Optional Gemini AI Assistant */}
              {inspectedItem.mediaType === 'image' && (
                <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/70 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                        <span>AI Merchandising Assistant (Optional)</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Suggests folder classification, product name, description, and WhatsApp caption. Nothing is applied without your approval.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={handleRequestAI}
                      className="px-3 py-1.5 rounded-lg bg-[#0B192C] text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      {aiLoading ? 'Analyzing...' : 'Analyze Image'}
                    </button>
                  </div>

                  {aiError && (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5 flex items-center justify-between gap-3">
                      <span>{aiError}</span>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={handleRequestAI}
                        className="px-2.5 py-1 rounded bg-red-700 text-white font-medium hover:bg-red-800 shrink-0 disabled:opacity-50"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {aiSuggestion && (
                    <div className="bg-white border border-teal-200 rounded-lg p-3.5 space-y-2 text-xs">
                      <div className="font-semibold text-teal-900">
                        Suggested Updates — Review Before Applying
                      </div>
                      <div>
                        <span className="text-slate-500">Folder:</span>{' '}
                        <strong className="text-slate-900">{aiSuggestion.suggestedFolder}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Product:</span>{' '}
                        <strong className="text-slate-900">{aiSuggestion.productName}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Description:</span>{' '}
                        {aiSuggestion.description}
                      </div>
                      <div>
                        <span className="text-slate-500">Status Caption:</span>{' '}
                        {aiSuggestion.suggestedCaption}
                      </div>
                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={handleApproveAISuggestion}
                          className="px-3 py-1.5 rounded-lg bg-teal-600 text-white font-medium hover:bg-teal-700 flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve &amp; Fill Fields</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiSuggestion(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Product Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Price
                  </label>
                  <input
                    type="text"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    placeholder="$49"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Product Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Promotional WhatsApp Status Caption
                </label>
                <textarea
                  rows={2}
                  value={editCaption}
                  onChange={(e) => setEditCaption(e.target.value)}
                  placeholder="Optional custom status caption..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Priority
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as ProductPriority)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Stock Availability
                  </label>
                  <select
                    value={editStock}
                    onChange={(e) => setEditStock(e.target.value as AvailabilityStatus)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                  >
                    <option value="available">Available</option>
                    <option value="low_stock">Low Stock</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="discontinued">Discontinued</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cooldown (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={90}
                    value={editCooldown}
                    onChange={(e) => setEditCooldown(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editTempBoost}
                  onChange={(e) => setEditTempBoost(e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                <span>Give temporary 24-hour priority boost in rotation engine</span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={editTags}
                  onChange={(e) => setEditTags(e.target.value)}
                  placeholder="denim, sale, summer"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              {/* Multi-Folder Membership */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Folder Associations (No file duplication)
                </label>
                <div className="flex flex-wrap gap-2">
                  {folders.map((f) => {
                    const active = editFolderIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setEditFolderIds((prev) =>
                            prev.includes(f.id)
                              ? prev.filter((id) => id !== f.id)
                              : [...prev, f.id],
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-[#0B192C] text-white border-[#0B192C]'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {f.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {selectedFolderObj && editFolderIds.includes(selectedFolderObj.id) && (
                  <button
                    type="button"
                    onClick={async () => {
                      await onRemoveMediaFromFolder(inspectedItem.id, selectedFolderObj.id);
                      setInspectedItem(null);
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-white"
                  >
                    Remove from {selectedFolderObj.name}
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteMediaPermanently(inspectedItem.id);
                    setInspectedItem(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete File</span>
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInspectedItem(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 bg-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveInspectedItem}
                  className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700"
                >
                  Save Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
