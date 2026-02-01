"use client";

import { useState } from "react";
import { FileText } from "lucide-react";

type DocumentType = "deliverable" | "research" | "protocol" | "note";

type DocumentEditorProps = {
  initialTitle?: string;
  initialContent?: string;
  initialType?: DocumentType;
  onSave: (title: string, content: string, type: DocumentType) => void;
  onCancel: () => void;
};

const TYPE_STYLES = {
  deliverable: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  research: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  protocol: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  note: "bg-slate-500/20 text-slate-300 border-slate-500/30",
};

export function DocumentEditor({
  initialTitle = "",
  initialContent = "",
  initialType = "note",
  onSave,
  onCancel,
}: DocumentEditorProps) {
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [type, setType] = useState<DocumentType>(initialType);
  const [isPreview, setIsPreview] = useState(false);

  const handleSave = () => {
    if (!title.trim() || !content.trim()) return;
    onSave(title, content, type);
  };

  return (
    <div className="flex flex-col h-full bg-white/5 backdrop-blur-xl rounded-lg border border-white/10">
      {/* Header */}
      <div className="flex items-center gap-3 p-4 border-b border-white/10">
        <div className="p-2 rounded-lg bg-violet-500/20">
          <FileText className="w-4 h-4 text-violet-300" />
        </div>
        <h3 className="text-sm font-medium text-slate-200">
          {initialTitle ? "Edit Document" : "New Document"}
        </h3>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col gap-4 p-4 overflow-y-auto">
        {/* Title Input */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-2">
            Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter document title..."
            className="w-full px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50"
          />
        </div>

        {/* Type Selector */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-2">
            Type
          </label>
          <div className="flex gap-2">
            {(["deliverable", "research", "protocol", "note"] as DocumentType[]).map(
              (docType) => (
                <button
                  key={docType}
                  onClick={() => setType(docType)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
                    type === docType
                      ? TYPE_STYLES[docType]
                      : "bg-white/5 text-slate-400 border-white/10 hover:bg-white/10"
                  }`}
                >
                  {docType}
                </button>
              )
            )}
          </div>
        </div>

        {/* Preview Toggle */}
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-slate-400">
            Content
          </label>
          <button
            onClick={() => setIsPreview(!isPreview)}
            className="text-xs text-violet-400 hover:text-violet-300 transition-colors"
          >
            {isPreview ? "Edit" : "Preview"}
          </button>
        </div>

        {/* Content Editor/Preview */}
        {isPreview ? (
          <div className="flex-1 min-h-[300px] p-3 bg-white/5 border border-white/10 rounded-lg text-sm text-slate-300 whitespace-pre-wrap overflow-y-auto">
            {content || (
              <span className="text-slate-500">No content to preview</span>
            )}
          </div>
        ) : (
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Enter document content... (Markdown supported)"
            className="flex-1 min-h-[300px] p-3 bg-white/5 border border-white/10 rounded-lg text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-violet-500/50 resize-none"
            style={{ fontFamily: "var(--font-code)" }}
          />
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-end gap-2 p-4 border-t border-white/10">
        <button
          onClick={onCancel}
          className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-200 transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          disabled={!title.trim() || !content.trim()}
          className="px-4 py-2 bg-violet-500 hover:bg-violet-600 disabled:bg-slate-700 disabled:text-slate-500 text-white text-sm font-medium rounded-lg transition-colors"
        >
          Save
        </button>
      </div>
    </div>
  );
}
