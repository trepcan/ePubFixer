import React, { useRef, useState } from 'react';
import { BookOpen, UploadCloud, X } from 'lucide-react';

interface UploadCardProps {
  file: File | null;
  onFileSelect: (file: File | null) => void;
}

export const UploadCard: React.FC<UploadCardProps> = ({ file, onFileSelect }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const selected = files[0];
    if (selected.name.toLowerCase().endsWith('.epub')) {
      onFileSelect(selected);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
      <div>
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-4">
          <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          EPUB Dosyası
        </h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            dragging
              ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
              : 'border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".epub"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <UploadCloud className="w-10 h-10 mx-auto mb-3 text-indigo-500 dark:text-indigo-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            EPUB dosyasını sürükleyip bırakın veya seçin
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            Maksimum 100 MB (.epub)
          </p>
        </div>
      </div>

      {file && (
        <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/70 px-4 py-3 border border-slate-200 dark:border-slate-700">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
              {file.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {(file.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>
          <button
            type="button"
            onClick={() => onFileSelect(null)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            title="Kaldır"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
