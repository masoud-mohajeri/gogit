import * as monaco from "monaco-editor/esm/vs/editor/editor.api.js";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { useEffect, useRef } from "react";
Object.assign(self, { MonacoEnvironment: { getWorker: () => new Worker() } });
monaco.languages.register({ id: "patch" });
monaco.languages.setMonarchTokensProvider("patch", {
  tokenizer: {
    root: [
      [/^@@.*$/, "hunk"],
      [/^(diff --git|index |--- |\+\+\+ ).*$/, "meta"],
      [/^[+-]/, "sign"],
      [/\/\/.*$/, "comment"],
      [/"[^"]*"|'[^']*'/, "string"],
      [
        /\b(func|return|var|const|let|def|class|type|import|from|export|if|else|for|range|true|false|nil|null|package|async|await|function|interface|struct)\b/,
        "keyword",
      ],
      [/\b\d+\b/, "number"],
    ],
  },
});
monaco.editor.defineTheme("graphite", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "hunk", foreground: "84b8ff" },
    { token: "meta", foreground: "8995a8" },
    { token: "keyword", foreground: "c99dfa" },
    { token: "string", foreground: "a4d6a1" },
    { token: "number", foreground: "edaf74" },
    { token: "comment", foreground: "839199" },
  ],
  colors: {
    "editor.background": "#111419",
    "editor.foreground": "#d7dee8",
    "editorLineNumber.foreground": "#8290a4",
  },
});
export default function Patch({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let before = 0,
      after = 0;
    const numbers = text.split("\n").map((line) => {
      const range = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
      if (range) {
        before = Number(range[1]);
        after = Number(range[2]);
        return "";
      }
      if (!text.startsWith("@@ ") || !line || line.startsWith("\\")) return "";
      const left = line.startsWith("+") ? "" : String(before++);
      const right = line.startsWith("-") ? "" : String(after++);
      return (
        left.padStart(5, "\u00a0") +
        "\u00a0\u00a0" +
        right.padStart(5, "\u00a0")
      );
    });
    const editor = monaco.editor.create(ref.current!, {
      language: "patch",
      theme: "graphite",
      value: text,
      automaticLayout: true,
      readOnly: true,
      domReadOnly: true,
      links: false,
      contextmenu: false,
      scrollBeyondLastLine: false,
      minimap: { enabled: false },
      fontSize: 12,
      fontFamily: "JetBrains Mono Variable, monospace",
      lineHeight: 20,
      folding: false,
      renderLineHighlight: "none",
      lineNumbers: text.startsWith("@@ ") ? (n) => numbers[n - 1] ?? "" : "off",
      lineNumbersMinChars: 13,
      padding: { top: 12, bottom: 12 },
      ariaLabel: "Commit patch",
    });
    editor.createDecorationsCollection(
      text.split("\n").flatMap((line, i) => {
        if (!/^[+-]/.test(line) || !text.startsWith("@@ ")) return [];
        return [
          {
            range: new monaco.Range(i + 1, 1, i + 1, 1),
            options: {
              isWholeLine: true,
              className: line.startsWith("+") ? "addition" : "deletion",
            },
          },
        ];
      }),
    );
    return () => editor.dispose();
  }, [text]);
  return <div className="patch" ref={ref} />;
}
