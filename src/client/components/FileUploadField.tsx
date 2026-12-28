import React, { useRef, useState } from 'react';
import { FileText, Loader2, Paperclip, Upload, X } from 'lucide-react';
import { api, apiUrl } from '../lib/api';

interface FileUploadFieldProps {
  category: string;
  label?: string;
  value?: { id: string; name: string } | null;
  onChange: (file: { id: string; name: string } | null) => void;
}

export const FileUploadField: React.FC<FileUploadFieldProps> = ({
  category,
  label = 'Attach PDF / Image / Sheet (Optional)',
  value,
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const uploaded = await api.uploadFile(file, category);
      onChange({ id: uploaded.id, name: uploaded.name });
    } catch (err: any) {
      setError(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>
      {value ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#72182E]/30 bg-[#72182E]/10 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#72182E] shrink-0" />
            <a
              href={apiUrl(`/api/files/${value.id}/${encodeURIComponent(value.name)}`)}
              target="_blank"
              rel="noreferrer"
              className="truncate font-medium text-[#72182E] hover:underline"
            >
              {value.name}
            </a>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="p-1 text-[#556358] hover:text-rose-700 rounded cursor-pointer"
            title="Remove attachment"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-[#48554A]/35 bg-[#FAF6EC] hover:bg-[#EAE0CE] text-xs font-medium text-[#1E2720] transition cursor-pointer"
        >
          {uploading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#72182E]" />
              Uploading to secure storage...
            </>
          ) : (
            <>
              <Upload className="w-4 h-4 text-[#72182E]" />
              <span>Upload PDF, Image, or Worksheet (Max 10 MB)</span>
              <Paperclip className="w-3.5 h-3.5 text-[#556358]" />
            </>
          )}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
        onChange={handleSelect}
        className="hidden"
      />
      {error && <p className="text-xs text-rose-600 mt-1">{error}</p>}
    </div>
  );
};
