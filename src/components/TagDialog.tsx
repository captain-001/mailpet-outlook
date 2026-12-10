import { useState } from "react";
import type { TagRecord } from "../lib/db.ts";

interface Props {
  tags: TagRecord[];
  assigned: string[];
  onToggle(tagId: string): void;
  onCreate(name: string): void;
  onDelete(tagId: string): void;
  onClose(): void;
}

/**
 * Project tags. They are local to MailPet (Outlook categories would need Graph),
 * and they are what project-scoped rules match on.
 */
export function TagDialog({ tags, assigned, onToggle, onCreate, onDelete, onClose }: Props) {
  const [name, setName] = useState("");

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreate(trimmed);
    setName("");
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="项目标签" onClick={onClose}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <header className="dialog-head">
          <h3>项目标签</h3>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <p className="dialog-meta">给这封邮件打上项目标签，项目规则按标签匹配。标签只存在本机。</p>

        {tags.length === 0 ? (
          <p className="muted small">还没有标签，先在下面建一个。</p>
        ) : (
          <ul className="tag-list">
            {tags.map((tag) => (
              <li key={tag.tagId}>
                <label className="tag-row">
                  <input type="checkbox" checked={assigned.includes(tag.tagId)} onChange={() => onToggle(tag.tagId)} />
                  <span>{tag.name}</span>
                </label>
                <button type="button" className="btn btn-small btn-ghost" onClick={() => onDelete(tag.tagId)}>
                  删除标签
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="tag-create">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") create();
            }}
            placeholder="新标签名，例如「毕设」"
            maxLength={20}
            aria-label="新标签名"
          />
          <button type="button" className="btn btn-primary btn-small" onClick={create} disabled={!name.trim()}>
            新建
          </button>
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
