import React, { useRef, useState } from 'react';
import { AlertTriangle, Camera, Check, ImagePlus, Upload, X } from 'lucide-react';
import { DuplicateCandidate, UploadResult } from '../hooks/useStatusPilotStore';
import { Folder } from '../types/statuspilot';
import { formatBytes } from '../utils/media';

interface MediaUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  folders: Folder[];
  defaultFolderId?: string | null;
  onUploadFiles: (files: File[], folderIds: string[]) => Promise<UploadResult>;
  onRetainDuplicate: (cand: DuplicateCandidate) => Promise<UploadResult>;
  onCompleteUpload: (addedCount: number) => void;
}

export const MediaUploadModal: React.FC<MediaUploadModalProps> = ({
  isOpen,
  onClose,
  folders,
  defaultFolderId,
  onUploadFiles,
  onRetainDuplicate,
  onCompleteUpload,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [selectedFolderIds, setSelectedFolderIds] = useState<string[]>(() =>
    defaultFolderId ? [defaultFolderId] : folders[0] ? [folders[0].id] : [],
  );
  const [uploading, setUploading] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [addedCount, setAddedCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggleFolder = (id: string) => {
    setSelectedFolderIds((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id],
    );
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const files = Array.from(fileList);
      const targetIds =
        selectedFolderIds.length > 0
          ? selectedFolderIds
          : folders[0]
            ? [folders[0].id]
            : [];
      const result = await onUploadFiles(files, targetIds);
      setAddedCount((c) => c + result.addedItems.length);
      if (result.duplicates.length > 0) {
        setDuplicates((prev) => [...prev, ...result.duplicates]);
      } else {
        onCompleteUpload(result.addedItems.length);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process selected media.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const handleDuplicateDecision = async (index: number, retain: boolean) => {
    const cand = duplicates[index];
    if (!cand) return;
    if (retain) {
      setUploading(true);
      await onRetainDuplicate(cand);
      setAddedCount((c) => c + 1);
      setUploading(false);
    }
    const remaining = duplicates.filter((_, i) => i !== index);
    setDuplicates(remaining);
    if (remaining.length === 0) {
      onCompleteUpload(addedCount + (retain ? 1 : 0));
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Upload Advertising Media
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close upload modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {duplicates.length === 0 ? (
            <>
              {/* Target Folder Assignment */}
              <div>
                <div className="text-sm font-medium text-slate-800 mb-2">
                  Assign to Folder(s)
                </div>
                <p className="text-xs text-slate-500 mb-3">
                  One media item can belong to multiple marketing collections without duplicating the stored file.
                </p>
                {folders.length === 0 ? (
                  <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
                    No folders found yet. Files will be stored in your uncategorized library.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {folders.map((f) => {
                      const active = selectedFolderIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleFolder(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            active
                              ? 'bg-[#0B192C] text-white border-[#0B192C]'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 inline mr-1" />}
                          {f.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Hidden file inputs */}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*"
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*,video/*"
                capture="environment"
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />

              {/* Dropzone / Action Buttons */}
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-6 text-center bg-slate-50/70 space-y-4">
                <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
                  <ImagePlus className="w-6 h-6" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Select multiple photos or videos
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Compressed thumbnails and SHA-256 duplicate checks run locally before saving.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-lg bg-[#0B192C] hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{uploading ? 'Processing Media...' : 'Choose Photos / Videos'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-60"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture with Camera</span>
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}
            </>
          ) : (
            /* Duplicate Detection Prompt */
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-amber-950">
                    Duplicate media detected ({duplicates.length} remaining)
                  </div>
                  <p className="text-xs text-amber-800 mt-1">
                    This file matches an existing item in your library via SHA-256 hash. Choose whether to discard the duplicate or retain a separate copy.
                  </p>
                </div>
              </div>

              {duplicates[0] && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-center gap-4">
                    {duplicates[0].thumbnailDataUrl ? (
                      <img
                        src={duplicates[0].thumbnailDataUrl}
                        alt={duplicates[0].file.name}
                        className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-200" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {duplicates[0].file.name}
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        {formatBytes(duplicates[0].file.size)} · Matches &quot;{duplicates[0].existingItem.name}&quot;
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => handleDuplicateDecision(0, false)}
                      className="flex-1 py-2.5 px-4 rounded-lg bg-[#0B192C] text-white text-sm font-medium hover:bg-slate-800"
                    >
                      Discard Duplicate
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => handleDuplicateDecision(0, true)}
                      className="flex-1 py-2.5 px-4 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                    >
                      Retain Both
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
