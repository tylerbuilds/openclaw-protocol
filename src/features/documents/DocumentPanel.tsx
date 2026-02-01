"use client";

import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/lib/convex/client";
import { X, FileText, Plus } from "lucide-react";
import { DocumentEditor } from "./DocumentEditor";

type DocumentPanelProps = {
  projectId: string;
  onClose: () => void;
};

type DocumentType = "deliverable" | "research" | "protocol" | "note";

const TYPE_BADGES = {
  deliverable: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  research: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  protocol: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  note: "bg-slate-500/20 text-slate-300 border-slate-500/30",
};

export function DocumentPanel({ projectId, onClose }: DocumentPanelProps) {
  const [isCreating, setIsCreating] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);

  const documents = useQuery(api.documents.list, { projectId });
  const createDocument = useMutation(api.documents.create);
  const updateDocument = useMutation(api.documents.update);

  const handleSave = async (
    title: string,
    content: string,
    type: DocumentType
  ) => {
    try {
      if (editingDocId) {
        await updateDocument({
          id: editingDocId as never,
          title,
          content,
        });
      } else {
        await createDocument({
          projectId,
          title,
          content,
          type,
        });
      }
      setIsCreating(false);
      setEditingDocId(null);
    } catch (error) {
      console.error("Failed to save document:", error);
    }
  };

  const handleCancel = () => {
    setIsCreating(false);
    setEditingDocId(null);
  };

  // Group documents by type
  type Doc = NonNullable<typeof documents>[number];
  const groupedDocs: Partial<Record<DocumentType, Doc[]>> =
    documents?.reduce<Partial<Record<DocumentType, Doc[]>>>(
      (acc, doc) => {
        const key = doc.type as DocumentType;
        if (!acc[key]) acc[key] = [];
        acc[key]!.push(doc);
        return acc;
      },
      {}
    ) ?? {};

  return (
    <div className="fixed right-0 top-0 h-full w-[420px] bg-slate-900/80 backdrop-blur-xl border-l border-white/10 z-50 flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-violet-500/20">
            <FileText className="w-4 h-4 text-violet-300" />
          </div>
          <h2 className="text-lg font-semibold text-slate-200">Documents</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsCreating(true)}
            className="p-2 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-300 transition-colors"
            title="New Document"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 text-slate-400 hover:text-slate-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {isCreating ? (
          <DocumentEditor onSave={handleSave} onCancel={handleCancel} />
        ) : editingDocId ? (
          (() => {
            const editingDoc = documents?.find((d) => d._id === editingDocId);
            return (
              <DocumentEditor
                initialTitle={editingDoc?.title}
                initialContent={editingDoc?.content}
                initialType={editingDoc?.type as DocumentType}
                onSave={handleSave}
                onCancel={handleCancel}
              />
            );
          })()
        ) : documents && documents.length > 0 ? (
          <div className="space-y-6">
            {(["deliverable", "research", "protocol", "note"] as DocumentType[]).map(
              (type) => {
                const typeDocs = groupedDocs[type];
                if (!typeDocs || typeDocs.length === 0) return null;

                return (
                  <div key={type}>
                    {/* Type Header */}
                    <div className="flex items-center gap-2 mb-3">
                      <span
                        className={`px-2 py-1 rounded text-xs font-medium border ${TYPE_BADGES[type]}`}
                      >
                        {type}
                      </span>
                      <span className="text-xs text-slate-500">
                        ({typeDocs.length})
                      </span>
                    </div>

                    {/* Documents */}
                    <div className="space-y-2">
                      {typeDocs.map((doc) => (
                        <button
                          key={doc._id}
                          onClick={() => setEditingDocId(doc._id)}
                          className="w-full text-left p-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg transition-colors group"
                        >
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h3 className="text-sm font-medium text-slate-200 group-hover:text-violet-300 transition-colors">
                              {doc.title}
                            </h3>
                            <span className="text-xs text-slate-500 shrink-0">
                              v{doc.version}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 line-clamp-2 mb-2">
                            {doc.content}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            {doc.authorAgentId && (
                              <>
                                <span>{doc.authorAgentId}</span>
                                <span>•</span>
                              </>
                            )}
                            <span>
                              {new Date(doc._creationTime).toLocaleDateString()}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        ) : (
          /* Empty State */
          <div className="flex flex-col items-center justify-center h-full text-center px-6">
            <div className="p-4 rounded-full bg-slate-800/50 mb-4">
              <FileText className="w-8 h-8 text-slate-600" />
            </div>
            <p className="text-sm text-slate-400 mb-1">No documents yet.</p>
            <p className="text-xs text-slate-500">
              Create one to share with the squad.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
