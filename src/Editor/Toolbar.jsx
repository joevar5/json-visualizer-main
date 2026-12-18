import React, { useRef, useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import './Toolbar.css';
import { formatRelativeTime } from '../utils/jsonPersistence';
import Icon from '../components/Icon';

const DROPDOWN_WIDTH = 320;
const VIEWPORT_MARGIN = 12;

const RecentDropdown = ({ anchorRect, recentDocuments, onLoad, onRemove, onClearAll, onClose }) => {
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                onClose();
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [onClose]);

    const width = Math.min(DROPDOWN_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    let left = anchorRect.right - width;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, window.innerWidth - width - VIEWPORT_MARGIN));
    const top = Math.min(anchorRect.bottom + 6, window.innerHeight - 40);

    return createPortal(
        <div
            className="recent-dropdown"
            ref={dropdownRef}
            style={{ position: 'fixed', top, left, width }}
        >
            {recentDocuments.length === 0 ? (
                <div className="recent-empty">No recent documents</div>
            ) : (
                <>
                    <div className="recent-list">
                        {recentDocuments.map((entry) => (
                            <div key={entry.id} className="recent-item">
                                <button
                                    className="recent-item-main"
                                    onClick={() => onLoad(entry.content)}
                                    title={entry.content.slice(0, 300)}
                                >
                                    <span className="recent-item-preview">{entry.preview}</span>
                                    <span className="recent-item-meta">
                                        {formatRelativeTime(entry.savedAt)} · {entry.size.toLocaleString()} chars
                                    </span>
                                </button>
                                <button
                                    className="recent-item-remove"
                                    onClick={() => onRemove(entry.id)}
                                    title="Remove from history"
                                    aria-label="Remove from history"
                                >
                                    <Icon name="x" size={14} />
                                </button>
                            </div>
                        ))}
                    </div>
                    <button className="recent-clear-all" onClick={onClearAll}>
                        Clear all history
                    </button>
                </>
            )}
        </div>,
        document.body
    );
};

const Toolbar = ({
    jsonCode,
    setJsonCode,
    onFormat,
    onFix,
    fixReport,
    onDismissFix,
    onMinify,
    onCopy,
    onDownload,
    onExportImage,
    onRefresh,
    isValid,
    validationMessage,
    onShowLogic,
    recentDocuments = [],
    onLoadRecent,
    onRemoveRecent,
    onClearRecent,
    onCompare,
}) => {
    const fileInputRef = useRef(null);
    const recentBtnRef = useRef(null);
    const [anchorRect, setAnchorRect] = useState(null);

    const toggleRecent = useCallback(() => {
        setAnchorRect((prev) => {
            if (prev) return null;
            return recentBtnRef.current ? recentBtnRef.current.getBoundingClientRect() : null;
        });
    }, []);

    const handleLoad = (content) => {
        onLoadRecent(content);
        setAnchorRect(null);
    };

    const handleUpload = (event) => {
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                setJsonCode(e.target.result);
            };
            reader.readAsText(file);
        }
    };

    const triggerFileInput = () => {
        fileInputRef.current?.click();
    };

    return (
        <div className="toolbar">
            <div className="toolbar-section">
                <div className={`validation-badge ${isValid ? 'valid' : 'invalid'}`} role="status">
                    <span className="validation-dot" />
                    {isValid ? 'Valid JSON' : 'Invalid JSON'}
                </div>
                {validationMessage && !fixReport && (
                    <div className="validation-message">{validationMessage}</div>
                )}
                {fixReport && (
                    <div className={`fix-report ${fixReport.error ? 'fix-report-error' : ''}`} role="status">
                        <div className="fix-report-head">
                            <span>
                                {fixReport.error
                                    ? fixReport.error
                                    : fixReport.fixes.length
                                        ? `Fixed ${fixReport.fixes.length} kind${fixReport.fixes.length === 1 ? '' : 's'} of problem`
                                        : 'Nothing to fix: the JSON was already valid'}
                            </span>
                            <button className="fix-report-close" onClick={onDismissFix} aria-label="Dismiss">×</button>
                        </div>
                        {fixReport.fixes?.length > 0 && (
                            <ul className="fix-report-list">
                                {fixReport.fixes.map((f) => <li key={f}>{f}</li>)}
                            </ul>
                        )}
                    </div>
                )}
            </div>

            <div className="toolbar-section toolbar-actions">
                <div className="toolbar-group">
                    <button
                        className={`toolbar-btn ${isValid ? '' : 'toolbar-btn-attention'}`}
                        onClick={onFix}
                        title="Repair broken JSON: quotes, commas, brackets, comments, missing values (filled with null)"
                    >
                        Fix JSON
                    </button>
                    <button className="toolbar-btn" onClick={onFormat} title="Format JSON">
                        Format
                    </button>
                    <button className="toolbar-btn" onClick={onMinify} title="Minify JSON">
                        Minify
                    </button>
                </div>

                <div className="toolbar-group">
                    <button className="toolbar-btn" onClick={onCopy} title="Copy to clipboard">
                        Copy
                    </button>
                    <button className="toolbar-btn" onClick={onDownload} title="Download JSON">
                        Download
                    </button>
                    <button className="toolbar-btn" onClick={triggerFileInput} title="Upload a JSON file">
                        Upload
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleUpload}
                        style={{ display: 'none' }}
                    />
                </div>

                <div className="toolbar-group">
                    <button className="toolbar-btn" onClick={onRefresh} title="Redraw the graph">
                        Refresh
                    </button>

                    <button className="toolbar-btn" onClick={onCompare} title="Compare this JSON with another, side by side">
                        Compare
                    </button>

                    <button className="toolbar-btn" onClick={onExportImage} title="Export the graph as a PNG">
                        Export PNG
                    </button>

                    <button
                        className="toolbar-btn"
                        ref={recentBtnRef}
                        onClick={toggleRecent}
                        title="Recent documents"
                    >
                        Recent
                        {recentDocuments.length > 0 && (
                            <span className="toolbar-btn-count">{recentDocuments.length}</span>
                        )}
                    </button>
                </div>

                {anchorRect && (
                    <RecentDropdown
                        anchorRect={anchorRect}
                        recentDocuments={recentDocuments}
                        onLoad={handleLoad}
                        onRemove={onRemoveRecent}
                        onClearAll={onClearRecent}
                        onClose={() => setAnchorRect(null)}
                    />
                )}
            </div>
        </div>
    );
};

export default Toolbar;
