import { useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { json } from '@codemirror/lang-json';
import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { EditorView } from '@codemirror/view';
import type { CodeLanguage } from './codeEditorUtils';

interface CodeEditorProps {
  value: string;
  onChange?: (value: string) => void;
  language: CodeLanguage;
  theme?: 'light' | 'dark';
  readOnly?: boolean;
  placeholder?: string;
  minHeight?: string;
  maxHeight?: string;
  className?: string;
  ariaLabel?: string;
}

const lightHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword], color: '#7c3aed', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string)], color: '#059669' },
  { tag: [tags.number, tags.integer, tags.float], color: '#d97706' },
  { tag: [tags.bool, tags.null, tags.atom], color: '#2563eb', fontWeight: '500' },
  { tag: [tags.propertyName, tags.attributeName], color: '#0369a1' },
  { tag: [tags.variableName, tags.definition(tags.variableName)], color: '#1e293b' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#4338ca' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#94a3b8', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.bracket, tags.brace, tags.squareBracket], color: '#64748b' },
]);

const darkHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword], color: '#c084fc', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string)], color: '#34d399' },
  { tag: [tags.number, tags.integer, tags.float], color: '#fbbf24' },
  { tag: [tags.bool, tags.null, tags.atom], color: '#60a5fa', fontWeight: '500' },
  { tag: [tags.propertyName, tags.attributeName], color: '#7dd3fc' },
  { tag: [tags.variableName, tags.definition(tags.variableName)], color: '#e8eaed' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#a5b4fc' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#6b7280', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.bracket, tags.brace, tags.squareBracket], color: '#9aa0a6' },
]);

function buildEditorTheme(mode: 'light' | 'dark', readOnly: boolean) {
  const isDark = mode === 'dark';
  return EditorView.theme(
    {
      '&': {
        backgroundColor: isDark ? '#1a1b1e' : '#ffffff',
        color: isDark ? '#e8eaed' : '#1e293b',
        fontSize: '12px',
        fontFamily:
          'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
      },
      '.cm-scroller': {
        lineHeight: '1.55',
        overflow: 'auto',
      },
      '.cm-content': {
        padding: '8px 0',
        cursor: 'text',
        caretColor: readOnly ? 'transparent' : isDark ? '#8ab4f8' : '#4f46e5',
      },
      '.cm-line': {
        padding: '0 10px',
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#25262a' : '#f1f5f9',
        color: isDark ? '#9aa0a6' : '#64748b',
        borderRight: `1px solid ${isDark ? '#3c4043' : '#e2e8f0'}`,
        minWidth: '34px',
      },
      '.cm-gutterElement': {
        padding: '0 6px 0 8px',
      },
      '.cm-activeLine': {
        backgroundColor: readOnly
          ? 'transparent'
          : isDark
            ? 'rgba(255, 255, 255, 0.04)'
            : '#f8fafc',
      },
      '.cm-activeLineGutter': {
        backgroundColor: readOnly
          ? 'transparent'
          : isDark
            ? '#2e3035'
            : '#e2e8f0',
      },
      '&.cm-focused': {
        outline: 'none',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: isDark ? 'rgba(138, 180, 248, 0.25)' : 'rgba(99, 102, 241, 0.18)',
      },
      '.cm-placeholder': {
        color: isDark ? '#6b7280' : '#94a3b8',
      },
    },
    { dark: isDark },
  );
}

export function CodeEditor({
  value,
  onChange,
  language,
  theme = 'light',
  readOnly = false,
  placeholder,
  minHeight = '120px',
  maxHeight = '360px',
  className = '',
  ariaLabel,
}: CodeEditorProps) {
  const extensions = useMemo(() => {
    const list = [
      buildEditorTheme(theme, readOnly),
      syntaxHighlighting(theme === 'dark' ? darkHighlightStyle : lightHighlightStyle),
      EditorView.lineWrapping,
    ];
    if (language === 'json') {
      list.push(json());
    } else if (language === 'javascript') {
      list.push(javascript());
    }
    if (readOnly) {
      list.push(EditorView.editable.of(false));
    }
    return list;
  }, [language, readOnly, theme]);

  const wrapperBorderClass =
    theme === 'dark'
      ? 'border-[#3c4043] bg-[#1a1b1e] focus-within:border-[#8ab4f8]'
      : 'border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500/20';

  return (
    <div
      className={`overflow-hidden rounded-md border transition-colors ${wrapperBorderClass} ${className}`}
      aria-label={ariaLabel}
    >
      <CodeMirror
        value={value}
        onChange={onChange}
        extensions={extensions}
        theme="none"
        readOnly={readOnly}
        editable={!readOnly}
        placeholder={placeholder}
        minHeight={minHeight}
        maxHeight={maxHeight}
        basicSetup={{
          lineNumbers: true,
          foldGutter: true,
          bracketMatching: true,
          closeBrackets: !readOnly,
          highlightActiveLine: !readOnly,
          highlightActiveLineGutter: !readOnly,
          autocompletion: false,
          searchKeymap: true,
          history: !readOnly,
          tabSize: 2,
        }}
      />
    </div>
  );
}
