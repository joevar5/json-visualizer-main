import React, { useRef, useEffect, useState, useCallback } from "react";
import Editor from "@monaco-editor/react";
import Toolbar from "./Toolbar";
import "./MonoEditor.css";
import { themeName, defineTraceTheme } from "./monacoTheme";
import { useTheme } from "../utils/theme";
import { repairJson } from "../utils/jsonRepair";

const MonoEditor = ({
  value,
  onChange,
  onExportImage,
  onRefresh,
  onShowLogic,
  recentDocuments,
  onLoadRecent,
  onRemoveRecent,
  onClearRecent,
  onCompare,
}) => {
  const editorRef = useRef(null);
  const theme = useTheme();
  const containerRef = useRef(null);
  const [isValid, setIsValid] = useState(true);
  const [validationMessage, setValidationMessage] = useState("");
  // What the last Fix JSON changed; shown while the text is still the fixed version.
  const [fixReport, setFixReport] = useState(null);

  // Validate (fixing is a button now, so typing is never rewritten under the cursor)
  const validateAndFixJSON = useCallback((jsonString) => {
    if (!jsonString || jsonString.trim() === '') {
      setIsValid(false);
      setValidationMessage("Empty input");
      return;
    }

    try {
      // Try to parse as-is
      JSON.parse(jsonString);
      setIsValid(true);
      setValidationMessage("Parses as RFC 8259");
    } catch (error) {
      // Extract line and column from error message
      const positionMatch = error.message.match(/position (\d+)/);
      // Removed unused matches

      let detailedError = error.message;

      // Try to provide more context
      if (positionMatch) {
        const position = parseInt(positionMatch[1]);
        const beforeError = jsonString.substring(Math.max(0, position - 20), position);
        const atError = jsonString.substring(position, Math.min(jsonString.length, position + 20));
        detailedError = `${error.message} | Near: "${beforeError}[HERE]${atError}"`;
      }

      setIsValid(false);
      setValidationMessage(detailedError);
    }
  }, []);

  // Validate on value change (with performance optimization for large files)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      // Skip expensive validation for very large files
      if (value.length > 100000) { // 100KB
        try {
          JSON.parse(value);
          setIsValid(true);
          setValidationMessage("Parses as RFC 8259");
        } catch (error) {
          setIsValid(false);
          setValidationMessage(`Error: ${error.message}`);
        }
      } else {
        validateAndFixJSON(value);
      }
    }, 500); // Debounce validation

    return () => clearTimeout(timeoutId);
  }, [value, validateAndFixJSON]);

  function handleEditorDidMount(editor, monaco) {
    editorRef.current = editor;
    setTimeout(() => {
      editor.layout();
      editor.getAction('editor.action.formatDocument').run();
    }, 100);
  }



  const handleFix = () => {
    const result = repairJson(value);
    if (result.error) {
      setFixReport({ text: value, error: result.error });
      return;
    }
    onChange(result.text);
    setFixReport({ text: result.text, fixes: result.fixes });
  };

  const handleFormat = () => {
    try {
      const parsed = JSON.parse(value);
      const formatted = JSON.stringify(parsed, null, 2);
      onChange(formatted);
    } catch (error) {
      alert("Fix the errors first, then format");
    }
  };

  const handleMinify = () => {
    try {
      const parsed = JSON.parse(value);
      const minified = JSON.stringify(parsed);
      onChange(minified);
    } catch (error) {
      alert("Fix the errors first, then minify");
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      alert("Copied to clipboard");
    } catch (error) {
      alert("Could not copy to the clipboard");
    }
  };

  const handleDownload = () => {
    try {
      const blob = new Blob([value], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `json-export-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      alert("Could not download the file");
    }
  };

  useEffect(() => {
    const container = containerRef.current;

    const resizeObserver = new ResizeObserver(() => {
      if (editorRef.current) {
        window.requestAnimationFrame(() => {
          if (editorRef.current) {
            editorRef.current.layout();
          }
        });
      }
    });

    if (container) {
      resizeObserver.observe(container);
    }

    return () => {
      if (container) {
        resizeObserver.unobserve(container);
      }
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="mono-editor-container"
    >
      <Toolbar
        jsonCode={value}
        setJsonCode={onChange}
        onFormat={handleFormat}
        onFix={handleFix}
        fixReport={fixReport && fixReport.text === value ? fixReport : null}
        onDismissFix={() => setFixReport(null)}
        onMinify={handleMinify}
        onCopy={handleCopy}
        onDownload={handleDownload}
        onExportImage={onExportImage}
        onRefresh={onRefresh}
        onShowLogic={onShowLogic}
        isValid={isValid}
        validationMessage={validationMessage}
        recentDocuments={recentDocuments}
        onLoadRecent={onLoadRecent}
        onRemoveRecent={onRemoveRecent}
        onClearRecent={onClearRecent}
        onCompare={onCompare}
      />

      <div className="editor-wrapper">
        <Editor
          height="100%"
          defaultLanguage="json"
          value={value}
          onChange={onChange}
          theme={themeName(theme)}
          beforeMount={defineTraceTheme}
          onMount={handleEditorDidMount}
          options={{
            wordWrap: "on",
            automaticLayout: false,
            formatOnPaste: value.length < 100000,
            formatOnType: value.length < 100000,
            minimap: { enabled: false },
            bracketPairColorization: { enabled: false },
            fontFamily: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
            fontSize: 15,
            lineHeight: 20,
            padding: { top: 12 },
            scrollBeyondLastLine: false,
            folding: true,
            showFoldingControls: "always",
            glyphMargin: true,
            lineNumbersMinChars: 3,
            quickSuggestions: value.length < 50000,
            suggest: { enabled: value.length < 50000 },
            parameterHints: { enabled: value.length < 50000 },
            renderValidationDecorations: value.length < 100000 ? "on" : "off",
          }}
        />
      </div>
    </div>
  );
};

export default MonoEditor;