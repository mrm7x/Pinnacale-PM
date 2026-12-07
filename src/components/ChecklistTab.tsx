import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Plus, Trash2, Upload } from 'lucide-react';
import type { ChecklistItem, Project } from '../types';
import { WinDatePicker } from './winui/WinDatePicker';
import { RAG_LABEL, checklistRag, projectChecklist, readChecklistWorkbook } from '../utils/checklist';
import './ChecklistTab.css';

interface Props {
  project: Project;
  canEdit: boolean;
  onUpdateProject: (project: Project, opts?: { silent?: boolean }) => void;
  onAddToast: (msg: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export default function ChecklistTab({ project, canEdit, onUpdateProject, onAddToast }: Props) {
  const items = projectChecklist(project);
  const [newText, setNewText] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const importFile = async (file: File) => {
    try {
      const imported = await readChecklistWorkbook(file);
      if (!window.confirm(`Replace the current checklist (${items.length} items) with ${imported.length} items from "${file.name}"?`)) return;
      save(imported);
      onAddToast(`Imported ${imported.length} checklist items.`, 'success');
    } catch (err) {
      onAddToast(err instanceof Error ? err.message : 'Could not read that file.', 'error');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = (next: ChecklistItem[]) => onUpdateProject({ ...project, checklist: next }, { silent: true });
  const patch = (id: string, changes: Partial<ChecklistItem>) =>
    save(items.map(i => (i.id === id ? { ...i, ...changes } : i)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    next.splice(to, 0, next.splice(from, 1)[0]);
    save(next);
  };
  const add = () => {
    const text = newText.trim();
    if (!text) return;
    save([...items, { id: `cl-${crypto.randomUUID()}`, text, done: false, dueDate: null, responsible: '' }]);
    setNewText('');
  };

  const doneCount = items.filter(i => i.done).length;
  const counts = items.reduce((acc, i) => { acc[checklistRag(i)]++; return acc; }, { done: 0, green: 0, amber: 0, red: 0 });

  return (
    <div className="card checklist-card">
      <div className="card-header checklist-header">
        <div>
          <div className="card-title">Project checklist</div>
          <div className="checklist-sub">{doneCount} of {items.length} complete</div>
        </div>
        <div className="checklist-summary">
          {counts.red > 0 && <span className="cl-pill cl-red">{counts.red} overdue</span>}
          {counts.amber > 0 && <span className="cl-pill cl-amber">{counts.amber} due soon</span>}
          <div className="checklist-progress" aria-hidden="true">
            <div style={{ width: `${items.length ? (doneCount / items.length) * 100 : 0}%` }} />
          </div>
          {canEdit && (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}
                title="Import the Checklist sheet of the project's Excel export">
                <Upload size={14} /> Import
              </button>
              <input ref={fileRef} type="file" accept=".xlsx" hidden
                onChange={e => { const f = e.target.files?.[0]; if (f) importFile(f); }} />
            </>
          )}
        </div>
      </div>

      <div className="checklist-scroll">
        <table className="checklist-table">
          <thead>
            <tr>
              {canEdit && <th className="cl-col-grip" aria-label="Reorder" />}
              <th className="cl-col-num">#</th>
              <th className="cl-col-done">Done</th>
              <th>Item</th>
              <th className="cl-col-resp">Responsible</th>
              <th className="cl-col-due">Due date</th>
              <th className="cl-col-status">Status</th>
              {canEdit && <th className="cl-col-actions" aria-label="Actions" />}
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const rag = checklistRag(item);
              return (
                <tr
                  key={item.id}
                  className={`cl-row cl-row-${rag}${dragId === item.id ? ' cl-dragging' : ''}`}
                  draggable={canEdit}
                  onDragStart={() => setDragId(item.id)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={e => { if (dragId) e.preventDefault(); }}
                  onDrop={e => {
                    e.preventDefault();
                    if (dragId) move(items.findIndex(i => i.id === dragId), idx);
                    setDragId(null);
                  }}
                >
                  {canEdit && <td className="cl-col-grip"><GripVertical size={14} /></td>}
                  <td className="cl-col-num">{idx + 1}</td>
                  <td className="cl-col-done">
                    <input type="checkbox" className="win-checkbox" checked={item.done} disabled={!canEdit}
                      aria-label={`Mark "${item.text}" done`}
                      onChange={e => patch(item.id, { done: e.target.checked })} />
                  </td>
                  <td>
                    <input key={`t-${item.id}-${item.text}`} className="cl-input cl-input-text" defaultValue={item.text}
                      disabled={!canEdit} aria-label="Item"
                      onBlur={e => {
                        const v = e.target.value.trim();
                        if (!v) e.target.value = item.text;
                        else if (v !== item.text) patch(item.id, { text: v });
                      }}
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                  </td>
                  <td className="cl-col-resp">
                    <input key={`r-${item.id}-${item.responsible}`} className="cl-input" defaultValue={item.responsible || ''}
                      placeholder={canEdit ? 'Add name' : ''} disabled={!canEdit} aria-label="Responsible"
                      onBlur={e => { const v = e.target.value.trim(); if (v !== (item.responsible || '')) patch(item.id, { responsible: v }); }}
                      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                  </td>
                  <td className="cl-col-due">
                    <WinDatePicker value={item.dueDate || ''} disabled={!canEdit}
                      onChange={v => patch(item.id, { dueDate: v || null })}
                      onClear={item.dueDate ? () => patch(item.id, { dueDate: null }) : undefined}
                      clearLabel="No due date" />
                  </td>
                  <td className="cl-col-status"><span className={`cl-pill cl-${rag}`}>{RAG_LABEL[rag]}</span></td>
                  {canEdit && (
                    <td className="cl-col-actions">
                      <button type="button" className="btn btn-ghost btn-icon" title="Move up" aria-label="Move up"
                        disabled={idx === 0} onClick={() => move(idx, idx - 1)}><ArrowUp size={14} /></button>
                      <button type="button" className="btn btn-ghost btn-icon" title="Move down" aria-label="Move down"
                        disabled={idx === items.length - 1} onClick={() => move(idx, idx + 1)}><ArrowDown size={14} /></button>
                      <button type="button" className="btn btn-ghost btn-icon cl-delete" title="Remove item" aria-label="Remove item"
                        onClick={() => save(items.filter(i => i.id !== item.id))}><Trash2 size={14} /></button>
                    </td>
                  )}
                </tr>
              );
            })}
            {items.length === 0 && (
              <tr><td colSpan={canEdit ? 8 : 6} className="cl-empty">No checklist items.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <form className="checklist-add" onSubmit={e => { e.preventDefault(); add(); }}>
          <input className="form-input" placeholder="Add a checklist item…" value={newText}
            onChange={e => setNewText(e.target.value)} aria-label="New checklist item" />
          <button type="submit" className="btn btn-primary" disabled={!newText.trim()}><Plus size={14} /> Add item</button>
        </form>
      )}
    </div>
  );
}
